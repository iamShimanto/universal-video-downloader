import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  text: string;
  action?: ReactNode;
}

export function EmptyState({ icon: Icon, title, text, action }: EmptyStateProps) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center pb-16 text-center">
      <span className="grid size-16 place-items-center rounded-card border border-line bg-surface text-secondary">
        <Icon size={26} strokeWidth={1.5} />
      </span>
      <h2 className="mt-6 text-base font-semibold">{title}</h2>
      <p className="mt-2 max-w-sm leading-6 text-secondary">{text}</p>
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}
