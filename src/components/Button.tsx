import type { LucideIcon } from "lucide-react";
import type { ComponentProps } from "react";

const VARIANTS = {
  primary: "bg-platinum text-canvas hover:bg-white active:bg-platinum/90",
  secondary: "border border-line bg-elevated text-platinum hover:border-muted",
} as const;

const SIZES = {
  md: "h-10 px-4 text-sm",
  lg: "h-12 px-6 text-[15px]",
} as const;

interface ButtonProps extends Omit<ComponentProps<"button">, "className"> {
  variant?: keyof typeof VARIANTS;
  size?: keyof typeof SIZES;
  icon?: LucideIcon;
}

export function Button({
  variant = "secondary",
  size = "md",
  icon: Icon,
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type="button"
      {...rest}
      className={`inline-flex shrink-0 items-center justify-center gap-2 rounded-control font-medium whitespace-nowrap transition disabled:pointer-events-none disabled:opacity-40 ${VARIANTS[variant]} ${SIZES[size]}`}
    >
      {Icon && <Icon size={16} strokeWidth={2} />}
      {children}
    </button>
  );
}

interface IconButtonProps {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  danger?: boolean;
  pressed?: boolean;
}

export function IconButton({ icon: Icon, label, onClick, danger, pressed }: IconButtonProps) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={pressed}
      onClick={onClick}
      className={`grid size-9 shrink-0 place-items-center rounded-control transition hover:bg-elevated ${
        danger ? "hover:text-danger" : "hover:text-platinum"
      } ${pressed ? "bg-elevated text-platinum" : "text-secondary"}`}
    >
      <Icon size={17} strokeWidth={1.75} />
    </button>
  );
}
