import { CircleAlert, CircleCheck, Info, X } from "lucide-react";
import { useEffect } from "react";
import { useApp, type Toast } from "../lib/store";

const VISIBLE_MS = 5000;

const ICONS = {
  success: <CircleCheck size={18} className="text-success" />,
  error: <CircleAlert size={18} className="text-danger" />,
  info: <Info size={18} className="text-secondary" />,
} as const;

export function Toaster() {
  const toasts = useApp((state) => state.toasts);

  return (
    <div aria-live="polite" className="fixed right-6 bottom-6 z-50 flex w-88 flex-col gap-2">
      {toasts.map((toast) => (
        <ToastCard key={toast.id} toast={toast} />
      ))}
    </div>
  );
}

function ToastCard({ toast }: { toast: Toast }) {
  const dismissToast = useApp((state) => state.dismissToast);

  useEffect(() => {
    const timer = setTimeout(() => dismissToast(toast.id), VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [dismissToast, toast.id]);

  return (
    <div className="flex animate-toast-in items-start gap-3 rounded-card border border-line bg-elevated p-4">
      <span className="mt-px shrink-0">{ICONS[toast.kind]}</span>
      <p className="min-w-0 flex-1 leading-5 wrap-break-word">{toast.message}</p>
      <button
        type="button"
        aria-label="Dismiss"
        onClick={() => dismissToast(toast.id)}
        className="shrink-0 rounded text-secondary transition hover:text-platinum"
      >
        <X size={16} />
      </button>
    </div>
  );
}
