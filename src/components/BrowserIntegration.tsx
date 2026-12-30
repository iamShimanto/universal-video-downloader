import { CircleCheck, Copy, FolderOpen, Puzzle, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { copyText, installBridge, openDownloadedFile, removeBridge } from "../lib/actions";
import { formatDate } from "../lib/format";
import { useApp } from "../lib/store";
import type { BridgeStatus } from "../lib/types";
import { Button } from "./Button";
import { SettingRow, SettingsCard } from "./SettingsCard";

const EXTENSIONS_PAGE = "chrome://extensions";

const names = (list: string[]) => new Intl.ListFormat("en").format(list);

function describe({ browsers }: BridgeStatus): string {
  const registered = browsers.filter((browser) => browser.registered).map(({ name }) => name);
  if (registered.length > 0) return `Installed for ${names(registered)}.`;
  if (browsers.length === 0) return "No supported browser was found on this computer.";
  return `Lets the extension in ${names(browsers.map(({ name }) => name))} send videos to this app.`;
}

export function BrowserIntegration() {
  const bridge = useApp((state) => state.bridge);
  if (bridge === null) return null;

  const { browsers, extensionFolder, lastContact } = bridge;
  const installed = browsers.some((browser) => browser.registered);
  const complete = installed && browsers.every((browser) => browser.registered);

  return (
    <SettingsCard title="Browser Integration">
      <SettingRow label="Chrome extension bridge" hint={describe(bridge)}>
        <div className="flex shrink-0 gap-3">
          {!complete && (
            <Button
              variant="primary"
              icon={Puzzle}
              disabled={browsers.length === 0}
              onClick={() => void installBridge()}
            >
              Install Chrome Extension Bridge
            </Button>
          )}
          {installed && (
            <Button icon={Trash2} onClick={() => void removeBridge()}>
              Remove
            </Button>
          )}
        </div>
      </SettingRow>

      {installed && (
        <>
          <SettingRow
            label="Connection"
            hint={
              lastContact === null
                ? "The extension hasn't been in touch since the app started. Click its icon in the browser to check."
                : `Last heard from ${lastContact.browser}: ${formatDate(lastContact.at)}.`
            }
          >
            <span className="flex shrink-0 items-center gap-2 text-secondary">
              {lastContact !== null && <CircleCheck size={16} className="text-success" />}
              {lastContact === null ? "Waiting" : "Connected"}
            </span>
          </SettingRow>
          <SettingRow label="Extension folder" hint={extensionFolder}>
            <div className="flex shrink-0 gap-3">
              <Button icon={Copy} onClick={() => void copyText(extensionFolder)}>
                Copy path
              </Button>
              <Button icon={FolderOpen} onClick={() => void openDownloadedFile(extensionFolder)}>
                Open
              </Button>
            </div>
          </SettingRow>
          <div className="px-5 py-4">
            <p className="font-medium">Add the extension to your browser</p>
            <ol className="mt-3 flex flex-col gap-3 text-secondary">
              <Step number={1}>
                Copy{" "}
                <button
                  type="button"
                  className="rounded font-medium text-platinum underline decoration-line underline-offset-4 transition hover:decoration-secondary"
                  onClick={() => void copyText(EXTENSIONS_PAGE)}
                >
                  {EXTENSIONS_PAGE}
                </button>{" "}
                and open it in the browser&apos;s address bar.
              </Step>
              <Step number={2}>Turn on Developer mode. Chrome shows it at the top right.</Step>
              <Step number={3}>Choose Load unpacked, then pick the extension folder above.</Step>
              <Step number={4}>Reload any pages that were already open.</Step>
            </ol>
          </div>
        </>
      )}
    </SettingsCard>
  );
}

function Step({ number, children }: { number: number; children: ReactNode }) {
  return (
    <li className="flex items-start gap-3">
      <span
        aria-hidden="true"
        className="grid size-5 shrink-0 place-items-center rounded-full border border-line bg-elevated text-xs font-medium text-platinum tabular-nums"
      >
        {number}
      </span>
      <span className="leading-5">{children}</span>
    </li>
  );
}
