import { invoke } from "@tauri-apps/api/core";
import { downloadDir } from "@tauri-apps/api/path";
import { open } from "@tauri-apps/plugin-dialog";
import { openPath, revealItemInDir } from "@tauri-apps/plugin-opener";
import type { ToolVersions } from "./types";

export const getToolVersions = () => invoke<ToolVersions>("tool_versions");

export const getFreeSpace = (path: string) => invoke<number>("free_space", { path });

export const getDefaultDownloadFolder = () => downloadDir();

export const pickFolder = (current: string | null) =>
  open({ directory: true, title: "Choose download folder", defaultPath: current ?? undefined });

export const openFile = (path: string) => openPath(path);

export const showInFolder = (path: string) => revealItemInDir(path);
