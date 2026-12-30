//! Finds out whether a video has already been downloaded.

use std::{
    collections::HashMap,
    fs,
    path::{Path, PathBuf},
    time::UNIX_EPOCH,
};

use serde::Serialize;
use tauri::Url;

use crate::{analyzer::Quality, db::HistoryEntry, downloader::safe_file_name};

/// Link parameters that say how a link was shared, not which video it is.
const SHARING_PARAMS: [&str; 9] = [
    "si", "feature", "fbclid", "igsh", "igshid", "mibextid", "ref", "s", "t",
];

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Duplicate {
    /// Milliseconds since the Unix epoch.
    downloaded_at: i64,
    size_bytes: u64,
    /// `None` when history remembers the video but its file is gone.
    pub file_path: Option<String>,
}

/// Identifies a video however its link was written. Audio and video count
/// separately: wanting the MP3 of a video you already have isn't a mistake.
#[derive(Clone, Debug, Eq, Hash, PartialEq)]
struct Key {
    video: String,
    playlist_item: u32,
    audio: bool,
}

impl Key {
    fn new(url: &str, playlist_item: Option<u32>, quality: Quality) -> Self {
        Self {
            video: video_id(url),
            playlist_item: playlist_item.unwrap_or(1),
            audio: quality == Quality::Mp3,
        }
    }
}

/// Earlier downloads, arranged for checking many videos in a row.
pub struct Library<'a> {
    folder: &'a Path,
    entries: HashMap<Key, Vec<&'a HistoryEntry>>,
    /// Which video each downloaded file belongs to.
    owners: HashMap<String, Key>,
}

impl<'a> Library<'a> {
    /// `history` is expected newest first.
    pub fn new(history: &'a [HistoryEntry], folder: &'a Path) -> Self {
        let mut entries: HashMap<Key, Vec<&HistoryEntry>> = HashMap::new();
        let mut owners = HashMap::new();
        for entry in history {
            let key = Key::new(&entry.url, entry.playlist_item, entry.quality);
            owners
                .entry(entry.file_path.to_lowercase())
                .or_insert_with(|| key.clone());
            entries.entry(key).or_default().push(entry);
        }
        Self {
            folder,
            entries,
            owners,
        }
    }

    pub fn find(
        &self,
        url: &str,
        playlist_item: Option<u32>,
        quality: Quality,
        title: Option<&str>,
    ) -> Option<Duplicate> {
        let key = Key::new(url, playlist_item, quality);
        let downloaded = self.entries.get(&key).map_or(&[][..], Vec::as_slice);
        if let Some(entry) = downloaded
            .iter()
            .find(|entry| Path::new(&entry.file_path).is_file())
        {
            return Some(from_history(entry, Some(entry.file_path.clone())));
        }
        title
            .and_then(|title| self.find_file(&key, title))
            .or_else(|| downloaded.first().map(|entry| from_history(entry, None)))
    }

    /// Looks for the file this download would be saved as.
    fn find_file(&self, key: &Key, title: &str) -> Option<Duplicate> {
        let extension = if key.audio { "mp3" } else { "mp4" };
        let path: PathBuf = self
            .folder
            .join(format!("{}.{extension}", safe_file_name(title)));
        let metadata = fs::metadata(&path).ok().filter(|found| found.is_file())?;
        let path = path.display().to_string();
        // Different videos can share a title, such as "Video by someone".
        if self
            .owners
            .get(&path.to_lowercase())
            .is_some_and(|owner| owner != key)
        {
            return None;
        }
        let modified = metadata.modified().ok()?.duration_since(UNIX_EPOCH).ok()?;
        Some(Duplicate {
            downloaded_at: i64::try_from(modified.as_millis()).ok()?,
            size_bytes: metadata.len(),
            file_path: Some(path),
        })
    }
}

fn from_history(entry: &HistoryEntry, file_path: Option<String>) -> Duplicate {
    Duplicate {
        downloaded_at: entry.downloaded_at,
        size_bytes: entry.size_bytes,
        file_path,
    }
}

/// The site's own id for the video where the link contains one, otherwise the
/// link without its sharing extras.
fn video_id(link: &str) -> String {
    let Ok(url) = Url::parse(link) else {
        return link.to_owned();
    };
    let host = url.host_str().unwrap_or_default();
    let host = ["www.", "m.", "mobile.", "music.", "web."]
        .iter()
        .find_map(|prefix| host.strip_prefix(prefix))
        .unwrap_or(host);
    let segments: Vec<&str> = url
        .path_segments()
        .map(|parts| parts.filter(|part| !part.is_empty()).collect())
        .unwrap_or_default();
    let after = |names: &[&str]| {
        let index = segments.iter().position(|part| names.contains(part))?;
        segments.get(index + 1).map(|id| (*id).to_owned())
    };
    let query = |name: &str| {
        url.query_pairs()
            .find(|(key, _)| key == name)
            .map(|(_, value)| value.into_owned())
    };

    let (site, id) = match host {
        "youtu.be" => ("youtube", segments.first().map(|id| (*id).to_owned())),
        "youtube.com" => (
            "youtube",
            query("v").or_else(|| after(&["shorts", "live", "embed"])),
        ),
        "tiktok.com" => ("tiktok", after(&["video"])),
        "x.com" | "twitter.com" => ("x", after(&["status"])),
        "instagram.com" => ("instagram", after(&["p", "reel", "reels", "tv"])),
        "facebook.com" => (
            "facebook",
            query("v").or_else(|| after(&["reel"])).or_else(|| {
                // The id comes last: /page/videos/optional-title/123/
                segments.contains(&"videos").then_some(())?;
                let last = segments.last()?;
                let numeric = last.chars().all(|c| c.is_ascii_digit());
                numeric.then(|| (*last).to_owned())
            }),
        ),
        _ => ("", None),
    };
    if let Some(id) = id {
        return format!("{site}:{id}");
    }

    let mut params: Vec<String> = url
        .query_pairs()
        .filter(|(key, _)| !key.starts_with("utm_") && !SHARING_PARAMS.contains(&key.as_ref()))
        .map(|(key, value)| format!("{key}={value}"))
        .collect();
    params.sort();
    format!("{host}/{}?{}", segments.join("/"), params.join("&"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(url: &str, quality: Quality, file: &Path) -> HistoryEntry {
        HistoryEntry {
            id: 1,
            url: url.into(),
            playlist_item: None,
            title: "Clip".into(),
            site: "YouTube".into(),
            thumbnail_url: None,
            quality,
            size_bytes: 42,
            file_path: file.display().to_string(),
            downloaded_at: 1000,
        }
    }

    #[test]
    fn different_links_to_one_video_match() {
        let same = [
            &[
                "https://youtu.be/TIl_u7rVA3o?si=akyU",
                "https://www.youtube.com/watch?v=TIl_u7rVA3o&list=PL1&t=5",
                "https://m.youtube.com/shorts/TIl_u7rVA3o",
            ][..],
            &[
                "https://twitter.com/a/status/12?s=20",
                "https://x.com/a/status/12",
            ],
            &[
                "https://www.facebook.com/page/videos/some-title/99/",
                "https://facebook.com/watch/?v=99",
                "https://m.facebook.com/reel/99",
            ],
            &[
                "https://example.com/a/?utm_source=x&id=2",
                "https://www.example.com/a?id=2",
            ],
        ];
        for links in same {
            for link in links {
                assert_eq!(video_id(link), video_id(links[0]), "{link}");
            }
        }
        assert_ne!(
            video_id("https://example.com/a?id=2"),
            video_id("https://example.com/a?id=3")
        );
        assert_ne!(
            video_id("https://youtu.be/aaa"),
            video_id("https://youtu.be/AAA")
        );
    }

    #[test]
    fn finds_history_with_or_without_its_file() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("Old name.mp4");
        let history = [entry("https://youtu.be/a", Quality::P720, &file)];
        let library = Library::new(&history, dir.path());
        let find = |quality| {
            library.find(
                "https://www.youtube.com/watch?v=a",
                None,
                quality,
                Some("New"),
            )
        };

        assert_eq!(find(Quality::Best).unwrap().file_path, None);
        fs::write(&file, "x").unwrap();
        let found = find(Quality::Best).unwrap();
        assert_eq!(found.file_path, Some(file.display().to_string()));
        assert_eq!((found.downloaded_at, found.size_bytes), (1000, 42));
        assert_eq!(find(Quality::Mp3), None);
    }

    #[test]
    fn finds_a_file_history_does_not_know() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("Clip.mp4");
        fs::write(&file, "12345").unwrap();
        let find = |history: &[HistoryEntry]| {
            Library::new(history, dir.path()).find(
                "https://youtu.be/b",
                None,
                Quality::Best,
                Some("Clip"),
            )
        };
        assert_eq!(find(&[]).unwrap().size_bytes, 5);
        // The same file name, but known to be another video.
        assert_eq!(
            find(&[entry("https://youtu.be/a", Quality::Best, &file)]),
            None
        );
    }

    #[test]
    fn an_unknown_title_still_matches_history() {
        let history = [entry(
            "https://youtu.be/a",
            Quality::Best,
            Path::new("Z:\\gone.mp4"),
        )];
        let library = Library::new(&history, Path::new("Z:\\"));
        let found = library.find("https://youtu.be/a", None, Quality::Best, None);
        assert_eq!(found.map(|duplicate| duplicate.file_path), Some(None));
    }
}
