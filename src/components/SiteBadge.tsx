export function SiteBadge({ site }: { site: string }) {
  return (
    <span className="shrink-0 rounded-full border border-line bg-elevated px-2.5 text-xs leading-[22px] text-secondary">
      {site}
    </span>
  );
}
