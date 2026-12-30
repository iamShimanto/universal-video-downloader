import { FolderOpen, RefreshCw } from "lucide-react";
import { BrowserIntegration } from "../components/BrowserIntegration";
import { Button } from "../components/Button";
import { PageLayout } from "../components/PageLayout";
import { Select } from "../components/Select";
import { SettingRow, SettingsCard } from "../components/SettingsCard";
import { Switch } from "../components/Switch";
import {
  changeSettings,
  chooseDownloadFolder,
  openNotificationSettings,
  updateYtDlp,
} from "../lib/actions";
import { QUALITY_OPTIONS } from "../lib/format";
import { useApp } from "../lib/store";
import type { CookiesBrowser } from "../lib/types";
import { version } from "../../package.json";

const PARALLEL_OPTIONS = ["1", "2", "3", "4", "5"].map((value) => ({ value, label: value }));

const IS_LINUX = navigator.userAgent.includes("Linux");

const BROWSER_OPTIONS: readonly { value: CookiesBrowser; label: string }[] = [
  { value: "none", label: "Don't use cookies" },
  { value: "firefox", label: "Firefox" },
  { value: "chrome", label: "Chrome" },
  ...(IS_LINUX
    ? ([
        { value: "chromium", label: "Chromium" },
        { value: "brave", label: "Brave" },
      ] as const)
    : []),
  { value: "edge", label: "Edge" },
];

const COOKIES_HINT = IS_LINUX
  ? "For private or age-restricted videos you can watch when signed in. Choose the browser where you're signed in."
  : "For private or age-restricted videos you can watch when signed in. Firefox is the most reliable; Chrome and Edge often block access to their cookies.";

export function SettingsPage() {
  const settings = useApp((state) => state.settings);
  const updating = useApp((state) => state.updatingYtDlp);
  const blocked = useApp((state) => state.notificationsBlocked && state.settings.desktopNotifications);
  const tools = useApp((state) => state.tools);

  return (
    <PageLayout title="Settings">
      <div className="flex flex-col gap-8">
        <SettingsCard title="Downloads">
          <SettingRow label="Download folder" hint={settings.downloadFolder}>
            <Button icon={FolderOpen} onClick={() => void chooseDownloadFolder()}>
              Change folder
            </Button>
          </SettingRow>
          <SettingRow label="Default quality" hint="Selected first when you analyze a link, and used when you add several at once.">
            <Select
              label="Default quality"
              value={settings.defaultQuality}
              options={QUALITY_OPTIONS}
              onChange={(defaultQuality) => void changeSettings({ defaultQuality })}
            />
          </SettingRow>
          <SettingRow label="Downloads at once" hint="The rest wait in the queue.">
            <Select
              label="Downloads at once"
              value={String(settings.parallelDownloads)}
              options={PARALLEL_OPTIONS}
              onChange={(value) => void changeSettings({ parallelDownloads: Number(value) })}
            />
          </SettingRow>
          <SettingRow
            label="Warn on duplicate downloads"
            hint="Asks before downloading a video you already have. When you add several at once, duplicates are skipped."
          >
            <Switch
              label="Warn on duplicate downloads"
              checked={settings.warnOnDuplicates}
              onChange={(warnOnDuplicates) => void changeSettings({ warnOnDuplicates })}
            />
          </SettingRow>
        </SettingsCard>

        <SettingsCard title="Notifications">
          <SettingRow
            label="Desktop notifications"
            hint={
              blocked
                ? "Windows is blocking notifications, so you'll only see messages inside the app."
                : "Shown when downloads finish or fail while you're using another window."
            }
          >
            <div className="flex shrink-0 items-center gap-4">
              {blocked && (
                <Button onClick={() => void openNotificationSettings()}>
                  Open Windows Settings
                </Button>
              )}
              <Switch
                label="Desktop notifications"
                checked={settings.desktopNotifications}
                onChange={(desktopNotifications) => void changeSettings({ desktopNotifications })}
              />
            </div>
          </SettingRow>
          <SettingRow label="Completion sound" hint="Plays once when your downloads finish.">
            <Switch
              label="Completion sound"
              checked={settings.completionSound}
              onChange={(completionSound) => void changeSettings({ completionSound })}
            />
          </SettingRow>
        </SettingsCard>

        <BrowserIntegration />

        <SettingsCard title="Account cookies">
          <SettingRow
            label="Use cookies from"
            hint={COOKIES_HINT}
          >
            <Select
              label="Use cookies from"
              value={settings.cookiesBrowser}
              options={BROWSER_OPTIONS}
              onChange={(cookiesBrowser) => void changeSettings({ cookiesBrowser })}
            />
          </SettingRow>
        </SettingsCard>

        <SettingsCard title="Updates">
          <SettingRow
            label="yt-dlp"
            hint={tools === null ? "Checking version" : (tools.ytDlp ?? "Not found")}
          >
            <Button icon={RefreshCw} disabled={updating} onClick={() => void updateYtDlp()}>
              {updating ? "Updating" : "Update now"}
            </Button>
          </SettingRow>
          <SettingRow
            label="Update yt-dlp when the app starts"
            hint="Sites change often. Staying current keeps downloads working."
          >
            <Switch
              label="Update yt-dlp when the app starts"
              checked={settings.autoUpdateYtDlp}
              onChange={(autoUpdateYtDlp) => void changeSettings({ autoUpdateYtDlp })}
            />
          </SettingRow>
        </SettingsCard>

        <SettingsCard title="About">
          <SettingRow label="Universal Video Downloader">
            <span className="text-secondary">Version {version}</span>
          </SettingRow>
          <SettingRow label="ffmpeg" hint="Joins video and audio, and converts to MP3.">
            <span className="text-secondary">
              {tools === null ? "Checking version" : (tools.ffmpeg ?? "Not found")}
            </span>
          </SettingRow>
        </SettingsCard>
      </div>
    </PageLayout>
  );
}
