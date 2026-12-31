import { useState } from "react";

const images = {
  shelter: { src: "/quoti/art/chalet.webp", width: 625, height: 1250 },
  horizon: { src: "/quoti/art/phone.webp", width: 625, height: 625 },
  rhythm: { src: "/quoti/art/origami.webp", width: 625, height: 625 },
  room: {
    src: "/artwork/open-shelter-quoti-1600.webp",
    width: 1600,
    height: 711,
  },
} as const;
const roomSizes = [600, 1000, 1600, 1880]
  .map((width) => `/artwork/open-shelter-quoti-${width}.webp ${width}w`)
  .join(", ");

type StudioArtworkProps = {
  scene: keyof typeof images;
  className?: string;
  priority?: boolean;
  sizes?: string;
};

export const StudioArtwork = ({
  scene,
  className = "",
  priority = false,
  sizes,
}: StudioArtworkProps) => {
  const { src, width, height } = images[scene];
  const [failedSource, setFailedSource] = useState<string | null>(null);
  return (
    <div
      aria-hidden="true"
      className={`studio-artwork studio-artwork--parallax ${className}`}
      data-artwork={scene}
    >
      <picture>
        <img
          alt=""
          src={src}
          srcSet={scene === "room" ? roomSizes : undefined}
          sizes={scene === "room" ? sizes : undefined}
          width={width}
          height={height}
          draggable={false}
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : "auto"}
          decoding="async"
          onError={() => setFailedSource(src)}
          style={failedSource === src ? { visibility: "hidden" } : undefined}
        />
      </picture>
    </div>
  );
};
