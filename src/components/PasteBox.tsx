import { ClipboardPaste, Link2, X } from "lucide-react";
import { analyze } from "../lib/actions";
import { useApp } from "../lib/store";
import { Button } from "./Button";

export function PasteBox() {
  const text = useApp((state) => state.linkText);
  const setText = useApp((state) => state.setLinkText);
  const busy = useApp((state) => state.analysis.status === "loading");
  const canAnalyze = text.trim() !== "" && !busy;

  return (
    <div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (canAnalyze) void analyze(text);
        }}
        className="flex items-end gap-3 rounded-card border border-line bg-surface p-3 transition focus-within:border-muted hover:border-muted"
      >
        <Link2 size={20} strokeWidth={1.75} className="mb-3.5 ml-2 shrink-0 text-secondary" />
        <textarea
          autoFocus
          rows={1}
          spellCheck={false}
          aria-label="Video links, one per line"
          placeholder="Paste a video link, or several on separate lines"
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
      <ClipboardChip />
    </div>
  );
}

function ClipboardChip() {
  const link = useApp((state) => state.suggestedLink);
  if (link === null) return null;

  return (
    <div className="mt-4 flex animate-fade-in justify-center">
      <div className="flex max-w-full items-center rounded-full border border-line bg-elevated transition hover:border-muted">
        <button
          type="button"
          title={link}
          onClick={() => void analyze(link)}
          className="flex h-9 min-w-0 items-center gap-2 rounded-full pl-4 font-medium"
        >
          <ClipboardPaste size={15} className="shrink-0" />
          <span className="shrink-0">Paste & Analyze</span>
          <span className="max-w-80 truncate font-normal text-secondary">
            {link.replace(/^https?:\/\/(www\.)?/, "")}
          </span>
        </button>
        <button
          type="button"
          aria-label="Dismiss suggestion"
          onClick={() => useApp.setState({ suggestedLink: null })}
          className="grid size-9 shrink-0 place-items-center rounded-full text-secondary transition hover:text-platinum"
        >
          <X size={15} />
        </button>
      </div>
    </div>
  );
}
