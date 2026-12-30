import { Link2 } from "lucide-react";
import { useEffect, useState } from "react";
import { analyze } from "../lib/actions";

const isText = (event: DragEvent) =>
  event.dataTransfer?.types.some((type) => type === "text/uri-list" || type === "text/plain");

/** Lets a link or text be dropped anywhere in the window. */
export function DropOverlay() {
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const over = (event: DragEvent) => {
      // Without this the window would open whatever is dropped on it.
      event.preventDefault();
      if (isText(event)) setDragging(true);
    };
    const leave = (event: DragEvent) => {
      if (event.relatedTarget === null) setDragging(false);
    };
    const drop = (event: DragEvent) => {
      event.preventDefault();
      setDragging(false);
      const text =
        event.dataTransfer?.getData("text/uri-list") || event.dataTransfer?.getData("text/plain");
      if (text) void analyze(text);
    };

    window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragover", over);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
    };
  }, []);

  if (!dragging) return null;
  return (
    <div className="pointer-events-none fixed inset-0 z-40 grid animate-fade-in place-items-center bg-canvas/90 p-6">
      <div className="grid size-full place-items-center rounded-card border-2 border-dashed border-muted">
        <p className="flex items-center gap-3 text-lg font-semibold">
          <Link2 size={22} />
          Drop the link to analyze it
        </p>
      </div>
    </div>
  );
}
