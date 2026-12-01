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
  if (["vk.com", "vkvideo.ru"].includes(url.hostname)) {
    const id = url.pathname.match(/^\/video(-?\d+)_(\d+)\/?$/);
    if (id) return { src: "https://vkvideo.ru/video_ext.php?oid=" + id[1] + "&id=" + id[2], direct: false };
    if (url.pathname === "/video_ext.php" && /^-?\d+$/.test(url.searchParams.get("oid") ?? "") &&
      /^\d+$/.test(url.searchParams.get("id") ?? "")) return { src: url.href, direct: false };
  }
}
