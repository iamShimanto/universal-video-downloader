import type { ReactNode } from "react";

interface PageLayoutProps {
  title: string;
  toolbar?: ReactNode;
  children: ReactNode;
}

export function PageLayout({ title, toolbar, children }: PageLayoutProps) {
  return (
    <div className="mx-auto flex min-h-full w-full max-w-4xl animate-fade-in flex-col px-8 pt-4 pb-10">
      <div className="mb-6 flex min-h-10 items-center justify-between gap-6">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {toolbar}
      </div>
      {children}
    </div>
  );
}
