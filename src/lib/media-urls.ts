export function httpsUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : undefined;
  } catch {
    return undefined;
  }
}

export function publicMediaUrl(value: string) {
  return /^\/[a-zA-Z0-9][a-zA-Z0-9/_.-]+$/.test(value) && !value.split("/").includes("..") ? value : httpsUrl(value);
}

export function videoSource(value: string) {
  const address = publicMediaUrl(value);
  if (!address) return undefined;
  const url = new URL(address, "https://vip-boat.ru");
  if (/\.(mp4|webm)$/i.test(url.pathname)) return { src: address, direct: true };
  if (url.hostname === "rutube.ru") {
    const id = url.pathname.match(/^\/(?:video|play\/embed)\/([a-z0-9]+)\/?$/i)?.[1];
    if (id) return { src: "https://rutube.ru/play/embed/" + id + "/", direct: false };
  }
  if (["vk.com", "vk.ru", "vkvideo.ru"].includes(url.hostname)) {
    const id = url.pathname.match(/^\/video(-?\d+)_(\d+)\/?$/);
    if (!id && url.pathname !== "/video_ext.php") return;
    const owner = id?.[1] ?? url.searchParams.get("oid") ?? "";
    const clip = id?.[2] ?? url.searchParams.get("id") ?? "";
    if (!/^-?\d+$/.test(owner) || !/^\d+$/.test(clip)) return;
    const embed = new URL("/video_ext.php", url.origin);
    if (id) {
      embed.search = new URLSearchParams({ oid: owner, id: clip }).toString();
      for (const key of ["hash", "access_key", "hd", "t", "autoplay"]) {
        const value = url.searchParams.get(key);
        if (value) embed.searchParams.set(key, value);
      }
    } else {
      embed.search = url.search;
      for (const key of ["loop", "list", "playlist", "playlist_id"]) embed.searchParams.delete(key);
    }
    embed.searchParams.set("js_api", "1");
    return { src: embed.href, direct: false, vkId: owner + "_" + clip };
  }
}
