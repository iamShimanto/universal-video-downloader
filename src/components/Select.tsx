import { ChevronDown } from "lucide-react";

interface SelectProps<T extends string> {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}

export function Select<T extends string>({ label, value, options, onChange }: SelectProps<T>) {
  return (
    <div className="relative shrink-0">
      <select
        aria-label={label}
        value={value}
        onChange={(event) => {
          const picked = options[event.target.selectedIndex];
          if (picked) onChange(picked.value);
        }}
        className="h-10 w-48 appearance-none rounded-control border border-line bg-elevated pr-10 pl-4 font-medium transition hover:border-muted"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <ChevronDown
        size={16}
        className="pointer-events-none absolute top-3 right-3.5 text-secondary"
      />
    </div>
  );
}
