//! Turns yt-dlp and file errors into messages that say what to do next.

use std::io;

#[derive(Clone, Debug, PartialEq)]
pub struct Failure {
    pub message: String,
    /// Whether trying again by itself has a fair chance of working.
    pub retryable: bool,
}

impl Failure {
    pub fn new(message: impl Into<String>) -> Self {
        Self {
            message: message.into(),
            retryable: false,
        }
    }
}

impl From<Failure> for String {
    fn from(failure: Failure) -> Self {
        failure.message
    }
}

struct Cause {
    needles: &'static [&'static str],
    message: &'static str,
    retryable: bool,
}

/// Checked in order: the cookie and login texts also contain later keywords.
const CAUSES: &[Cause] = &[
    Cause {
        needles: &["cookie database", "cookies database", "dpapi"],
        message: "Can't read cookies from that browser. Close it and try again, or choose Firefox in Settings.",
        retryable: false,
    },
    Cause {
        needles: &["no space left", "errno 28"],
        message: "Your disk is full. Free up some space, then try again.",
        retryable: false,
    },
    Cause {
        needles: &["permission denied", "access is denied", "errno 13"],
        message: "Can't write to the download folder. Choose another folder in Settings.",
        retryable: false,
    },
    Cause {
        needles: &[
            "ffmpeg is not installed",
            "ffmpeg not found",
            "ffprobe not found",
            "ffprobe and ffmpeg not found",
        ],
        message: "ffmpeg is missing. Reinstall the app.",
        retryable: false,
    },
    Cause {
        needles: &[
            "sign in",
            "log in",
            "logged-in",
            "login required",
            "registered users",
            "private video",
            "--cookies",
        ],
        message: "This video needs you to be signed in. In Settings, choose the browser where you're signed in to this site.",
        retryable: false,
    },
    Cause {
        needles: &["unsupported url"],
        message: "No video found at this link. Open the video's own page and copy that link.",
        retryable: false,
    },
    Cause {
        needles: &[
            "in your country",
            "geo restrict",
            "geo-restrict",
            "from your location",
        ],
        message: "This video isn't available in your country.",
        retryable: false,
    },
    Cause {
        needles: &[
            "unavailable",
            "has been removed",
            "http error 404",
            "http error 410",
        ],
        message: "This video is unavailable. It may have been removed or made private.",
        retryable: false,
    },
    Cause {
        needles: &["http error 429", "too many requests"],
        message: "This site is limiting requests right now. Wait a few minutes and try again.",
        retryable: false,
    },
    Cause {
        needles: &["http error 403"],
        message: "The site refused the download. Try again, or update yt-dlp in Settings.",
        retryable: true,
    },
    Cause {
        needles: &[
            "getaddrinfo",
            "failed to resolve",
            "timed out",
            "connection",
            "network is unreachable",
            "incompleteread",
            "http error 5",
        ],
        message: "Can't reach this site. Check the link and your internet connection.",
        retryable: true,
    },
];

pub fn from_yt_dlp(stderr: &str) -> Failure {
    let error = stderr
        .lines()
        .rev()
        .find_map(|line| line.trim().strip_prefix("ERROR: "))
        .unwrap_or_default();
    let lowercase = error.to_lowercase();
    let cause = CAUSES.iter().find(|cause| {
        cause
            .needles
            .iter()
            .any(|needle| lowercase.contains(needle))
    });
    match cause {
        Some(cause) => Failure {
            message: cause.message.into(),
            retryable: cause.retryable,
        },
        None if error.is_empty() => Failure::new("Something went wrong with this link. Try again."),
        None => {
            let short: String = error.chars().take(200).collect();
            Failure::new(format!("yt-dlp couldn't finish: {short}"))
        }
    }
}

pub fn from_start(error: &io::Error) -> Failure {
    match error.kind() {
        io::ErrorKind::TimedOut => Failure {
            message: "The site took too long to answer. Try again.".into(),
            retryable: true,
        },
        _ => Failure::new("yt-dlp is missing or won't start. Reinstall the app."),
    }
}

pub fn from_folder(error: &io::Error, folder: &str) -> Failure {
    match error.kind() {
        io::ErrorKind::StorageFull => {
            Failure::new("Your disk is full. Free up some space, then try again.")
        }
        _ => Failure::new(format!(
            "Can't write to {folder}. Choose another folder in Settings."
        )),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn explains_real_yt_dlp_errors() {
        let cases = [
            (
                "ERROR: Unsupported URL: https://example.com/",
                "No video found",
                false,
            ),
            (
                "ERROR: [youtube] aaaaaaaaaaa: This video is unavailable",
                "This video is unavailable",
                false,
            ),
            (
                "ERROR: [vimeo] 1: The web client only works when logged-in. Use --cookies",
                "This video needs you to be signed in",
                false,
            ),
            (
                "ERROR: [generic] v: Unable to download webpage: Failed to resolve 'x'",
                "Can't reach this site",
                true,
            ),
            (
                "ERROR: unable to write data: [Errno 28] No space left on device",
                "Your disk is full",
                false,
            ),
            (
                "ERROR: unable to download video data: HTTP Error 403: Forbidden",
                "The site refused",
                true,
            ),
            (
                "ERROR: Could not copy Chrome cookie database.",
                "Can't read cookies",
                false,
            ),
            (
                "ERROR: something new",
                "yt-dlp couldn't finish: something new",
                false,
            ),
            ("", "Something went wrong", false),
        ];
        for (stderr, expected, retryable) in cases {
            let failure = from_yt_dlp(stderr);
            assert!(
                failure.message.starts_with(expected),
                "{stderr} gave {failure:?}"
            );
            assert_eq!(failure.retryable, retryable, "{stderr}");
        }
    }
}
