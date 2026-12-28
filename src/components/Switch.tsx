interface SwitchProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export function Switch({ label, checked, onChange }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-label={label}
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`flex h-6 w-11 shrink-0 items-center rounded-full border px-[3px] transition ${
        checked
          ? "border-platinum bg-platinum hover:bg-white"
          : "border-muted bg-elevated hover:border-secondary"
      }`}
    >
      <span
        className={`size-4 rounded-full transition ${
          checked ? "translate-x-5 bg-canvas" : "bg-secondary"
        }`}
      />
    </button>
  );
}
