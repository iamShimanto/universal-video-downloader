import { getCurrentWindow } from "@tauri-apps/api/window";
import { Copy, Minus, Square, X, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";

const appWindow = getCurrentWindow();

export function TitleBar() {
  const maximized = useMaximized();

  return (
    <header data-tauri-drag-region className="flex h-10 shrink-0 justify-end">
      <WindowButton icon={Minus} label="Minimize" onClick={() => void appWindow.minimize()} />
      <WindowButton
        icon={maximized ? Copy : Square}
        label={maximized ? "Restore" : "Maximize"}
        onClick={() => void appWindow.toggleMaximize()}
      />
      <WindowButton icon={X} label="Close" onClick={() => void appWindow.close()} close />
    </header>
  );
}

function useMaximized() {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    const refresh = async () => setMaximized(await appWindow.isMaximized());
    void refresh();
    const unlisten = appWindow.onResized(() => void refresh());
    return () => void unlisten.then((stop) => stop());
  }, []);

  return maximized;
}

interface WindowButtonProps {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  close?: boolean;
}

function WindowButton({ icon: Icon, label, onClick, close }: WindowButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={`grid w-12 place-items-center text-secondary transition -outline-offset-2 ${
        close ? "hover:bg-danger hover:text-canvas" : "hover:bg-elevated hover:text-platinum"
      }`}
    >
      <Icon size={close ? 16 : 14} strokeWidth={1.75} />
    </button>
  );
}
