import { Link2 } from "lucide-react";
import { useState } from "react";
import { analyze } from "../lib/actions";
import { Button } from "./Button";

export function PasteBox({ busy }: { busy: boolean }) {
  const [text, setText] = useState("");
  const canAnalyze = text.trim() !== "" && !busy;

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (canAnalyze) analyze(text);
      }}
      className="flex items-end gap-3 rounded-card border border-line bg-surface p-3 transition focus-within:border-muted hover:border-muted"
    >
      <Link2 size={20} strokeWidth={1.75} className="mb-3.5 ml-2 shrink-0 text-secondary" />
      <textarea
        autoFocus
        rows={1}
        spellCheck={false}
        aria-label="Video links, one per line"
        placeholder="Paste a video link"
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }}
        className="field-sizing-content max-h-48 min-h-12 flex-1 resize-none bg-transparent py-3 text-base leading-6 break-all outline-none select-text placeholder:text-secondary"
      />
      <Button type="submit" variant="primary" size="lg" disabled={!canAnalyze}>
        {busy ? "Analyzing" : "Analyze"}
      </Button>
    </form>
  );
}
