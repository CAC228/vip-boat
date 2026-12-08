"""Refresh the checked-in public VIP Boat catalog. Python 3, no dependencies."""
import argparse
import base64
import concurrent.futures
import hashlib
import json
import re
import time
from pathlib import Path
from urllib.parse import unquote, urlsplit
from urllib.request import Request, urlopen

API = "https://server.vip-boat.ru"
ROOT = Path(__file__).resolve().parents[1]
FLEET = ("arenda-yachty", "arenda-catera", "arenda-teplohoda", "arenda-parusnyh-yacht")


def fetch(endpoint, payload=None):
    data = json.dumps(payload).encode() if payload is not None else None
    request = Request(API + endpoint, data=data, headers={
        "User-Agent": "VIP Boat catalog import", "Content-Type": "application/json",
    })
    for attempt in range(3):
        try:
            with urlopen(request, timeout=30) as response:
                result = json.load(response)
            if result.get("success") is not True:
                raise ValueError(f"{endpoint} returned an unsuccessful response")
            return result["content"]
        except OSError:
            if attempt == 2:
                raise
            time.sleep(2 ** attempt)


def inventory(cache):
    cache.mkdir(parents=True, exist_ok=True)
    index = fetch("/get-pages")
    cards = [p for p in index if p["template_type"] == "ProductPage" or
             (p["template_type"] == "BlogPage" and p["api_adress"].startswith("/cruises/"))]
    if not cards:
        raise ValueError("The source catalog is empty")
    def load(page):
        # The public frontend requests the original spelling, including any trailing slash.
        result = fetch("/load-page", {"adress": page["api_adress"]})
        if result["obj"]["id"] != page["id"]:
            raise ValueError(f"Unexpected page for {page['api_adress']}")
        (cache / f"{page['id']}.json").write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        list(pool.map(load, cards))
    (cache / "index.json").write_text(json.dumps(cards, ensure_ascii=False), encoding="utf-8")
    return cards


# Retain existing public addresses where a program already exists in the prototype.
PROGRAM_PATHS = {
    "/product-category/routes/marshrut-petrovskaya-venetsiya": ("routes", "petrovskaya-venetsiya"),
    "/events/korporativ-na-yahte-ili-teplohode": ("events", "corporate"),
    "/events/svadba": ("events", "wedding"),
    "/cruises/yachts/spb_msk": ("cruises", "sankt-peterburg-moskva"),
    "/cruises/retro-teplohods/priozersk-ladoga-skerries": ("cruises", "ladoga"),
}


def paragraphs(delta):
    ops = (delta or {}).get("ops", [])
    text = "".join(op["insert"] for op in ops if isinstance(op.get("insert"), str))
    return [re.sub(r"\s+", " ", line).strip() for line in text.splitlines() if line.strip()]


def embedded_photos(delta, cache):
    for op in (delta or {}).get("ops", []):
        insert = op.get("insert")
        image = insert.get("image", "") if isinstance(insert, dict) else ""
        if image.startswith("https://"):
            yield image
        elif image.startswith("data:image/"):
            raw = base64.b64decode(image.split(",", 1)[1], validate=True)
            digest = hashlib.sha256(raw).hexdigest()
            folder = cache / "embedded"
            folder.mkdir(exist_ok=True)
            (folder / digest).write_bytes(raw)
            yield "embedded:" + digest


def normalize(page, response, cache):
    source = unquote(page["api_adress"]).rstrip("/")
    first, slug = source.split("/")[1], source.rsplit("/", 1)[-1]
    section, slug = PROGRAM_PATHS.get(source, (first if first in (*FLEET, "cruises") else "events", slug))
    # One public Chaparral address starts with Cyrillic с.
    slug = slug.lower().replace("с", "c").replace("_", "-")
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,62}", slug):
        raise ValueError(f"Unmapped public address: {source}")
    detail = response["content"]
    info = detail["info"][0]
    product = detail.get("product", {})
    name = (product.get("name") or info["title"]).strip()
    images = [i["src"] for i in sorted(product.get("images", []), key=lambda i: i["order_id"]) if i.get("src")]
    if info.get("image_src"):
        images.insert(0, info["image_src"])
    images.extend(embedded_photos(info.get("delta"), cache))
    lines = paragraphs(info.get("delta"))
    faq, piers, tour = [], [], None
    for block in sorted(response["components"], key=lambda b: b["order_id"]):
        items = block["component_content"]
        if block["name"] == "vista":
            tour = next((v["vista_src"] for v in items if v.get("vista_src", "").startswith("https://")), None)
        if block["name"] == "leaflet":
            for item in items:
                for pin in item.get("piers", []):
                    point = (pin["lat"], pin["lng"])
                    if all(isinstance(n, (float, int)) for n in point) and point not in piers:
                        piers.append(point)
        if block["name"] == "popularTasks":
            faq.extend(i["name"].strip() + "\n" + re.sub(r"\s+", " ", i["text"]).strip()
                       for i in sorted(items, key=lambda x: x["order_id"]) if i.get("name") and i.get("text"))
        if block["name"] != "redactor":
            continue
        for item in items:
            images.extend(embedded_photos(item.get("delta"), cache))
            copy = paragraphs(item.get("delta"))
            # Single headings above recommendations, maps or reviews are interface labels.
            if len(copy) > 1 or any(len(line) > 90 for line in copy):
                lines.extend(copy)
    if not images or any(urlsplit(url).scheme not in ("https", "embedded") for url in images):
        raise ValueError(f"Invalid source gallery for {source}")
    summary = next((line for line in lines if len(line) >= 80), "") or (page.get("description") or product.get("description") or name).strip()
    if summary in lines:
        lines.remove(summary)
    attribute_labels = {"Длина здрасте": "Длина", "Длинна": "Длина", "Отпарвка": "Отправление", "Количество койот": "Количество кают"}
    attrs = {attribute_labels.get(t["name"].strip(), t["name"].strip()): str(t["description"] or "").strip()
             for t in detail.get("tags", []) if t.get("name")}
    tags = [t["name"].strip() for t in product.get("tags", []) if t.get("name")]
    result = dict(id=page["id"], sourcePath=source, section=section, slug=slug, name=name,
                  description=summary, body="\n\n".join(lines), images=list(dict.fromkeys(images)))
    if attrs:
        result["attributes"] = [f"{k} — {v}" if v else k for k, v in attrs.items()]
    if faq:
        result["faqRu"] = "\n\n".join(faq)
    if tour:
        result["tourUrl"] = tour
    if piers:
        name = next((v for k, v in attrs.items() if k.lower() in ("отправка", "отправление") and v), "Место посадки")
        result["pier"] = dict(name=name, lat=piers[0][0], lon=piers[0][1])
        for lat, lon in piers[1:]:
            result.setdefault("attributes", []).append(f"Дополнительная точка посадки — {lat:.6f}, {lon:.6f}")
    if product.get("price", 0) > 0:
        result["price"] = int(product["price"])
    if product.get("discount", 0) > product.get("price", 0):
        result["priceOld"] = int(product["discount"])
    if product.get("capacity", 0) > 0:
        result["capacity"] = product["capacity"]
    if section in FLEET:
        if not result.get("capacity") or not result.get("price"):
            raise ValueError(f"Missing rental terms for {source}")
        length = next((v for k, v in attrs.items() if k.lower() == "длина"), "")
        length = re.search(r"\d+(?:[.,]\d+)?", length) or next((m for tag in tags if (m := re.fullmatch(r"(\d+(?:[.,]\d+)?)\s*м\.?", tag, re.I))), None)
        if length:
            result["length"] = re.search(r"\d+(?:[.,]\d+)?", length[0])[0].replace(",", ".")
        result["amenities"] = [tag for tag in tags if not re.match(r"^\d+(?:[.,]\d+)?\s*м\.?$", tag, re.I)]
    video = info.get("video")
    if not video:
        for op in (info.get("delta") or {}).get("ops", []):
            embed = op.get("insert")
            if isinstance(embed, dict) and embed.get("video"):
                video = embed["video"]
                break
    if video and urlsplit(video).scheme == "https":
        if urlsplit(video).hostname == "vk.com":
            video = re.sub(r"([?&]id=\d+)hd=", r"\1&hd=", video)
        result["video"] = video.strip()
    seo = {k: page[k].strip() for k in ("title", "description") if (page.get(k) or "").strip()}
    if seo:
        result["seo"] = seo
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, required=True, help="directory for the source responses")
    parser.add_argument("--offline", action="store_true", help="reuse a previously fetched index and cards")
    args = parser.parse_args()
    cards = json.loads((args.cache / "index.json").read_text(encoding="utf-8")) if args.offline else inventory(args.cache)
    records = [normalize(p, json.loads((args.cache / f"{p['id']}.json").read_text(encoding="utf-8")), args.cache) for p in cards]
    if not records or len({r["id"] for r in records}) != len(records) or len({(r["section"], r["slug"]) for r in records}) != len(records):
        raise ValueError("Empty catalog or duplicate source/product address")
    target = ROOT / "src/data/imported-catalog.json"
    temp = target.with_suffix(".json.tmp")
    temp.write_text(json.dumps(sorted(records, key=lambda r: r["id"]), indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    temp.replace(target)
    print(f"Imported {len(records)} public cards.")


if __name__ == "__main__":
    main()
