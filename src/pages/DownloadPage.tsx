import { PasteBox } from "../components/PasteBox";
import { PlaylistCard } from "../components/PlaylistCard";
import { RecentStrip } from "../components/RecentStrip";
import { VideoCard, VideoCardSkeleton } from "../components/VideoCard";
import { useApp } from "../lib/store";
import { playlistInVideoLink } from "../lib/url";

export function DownloadPage() {
  return (
    <div className="mx-auto flex min-h-full w-full max-w-4xl animate-fade-in flex-col gap-10 px-8 pt-12 pb-10">
      <div>
        <h1 className="text-center text-[32px] leading-10 font-semibold tracking-tight">
          Download a video
        </h1>
        <p className="mt-2 mb-8 text-center text-[15px] text-secondary">
          Works with YouTube, Facebook, TikTok, Instagram, X, Vimeo and most other sites.
        </p>
        <PasteBox />
      </div>
      <AnalysisView />
      <RecentStrip />
    </div>
  );
}

function AnalysisView() {
  const analysis = useApp((state) => state.analysis);
  const link = useApp((state) => state.analyzedLink);

  if (analysis.status === "idle") return null;
  if (analysis.status === "loading") return <VideoCardSkeleton />;
  if (analysis.result.kind === "playlist") {
    return <PlaylistCard playlist={analysis.result.playlist} />;
  }
  return (
    <VideoCard
      video={analysis.result.video}
      playlistUrl={link === null ? null : playlistInVideoLink(link)}
    />
  );
}
