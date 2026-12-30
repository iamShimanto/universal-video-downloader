//! Asks yt-dlp what a link contains and turns the answer into data the UI can show.

use std::time::Duration;

use serde::{Deserialize, Serialize};

use crate::{
    errors::{self, Failure},
    settings::CookiesBrowser,
    tools::Tools,
};

const ANALYZE_TIMEOUT: Duration = Duration::from_secs(120);

/// Average bitrate of the MP3s ffmpeg makes at its best variable-rate setting.
const MP3_BITS_PER_SECOND: f64 = 245_000.0;

/// Longest playlist shown. Huge channels would take minutes to list in full.
const PLAYLIST_LIMIT: usize = 1000;

/// Capped qualities, best first. The number is the short side of the picture,
/// so a vertical 1080x1920 video counts as 1080p.
const CAPS: [(Quality, u32); 4] = [
    (Quality::P1080, 1080),
    (Quality::P720, 720),
    (Quality::P480, 480),
    (Quality::P360, 360),
];

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Serialize)]
pub enum Quality {
    #[serde(rename = "best")]
    Best,
    #[serde(rename = "1080")]
    P1080,
    #[serde(rename = "720")]
    P720,
    #[serde(rename = "480")]
    P480,
    #[serde(rename = "360")]
    P360,
    #[serde(rename = "mp3")]
    Mp3,
}

impl Quality {
    const ALL: [Self; 6] = [
        Self::Best,
        Self::P1080,
        Self::P720,
        Self::P480,
        Self::P360,
        Self::Mp3,
    ];

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Best => "best",
            Self::P1080 => "1080",
            Self::P720 => "720",
            Self::P480 => "480",
            Self::P360 => "360",
            Self::Mp3 => "mp3",
        }
    }

    pub fn parse(text: &str) -> Option<Self> {
        Self::ALL
            .into_iter()
            .find(|quality| quality.as_str() == text)
    }

    pub fn yt_dlp_args(self) -> Vec<String> {
        let args: Vec<&str> = match self {
            Self::Best => vec![
                "-f",
                "bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/bv*+ba/b",
                "--merge-output-format",
                "mp4",
            ],
            Self::Mp3 => vec![
                "-f",
                "ba/b",
                "-x",
                "--audio-format",
                "mp3",
                "--audio-quality",
                "0",
            ],
            _ => vec!["-f", "bv*+ba/b", "--merge-output-format", "mp4", "-S"],
        };
        let mut args: Vec<String> = args.into_iter().map(str::to_owned).collect();
        if !matches!(self, Self::Best | Self::Mp3) {
            // "res" is the short side; among equals, prefer what plays everywhere.
            args.push(format!("res:{},fps,ext:mp4:m4a", self.as_str()));
        }
        args
    }
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FormatOption {
    quality: Quality,
    size_bytes: Option<u64>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoInfo {
    pub url: String,
    pub playlist_item: Option<u32>,
    pub title: String,
    uploader: Option<String>,
    pub site: String,
    duration_seconds: Option<f64>,
    pub thumbnail_url: Option<String>,
    formats: Vec<FormatOption>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaylistEntry {
    url: String,
    /// Position inside `url`, for posts whose videos have no link of their own.
    playlist_item: Option<u32>,
    title: Option<String>,
    duration_seconds: Option<f64>,
    thumbnail_url: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaylistInfo {
    url: String,
    title: String,
    site: String,
    entries: Vec<PlaylistEntry>,
    /// More entries exist than are listed.
    truncated: bool,
}

#[derive(Debug, Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum Analysis {
    Video { video: VideoInfo },
    Playlist { playlist: PlaylistInfo },
}

/// The parts of yt-dlp's JSON this app reads, for videos and playlists alike.
#[derive(Default, Deserialize)]
#[serde(default)]
struct RawInfo {
    title: Option<String>,
    uploader: Option<String>,
    extractor_key: Option<String>,
    url: Option<String>,
    webpage_url: Option<String>,
    webpage_url_domain: Option<String>,
    duration: Option<f64>,
    thumbnail: Option<String>,
    thumbnails: Option<Vec<RawThumbnail>>,
    live_status: Option<String>,
    /// Sorted by yt-dlp from worst to best.
    formats: Option<Vec<RawFormat>>,
    entries: Option<Vec<Option<RawInfo>>>,
}

#[derive(Deserialize)]
struct RawThumbnail {
    url: Option<String>,
}

#[derive(Deserialize)]
struct RawFormat {
    ext: Option<String>,
    width: Option<u32>,
    height: Option<u32>,
    vcodec: Option<String>,
    acodec: Option<String>,
    filesize: Option<f64>,
    filesize_approx: Option<f64>,
    tbr: Option<f64>,
}

impl RawInfo {
    fn has_formats(&self) -> bool {
        self.formats
            .as_ref()
            .is_some_and(|formats| !formats.is_empty())
    }

    fn thumbnail_url(&self) -> Option<String> {
        let largest = || self.thumbnails.as_ref()?.last()?.url.clone();
        // The window only loads images over https.
        self.thumbnail
            .clone()
            .or_else(largest)
            .map(|url| url.replacen("http://", "https://", 1))
    }

    fn site(&self) -> String {
        site_name(
            self.extractor_key.as_deref().unwrap_or("Generic"),
            self.webpage_url_domain.as_deref(),
        )
    }
}

impl RawFormat {
    // yt-dlp writes "none" for a missing stream and leaves the field out when
    // it doesn't know, so an unknown codec counts as present.
    fn has_video(&self) -> bool {
        self.vcodec.as_deref() != Some("none") && !self.is_storyboard()
    }

    fn has_audio(&self) -> bool {
        self.acodec.as_deref() != Some("none") && !self.is_storyboard()
    }

    fn is_storyboard(&self) -> bool {
        self.ext.as_deref() == Some("mhtml")
    }

    fn is_mp4(&self) -> bool {
        self.ext.as_deref() == Some("mp4")
    }

    fn short_side(&self) -> Option<u32> {
        match (self.width, self.height) {
            (Some(width), Some(height)) => Some(width.min(height)),
            (_, height) => height,
        }
    }

    fn size(&self, duration: Option<f64>) -> Option<f64> {
        self.filesize
            .or(self.filesize_approx)
            .or_else(|| Some(self.tbr? * 1000.0 / 8.0 * duration?))
    }
}

/// Some servers only hand out a file to visitors of the page it belongs to.
pub fn referer_args(referer: Option<&str>) -> Vec<String> {
    referer.map_or_else(Vec::new, |page| vec!["--referer".into(), page.into()])
}

pub async fn analyze(
    tools: &Tools,
    url: &str,
    cookies: CookiesBrowser,
    referer: Option<&str>,
) -> Result<Analysis, Failure> {
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err(Failure::new(
            "That isn't a web link. Paste one that starts with https://",
        ));
    }

    let mut args = cookies.yt_dlp_args();
    args.extend(referer_args(referer));
    args.extend(
        [
            // One JSON document, listing playlist entries without opening each one.
            "-J",
            "--flat-playlist",
            // A video link that also names a playlist means the video.
            "--no-playlist",
            "--playlist-end",
            &PLAYLIST_LIMIT.to_string(),
            "--",
            url,
        ]
        .map(str::to_owned),
    );

    let output = tools
        .run_yt_dlp(&args, ANALYZE_TIMEOUT)
        .await
        .map_err(|error| errors::from_start(&error))?;
    match output.stdout.lines().find(|line| line.starts_with('{')) {
        Some(json) => parse(json, url),
        None => Err(errors::from_yt_dlp(&output.stderr)),
    }
}

fn parse(json: &str, requested_url: &str) -> Result<Analysis, Failure> {
    let mut info: RawInfo = serde_json::from_str(json)
        .map_err(|error| Failure::new(format!("Can't read the details of this video: {error}")))?;

    let Some(entries) = info.entries.take() else {
        let video = video_info(info, requested_url, None)?;
        return Ok(Analysis::Video { video });
    };

    let page_url = info
        .webpage_url
        .clone()
        .unwrap_or_else(|| requested_url.to_owned());
    let mut entries: Vec<RawInfo> = entries.into_iter().flatten().collect();

    // A post with a single video arrives as a playlist of one.
    if entries.len() == 1 && entries[0].has_formats() {
        let mut only = entries.remove(0);
        only.webpage_url = Some(page_url);
        let video = video_info(only, requested_url, Some(1))?;
        return Ok(Analysis::Video { video });
    }

    let truncated = entries.len() >= PLAYLIST_LIMIT;
    let mut listed = Vec::new();
    list_entries(entries, &page_url, &mut listed);
    if listed.is_empty() {
        return Err(Failure::new("No videos were found at this link."));
    }
    Ok(Analysis::Playlist {
        playlist: PlaylistInfo {
            title: info.title.clone().unwrap_or_else(|| "Playlist".into()),
            site: info.site(),
            url: page_url,
            entries: listed,
            truncated,
        },
    })
}

/// Channels nest their videos in tabs, so walk every level.
fn list_entries(entries: Vec<RawInfo>, page_url: &str, listed: &mut Vec<PlaylistEntry>) {
    for (index, mut entry) in entries.into_iter().enumerate() {
        if let Some(nested) = entry.entries.take() {
            list_entries(nested.into_iter().flatten().collect(), page_url, listed);
            continue;
        }
        if matches!(
            entry.title.as_deref(),
            Some("[Private video]" | "[Deleted video]")
        ) {
            continue;
        }
        let thumbnail_url = entry.thumbnail_url();
        let (url, playlist_item) = if entry.has_formats() {
            (Some(page_url.to_owned()), u32::try_from(index + 1).ok())
        } else {
            (entry.url.or(entry.webpage_url), None)
        };
        let Some(url) = url.filter(|url| url.starts_with("http")) else {
            continue;
        };
        listed.push(PlaylistEntry {
            url,
            playlist_item,
            title: entry.title,
            duration_seconds: entry.duration,
            thumbnail_url,
        });
    }
}

fn video_info(
    info: RawInfo,
    requested_url: &str,
    playlist_item: Option<u32>,
) -> Result<VideoInfo, Failure> {
    if info.live_status.as_deref() == Some("is_live") {
        return Err(Failure::new(
            "This is live right now. Try again after the stream ends.",
        ));
    }
    let formats = format_options(info.formats.as_deref().unwrap_or_default(), info.duration);
    if formats.is_empty() {
        return Err(Failure::new(
            "No downloadable video was found at this link.",
        ));
    }
    Ok(VideoInfo {
        site: info.site(),
        thumbnail_url: info.thumbnail_url(),
        url: info.webpage_url.unwrap_or_else(|| requested_url.to_owned()),
        playlist_item,
        title: info.title.unwrap_or_else(|| "Untitled video".into()),
        uploader: info.uploader,
        duration_seconds: info.duration,
        formats,
    })
}

fn format_options(formats: &[RawFormat], duration: Option<f64>) -> Vec<FormatOption> {
    let videos: Vec<&RawFormat> = formats.iter().filter(|format| format.has_video()).collect();
    let audio = formats
        .iter()
        .rfind(|format| !format.has_video() && format.has_audio());

    // Video-only streams are merged with the best audio, so count both.
    let total_size = |video: &RawFormat| {
        let audio_size = match audio {
            Some(audio) if !video.has_audio() => audio.size(duration)?,
            _ => 0.0,
        };
        Some((video.size(duration)? + audio_size) as u64)
    };

    let mut options = Vec::new();
    let best = videos
        .iter()
        .rfind(|video| video.is_mp4())
        .or(videos.last());
    if let Some(best) = best {
        options.push(FormatOption {
            quality: Quality::Best,
            size_bytes: total_size(best),
        });
    }

    for (index, &(quality, cap)) in CAPS.iter().enumerate() {
        let next_cap = CAPS.get(index + 1).map_or(0, |&(_, cap)| cap);
        let in_tier = videos
            .iter()
            .filter(|video| {
                video
                    .short_side()
                    .is_some_and(|side| side > next_cap && side <= cap)
            })
            // Ties go to the later format, which yt-dlp ranks higher.
            .max_by_key(|video| (video.short_side(), video.is_mp4()));
        if let Some(video) = in_tier {
            options.push(FormatOption {
                quality,
                size_bytes: total_size(video),
            });
        }
    }

    if formats.iter().any(RawFormat::has_audio) {
        options.push(FormatOption {
            quality: Quality::Mp3,
            size_bytes: duration.map(|seconds| (seconds * MP3_BITS_PER_SECOND / 8.0) as u64),
        });
    }
    options
}

fn site_name(extractor_key: &str, domain: Option<&str>) -> String {
    const KNOWN: [(&str, &str); 6] = [
        ("youtube", "YouTube"),
        ("facebook", "Facebook"),
        ("tiktok", "TikTok"),
        ("instagram", "Instagram"),
        ("twitter", "X"),
        ("vimeo", "Vimeo"),
    ];
    let key = extractor_key.to_lowercase();
    if let Some((_, name)) = KNOWN.iter().find(|(prefix, _)| key.starts_with(prefix)) {
        return (*name).into();
    }
    match domain {
        Some(domain) if key == "generic" => domain.into(),
        _ => extractor_key.into(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn options(formats: &str, duration: Option<f64>) -> Vec<(Quality, Option<u64>)> {
        let formats: Vec<RawFormat> = serde_json::from_str(formats).unwrap();
        format_options(&formats, duration)
            .into_iter()
            .map(|option| (option.quality, option.size_bytes))
            .collect()
    }

    #[test]
    fn adds_audio_size_to_video_only_streams() {
        let formats = r#"[
            {"ext":"mhtml","width":48,"height":27,"vcodec":"none","acodec":"none"},
            {"ext":"m4a","vcodec":"none","acodec":"mp4a","filesize":100},
            {"ext":"mp4","width":1280,"height":720,"vcodec":"avc1","acodec":"none","filesize":1000},
            {"ext":"webm","width":1280,"height":720,"vcodec":"vp9","acodec":"none","filesize":5000},
            {"ext":"mp4","width":1920,"height":1080,"vcodec":"avc1","acodec":"none","tbr":8},
            {"ext":"webm","width":3840,"height":2160,"vcodec":"vp9","acodec":"none","filesize":9000}
        ]"#;
        assert_eq!(
            options(formats, Some(8.0)),
            [
                (Quality::Best, Some(8100)),
                (Quality::P1080, Some(8100)),
                (Quality::P720, Some(1100)),
                (Quality::Mp3, Some(245_000)),
            ]
        );
    }

    #[test]
    fn vertical_video_is_named_by_its_short_side() {
        let formats = r#"[
            {"ext":"mp4","width":720,"height":1280,"vcodec":"h265","acodec":"aac","filesize":500}
        ]"#;
        assert_eq!(
            options(formats, None),
            [
                (Quality::Best, Some(500)),
                (Quality::P720, Some(500)),
                (Quality::Mp3, None),
            ]
        );
    }

    #[test]
    fn silent_or_unknown_formats() {
        let silent = r#"[{"ext":"mp4","vcodec":"h264","acodec":"none"}]"#;
        assert_eq!(options(silent, None), [(Quality::Best, None)]);
        assert_eq!(options("[]", None), []);
    }

    #[test]
    fn lists_playlists_and_channel_tabs() {
        let json = r#"{"title":"Blender","extractor_key":"YoutubeTab","entries":[
            {"title":"Videos","entries":[
                {"url":"https://youtu.be/a","title":"A","thumbnails":[{"url":"http://i/small"},{"url":"http://i/big"}]},
                null,
                {"url":"https://youtu.be/b","title":"[Private video]"}
            ]},
            {"title":"Shorts","entries":[{"url":"https://youtu.be/c"}]}
        ]}"#;
        let Ok(Analysis::Playlist { playlist }) = parse(json, "https://youtube.com/@x") else {
            panic!("expected a playlist");
        };
        assert_eq!(playlist.site, "YouTube");
        let urls: Vec<&str> = playlist.entries.iter().map(|e| e.url.as_str()).collect();
        assert_eq!(urls, ["https://youtu.be/a", "https://youtu.be/c"]);
        assert_eq!(
            playlist.entries[0].thumbnail_url.as_deref(),
            Some("https://i/big")
        );
    }

    #[test]
    fn posts_with_videos_that_have_no_own_link() {
        let video = r#"{"title":"V","webpage_url":"https://x.com/p","formats":[{"ext":"mp4"}]}"#;
        let one = format!(r#"{{"webpage_url":"https://x.com/p","entries":[{video}]}}"#);
        let Ok(Analysis::Video { video: only }) = parse(&one, "https://x.com/p") else {
            panic!("expected a video");
        };
        assert_eq!(only.playlist_item, Some(1));

        let two = format!(r#"{{"webpage_url":"https://x.com/p","entries":[{video},{video}]}}"#);
        let Ok(Analysis::Playlist { playlist }) = parse(&two, "https://x.com/p") else {
            panic!("expected a playlist");
        };
        let items: Vec<_> = playlist.entries.iter().map(|e| e.playlist_item).collect();
        assert_eq!(items, [Some(1), Some(2)]);
    }

    #[test]
    fn names_sites() {
        assert_eq!(site_name("Youtube", None), "YouTube");
        assert_eq!(site_name("FacebookReel", None), "Facebook");
        assert_eq!(site_name("Generic", Some("example.com")), "example.com");
        assert_eq!(site_name("Dailymotion", None), "Dailymotion");
    }

    #[test]
    fn quality_names_round_trip() {
        for quality in Quality::ALL {
            assert_eq!(Quality::parse(quality.as_str()), Some(quality));
            let json = serde_json::to_string(&quality).unwrap();
            assert_eq!(json, format!("\"{}\"", quality.as_str()));
        }
    }
}
