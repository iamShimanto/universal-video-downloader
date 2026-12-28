import { PasteBox } from "../components/PasteBox";
import { RecentStrip } from "../components/RecentStrip";
import { VideoCard, VideoCardSkeleton } from "../components/VideoCard";
import { useApp } from "../lib/store";

export function DownloadPage() {
  const analysis = useApp((state) => state.analysis);

  return (
    <div className="mx-auto flex min-h-full w-full max-w-4xl animate-fade-in flex-col gap-10 px-8 pt-12 pb-10">
      <div>
        <h1 className="text-center text-[32px] leading-10 font-semibold tracking-tight">
          Download a video
        </h1>
        <p className="mt-2 mb-8 text-center text-[15px] text-secondary">
          Works with YouTube, Facebook, TikTok, Instagram, X, Vimeo and most other sites.
        </p>
        <PasteBox busy={analysis.status === "loading"} />
      </div>

      {analysis.status === "loading" && <VideoCardSkeleton />}
      {analysis.status === "ready" && (
        <VideoCard key={analysis.video.url} video={analysis.video} />
      )}
      <RecentStrip />
    </div>
  );
}
