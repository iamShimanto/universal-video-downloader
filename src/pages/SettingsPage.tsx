import { FolderOpen, RefreshCw } from "lucide-react";
import { Button } from "../components/Button";
import { PageLayout } from "../components/PageLayout";
import { Select } from "../components/Select";
import { SettingRow, SettingsCard } from "../components/SettingsCard";
import { Switch } from "../components/Switch";
import { chooseDownloadFolder, updateYtDlp } from "../lib/actions";
import { QUALITIES, qualityLabel } from "../lib/format";
import { useApp } from "../lib/store";
import type { CookiesBrowser } from "../lib/types";
import { version } from "../../package.json";

const QUALITY_OPTIONS = QUALITIES.map((value) => ({ value, label: qualityLabel(value) }));

const PARALLEL_OPTIONS = ["1", "2", "3", "4", "5"].map((value) => ({ value, label: value }));

const BROWSER_OPTIONS: readonly { value: CookiesBrowser; label: string }[] = [
  { value: "none", label: "Don't use cookies" },
  { value: "firefox", label: "Firefox" },
  { value: "chrome", label: "Chrome" },
  { value: "edge", label: "Edge" },
];

export function SettingsPage() {
  const settings = useApp((state) => state.settings);
  const updateSettings = useApp((state) => state.updateSettings);
  const tools = useApp((state) => state.tools);

  return (
    <PageLayout title="Settings">
      <div className="flex flex-col gap-8">
        <SettingsCard title="Downloads">
          <SettingRow label="Download folder" hint={settings.downloadFolder ?? "Not set"}>
            <Button icon={FolderOpen} onClick={() => void chooseDownloadFolder()}>
              Change folder
            </Button>
          </SettingRow>
          <SettingRow label="Default quality" hint="Selected first when you analyze a link.">
            <Select
              label="Default quality"
              value={settings.defaultQuality}
              options={QUALITY_OPTIONS}
              onChange={(defaultQuality) => updateSettings({ defaultQuality })}
            />
          </SettingRow>
          <SettingRow label="Downloads at once" hint="The rest wait in the queue.">
            <Select
              label="Downloads at once"
              value={String(settings.parallelDownloads)}
              options={PARALLEL_OPTIONS}
              onChange={(value) => updateSettings({ parallelDownloads: Number(value) })}
            />
          </SettingRow>
        </SettingsCard>

        <SettingsCard title="Account cookies">
          <SettingRow
            label="Use cookies from"
            hint="For private or age-restricted videos you can watch when signed in. Firefox is the most reliable; Chrome and Edge often block access to their cookies."
          >
            <Select
              label="Use cookies from"
              value={settings.cookiesBrowser}
              options={BROWSER_OPTIONS}
              onChange={(cookiesBrowser) => updateSettings({ cookiesBrowser })}
            />
          </SettingRow>
        </SettingsCard>

        <SettingsCard title="Updates">
          <SettingRow
            label="yt-dlp"
            hint={tools === null ? "Checking version" : (tools.ytDlp ?? "Not found")}
          >
            <Button icon={RefreshCw} onClick={updateYtDlp}>
              Update now
            </Button>
          </SettingRow>
          <SettingRow
            label="Update yt-dlp when the app starts"
            hint="Sites change often. Staying current keeps downloads working."
          >
            <Switch
              label="Update yt-dlp when the app starts"
              checked={settings.autoUpdateYtDlp}
              onChange={(autoUpdateYtDlp) => updateSettings({ autoUpdateYtDlp })}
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
