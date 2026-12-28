export function Logo({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" className="fill-platinum" />
      <path
        d="M10 8.5h12a1.3 1.3 0 0 1 1.1 2l-6 9.2a1.3 1.3 0 0 1-2.2 0l-6-9.2a1.3 1.3 0 0 1 1.1-2Z"
        className="fill-canvas"
      />
      <rect x="9" y="22.6" width="14" height="2" rx="1" className="fill-canvas" />
    </svg>
  );
}
