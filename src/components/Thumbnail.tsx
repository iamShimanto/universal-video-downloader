import { Film, Music } from "lucide-react";
import { useState } from "react";

interface ThumbnailProps {
  url: string | null;
  audio?: boolean;
  /** Sets the width; the height follows from the 16:9 shape. */
  className: string;
}

export function Thumbnail({ url, audio, className }: ThumbnailProps) {
  const [state, setState] = useState<"loading" | "loaded" | "failed">("loading");
  const Icon = audio ? Music : Film;

  return (
    <div
      className={`relative grid aspect-video shrink-0 place-items-center overflow-hidden rounded-control bg-elevated text-muted ${className}`}
    >
      <Icon size={20} strokeWidth={1.5} />
      {url !== null && state !== "failed" && (
        <img
          src={url}
          alt=""
          draggable={false}
          onLoad={() => setState("loaded")}
          onError={() => setState("failed")}
          className={`absolute inset-0 size-full object-cover transition-opacity duration-200 ${
            state === "loaded" ? "opacity-100" : "opacity-0"
          }`}
        />
      )}
    </div>
  );
}
