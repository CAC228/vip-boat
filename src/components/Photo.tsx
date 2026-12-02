import { cardSizes, responsivePhoto } from "@/lib/media";
import { publicMediaUrl } from "@/lib/media-urls";

export function Photo({ src, className = "", label = "", sizes = cardSizes, priority = false }: {
  src: string;
  className?: string;
  label?: string;
  sizes?: string;
  priority?: boolean;
}) {
  const image = responsivePhoto(src, sizes);
  const provided = image ? undefined : publicMediaUrl(src);
  const loading = priority ? "eager" : "lazy";
  const fetchPriority = priority ? "high" : undefined;
  const img = image && (
    // Local variants already encode the right widths.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={image.src} srcSet={image.srcSet} sizes={image.sizes} width={image.width} height={image.height}
      alt={label} loading={loading} fetchPriority={fetchPriority} decoding="async" />
  );
  return (
    <div className={`photo ${className}`}>
      {image?.avifSrcSet ? <picture>
        <source type="image/avif" srcSet={image.avifSrcSet} sizes={image.sizes} />
        {img}
      </picture> : img}
      {!image && provided && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={provided} alt={label} loading={loading} fetchPriority={fetchPriority} decoding="async" />
      )}
    </div>
  );
}
