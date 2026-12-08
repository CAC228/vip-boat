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


def public_link(value):
    if not value:
        return ""
    parsed = urlsplit(value)
    if parsed.hostname in ("vip-boat.ru", "www.vip-boat.ru", "pavloyd.vip-boat.ru"):
        path = unquote(parsed.path).rstrip("/") or "/"
        if path in PROGRAM_PATHS:
            return "/" + "/".join(PROGRAM_PATHS[path])
        return {"/main": "/", "/cruises/retro-teplohods": "/cruises", "/cruises/yachts": "/cruises"}.get(path, path)
    return value if parsed.scheme == "https" and parsed.hostname else ""


def image_source(image, cache):
    if image.startswith("https://"):
        return image
    if image.startswith("data:image/"):
        raw = base64.b64decode(image.split(",", 1)[1], validate=True)
        digest = hashlib.sha256(raw).hexdigest()
        folder = cache / "embedded"
        folder.mkdir(exist_ok=True)
        (folder / digest).write_bytes(raw)
        return "embedded:" + digest
    raise ValueError("Unsupported embedded picture")


def product_schema(script):
    if not script:
        return None
    data = script
    for _ in range(2):
        if not isinstance(data, str):
            break
        # Meridian's published JSON-LD contains two JavaScript comments. Preserve quoted URLs.
        data = re.sub(r'"(?:\\.|[^"\\])*"|//[^\r\n]*', lambda m: "" if m[0].startswith("//") else m[0], data)
        data = json.loads(data)
    for node in data if isinstance(data, list) else data.get("@graph", [data]):
        types = node.get("@type", [])
        if "Product" in (types if isinstance(types, list) else [types]):
            return {key: node[key] for key in ("brand", "category", "additionalType", "additionalProperty", "areaServed") if key in node}
    return None


def rich_lines(delta, cache, name):
    lines, images, parts = [], [], []
    def finish(attributes):
        value = re.sub(r"\s+", " ", "".join(parts)).strip()
        parts.clear()
        if value:
            prefix = "### " if attributes.get("header") else {"bullet": "- ", "ordered": "1. "}.get(attributes.get("list"), "")
            lines.append(prefix + value)
    for op in (delta or {}).get("ops", []):
        value = op.get("insert")
        style = op.get("attributes", {})
        if isinstance(value, dict):
            if value.get("image"):
                finish({})
                photo = image_source(value["image"], cache)
                images.append(photo)
                caption = lines[-1].removeprefix("### ") if lines else name
                if len(caption) > 85 or caption.startswith("!["):
                    caption = name
                lines.append(f"![{caption.replace(']', '')}]({photo})")
            continue
        if not isinstance(value, str):
            continue
        link = public_link(style.get("link"))
        for i, segment in enumerate(value.split("\n")):
            if i:
                finish(style)
            if segment:
                if link and segment.strip():
                    segment = (" " if segment[0].isspace() else "") + f"[{segment.strip()}]({link})" + (" " if segment[-1].isspace() else "")
                parts.append(segment)
    finish({})
    return lines, images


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
    # The public Swiper presents the API array verbatim. order_id is not its display order.
    images = [i["src"] for i in product.get("images", []) if i.get("src")]
    if info.get("image_src"):
        images.insert(0, info["image_src"])
    lines, embedded = rich_lines(info.get("delta"), cache, name)
    images.extend(embedded)
    faq, piers, tour = [], [], None
    pier_heading = ""
    materials = []
    for block in sorted(response["components"], key=lambda b: b["order_id"]):
        items = block["component_content"]
        if block["name"] in ("catering", "advertisement"):
            for item in sorted(items, key=lambda x: x["order_id"]):
                copy = paragraphs(item.get("delta"))
                href = item.get("pdf_ref") or item.get("ref") or next((o["attributes"]["link"] for o in
                    (item.get("delta") or {}).get("ops", []) if o.get("attributes", {}).get("link")), "")
                title = item.get("title") or (copy.pop(0) if copy else item.get("button_info"))
                if title:
                    materials.append(dict(title=title.strip(), text=item.get("text") or "\n".join(copy),
                                          href=public_link(href), photo=item.get("image_src") or ""))
        if block["name"] == "vista":
            tour = next((v["vista_src"] for v in items if v.get("vista_src", "").startswith("https://")), None)
        if block["name"] == "leaflet":
            for item in items:
                if item.get("ref") and item.get("desc"):
                    materials.append(dict(title=item["desc"].strip(), text="", href=public_link(item["ref"]), photo=item.get("image_src") or ""))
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
            copy, inline_images = rich_lines(item.get("delta"), cache, name)
            images.extend(inline_images)
            if len(copy) == 1 and copy[0].removeprefix("### ").startswith("БАЗОВЫЙ ПРИЧАЛ В "):
                place = copy[0].removeprefix("### ").removeprefix("БАЗОВЫЙ ПРИЧАЛ В ")
                pier_heading = "Базовый причал в " + place.title()
            # Single headings above recommendations, maps or reviews are interface labels.
            if len(copy) > 1 or inline_images or any(len(line) > 90 for line in copy):
                lines.extend(copy)
    if not images or any(urlsplit(url).scheme not in ("https", "embedded") for url in images):
        raise ValueError(f"Invalid source gallery for {source}")
    summary = next((line for line in lines if len(line) >= 80 and not line.startswith(("### ", "![", "- ", "1. ")) and "](" not in line), "") or (page.get("description") or product.get("description") or name).strip()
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
    if materials:
        result["materials"] = materials
    reviews = [dict(name=v["user_name"].strip(), text=v["text"].strip(), rating=v["rating"])
               for v in sorted(detail.get("reviews", []), key=lambda x: x["order_id"]) if v.get("text") and v.get("user_name")]
    if reviews:
        result["guestReviews"] = reviews
    if tour:
        result["tourUrl"] = tour
    if piers:
        name = next((v for k, v in attrs.items() if k.lower() in ("отправка", "отправление") and v), pier_heading or "Место посадки")
        result["pier"] = dict(name=name, lat=piers[0][0], lon=piers[0][1])
        for lat, lon in piers[1:]:
            result.setdefault("attributes", []).append(f"Дополнительная точка посадки — {lat:.6f}, {lon:.6f}")
            result.setdefault("materials", []).append(dict(title="Дополнительная точка посадки на карте", text="",
                href=f"https://yandex.ru/maps/?pt={lon},{lat}&z=17", photo=""))
    if product.get("price", 0) > 0:
        result["price"] = int(product["price"])
    if product.get("discount", 0) > product.get("price", 0):
        result["priceOld"] = int(product["discount"])
    if product.get("capacity", 0) > 0:
        result["capacity"] = product["capacity"]
    if section in FLEET:
        if not result.get("capacity") or not result.get("price"):
            raise ValueError(f"Missing rental terms for {source}")
        if product.get("rating"):
            result["catalogRating"] = product["rating"]
        if any(block["name"] == "reviewsYa" for block in response["components"]):
            result["companyReviews"] = True
        length = next((v for k, v in attrs.items() if k.lower() == "длина"), "")
        length = re.search(r"\d+(?:[.,]\d+)?", length) or next((m for tag in tags if (m := re.fullmatch(r"(\d+(?:[.,]\d+)?)\s*м\.?", tag, re.I))), None)
        if length:
            result["length"] = re.search(r"\d+(?:[.,]\d+)?", length[0])[0].replace(",", ".")
        result["amenities"] = [tag for tag in tags if not re.match(r"^\d+(?:[.,]\d+)?\s*м\.?$", tag, re.I)]
        filters = [item["name"].strip() for item in product.get("search_tags", []) if item.get("name")]
        if filters:
            result["searchTags"] = filters
        if (toilet := (product.get("toilet") or "").strip()) and toilet not in result["amenities"]:
            result["amenities"].append(toilet)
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
    if schema := product_schema(page.get("script")):
        result["schemaProduct"] = schema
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
