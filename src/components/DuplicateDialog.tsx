import { useEffect, useRef } from "react";
import { addWithoutChecking, openDownloadedFile } from "../lib/actions";
import { formatBytes, formatDay } from "../lib/format";
import { useApp } from "../lib/store";
import type { Duplicate, NewDownload } from "../lib/types";
import { Button } from "./Button";
import { Thumbnail } from "./Thumbnail";

const close = () => useApp.setState({ duplicatePrompt: null });

/** Asks before downloading a video the user already has. */
export function DuplicateDialog() {
  const prompt = useApp((state) => state.duplicatePrompt);
  if (prompt === null) return null;
  return <Dialog download={prompt.download} existing={prompt.existing} />;
}

interface DialogProps {
  download: NewDownload;
  existing: Duplicate;
}

function Dialog({ download, existing }: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { filePath } = existing;

  // A modal <dialog> keeps the keyboard inside it and closes on Escape.
  useEffect(() => dialog.current?.showModal(), []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="duplicate-title"
      onClose={close}
      className="m-auto w-[560px] animate-fade-in rounded-card border border-line bg-surface p-0 text-platinum backdrop:bg-canvas/80"
    >
      <div className="flex gap-5 p-5">
        <Thumbnail
          url={download.thumbnailUrl}
          audio={download.quality === "mp3"}
          className="w-40 self-start"
        />
        <div className="min-w-0 py-1">
          <h2 id="duplicate-title" className="line-clamp-3 text-base leading-6 font-semibold">
            {download.title ?? download.url}
          </h2>
          <p className="mt-2 leading-5 text-secondary tabular-nums">
            Already downloaded on {formatDay(existing.downloadedAt)} ·{" "}
            <span className="whitespace-nowrap">{formatBytes(existing.sizeBytes)}</span>
          </p>
          {filePath === null && (
            <p className="mt-1 leading-5 text-secondary">The file has been moved or deleted.</p>
          )}
        </div>
      </div>
      <div className="flex justify-end gap-3 border-t border-line p-5">
        <Button
          variant="primary"
          onClick={() => {
            close();
            void addWithoutChecking(download);
          }}
        >
          Download Again
        </Button>
        {filePath !== null && (
          <Button
            onClick={() => {
              close();
              void openDownloadedFile(filePath);
            }}
          >
            Open Existing File
          </Button>
        )}
        <Button onClick={close}>Cancel</Button>
      </div>
    </dialog>
  );
}
