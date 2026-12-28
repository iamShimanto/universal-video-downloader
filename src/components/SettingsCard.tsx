import type { ReactNode } from "react";

export function SettingsCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-3 text-[15px] font-semibold">{title}</h2>
      <div className="divide-y divide-line rounded-card border border-line bg-surface">
        {children}
      </div>
    </section>
  );
}

interface SettingRowProps {
  label: string;
  hint?: string;
  children: ReactNode;
}

export function SettingRow({ label, hint, children }: SettingRowProps) {
  return (
    <div className="flex min-h-18 items-center justify-between gap-8 px-5 py-4">
      <div className="min-w-0">
        <p className="font-medium">{label}</p>
        {hint && <p className="mt-1 text-[13px] leading-5 wrap-anywhere text-secondary">{hint}</p>}
      </div>
      {children}
    </div>
  );
}
