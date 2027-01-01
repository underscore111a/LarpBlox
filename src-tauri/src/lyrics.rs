use serde::{Deserialize, Serialize};
use std::time::Duration;
use tauri::Manager;

use crate::db::{self, DbState};

const USER_AGENT: &str = "Larpblox/0.2.0 (https://github.com/larpblox)";
const LRCLIB_BASE: &str = "https://lrclib.net";
const CACHE_TTL_FOUND: Duration = Duration::from_secs(7 * 24 * 3600);
const CACHE_TTL_MISSING: Duration = Duration::from_secs(3600);

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricWord {
    pub text: String,
    pub start_ms: i64,
    pub end_ms: Option<i64>,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricLine {
    pub text: String,
    pub start_ms: Option<i64>,
    pub end_ms: Option<i64>,
    pub words: Option<Vec<LyricWord>>,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricsResult {
    pub found: bool,
    pub provider: String,
    pub sync_type: String, // "word" | "line" | "plain" | "none"
    pub title: Option<String>,
    pub artist: Option<String>,
    pub album: Option<String>,
    pub lines: Vec<LyricLine>,
    pub instrumental: bool,
    pub cached: bool,
    pub message: Option<String>,
}

impl Default for LyricsResult {
    fn default() -> Self {
        Self {
            found: false,
            provider: "LRCLIB".into(),
            sync_type: "none".into(),
            title: None,
            artist: None,
            album: None,
            lines: Vec::new(),
            instrumental: false,
            cached: false,
            message: None,
        }
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ProviderRecord {
    #[serde(default)]
    track_name: Option<String>,
    #[serde(default)]
    name: Option<String>,
    #[serde(default)]
    artist_name: Option<String>,
    #[serde(default)]
    album_name: Option<String>,
    #[serde(default)]
    duration: Option<f64>,
    #[serde(default)]
    instrumental: bool,
    #[serde(default)]
    has_word_sync: bool,
    #[serde(default)]
    plain_lyrics: Option<String>,
    #[serde(default)]
    synced_lyrics: Option<String>,
    #[serde(default)]
    lyricsfile: Option<String>,
}

pub trait LyricsProvider: Send + Sync {
    fn name(&self) -> &'static str;
    fn search(
        &self,
        title: &str,
        artist: Option<&str>,
        album: Option<&str>,
        duration_ms: Option<i64>,
    ) -> Result<Option<ProviderRecord>, String>;
}

pub struct LrclibProvider;

fn http_get_json(url: &str, query: &[(&str, String)]) -> Result<Option<serde_json::Value>, String> {
    let mut req = ureq::get(url).set("User-Agent", USER_AGENT);
    for (key, value) in query {
        req = req.query(key, value);
    }
    match req.call() {
        Ok(resp) => resp
            .into_json::<serde_json::Value>()
            .map(Some)
            .map_err(|e| format!("Invalid LRCLIB response: {e}")),
        Err(ureq::Error::Status(code, resp)) => {
            if code == 404 {
                return Ok(None);
            }
            if code == 429 || code == 503 {
                let retry = resp.header("Retry-After").unwrap_or("1").to_string();
                return Err(format!(
                    "LRCLIB rate limited (retry after {retry}s); cached lyrics will be used if available"
                ));
            }
            Err(format!("LRCLIB returned HTTP {code}"))
        }
        Err(e) => Err(format!("Could not reach LRCLIB: {e}")),
    }
}

fn normalized(text: &str) -> String {
    text.chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .flat_map(|c| c.to_lowercase())
        .collect()
}

fn score_candidate(
    record: &ProviderRecord,
    title: &str,
    artist: Option<&str>,
    duration_ms: Option<i64>,
) -> i32 {
    let rec_title = record.track_name.as_deref().or(record.name.as_deref()).unwrap_or("");
    let rec_artist = record.artist_name.as_deref().unwrap_or("");
    let t = normalized(title);
    let rt = normalized(rec_title);
    let mut score = 0;
    if rt == t {
        score += 100;
    } else if rt.contains(&t) || t.contains(&rt) {
        score += 40;
    } else {
        return -1000;
    }
    if let Some(artist) = artist {
        let a = normalized(artist);
        let ra = normalized(rec_artist);
        if ra == a {
            score += 100;
        } else if ra.contains(&a) || a.contains(&ra) {
            score += 40;
        } else {
            score -= 60;
        }
    }
    if let (Some(rec_dur), Some(dur)) = (record.duration, duration_ms) {
        let delta = (rec_dur * 1000.0 - dur as f64).abs();
        if delta <= 2000.0 {
            score += 50;
        } else if delta <= 10000.0 {
            score += 20;
        } else {
            score -= 30;
        }
    }
    if record.synced_lyrics.is_some() || record.lyricsfile.is_some() {
        score += 10;
    }
    score
}

impl LyricsProvider for LrclibProvider {
    fn name(&self) -> &'static str {
        "LRCLIB"
    }

    fn search(
        &self,
        title: &str,
        artist: Option<&str>,
        album: Option<&str>,
        duration_ms: Option<i64>,
    ) -> Result<Option<ProviderRecord>, String> {
        let mut query: Vec<(&str, String)> = vec![
            ("track_name", title.to_string()),
            ("artist_name", artist.unwrap_or("").to_string()),
        ];
        if let Some(album) = album.filter(|a| !a.trim().is_empty()) {
            query.push(("album_name", album.to_string()));
        }
        if let Some(dur) = duration_ms {
            let secs = dur / 1000;
            if (1..=3600).contains(&secs) {
                query.push(("duration", secs.to_string()));
            }
        }
        if artist.is_some_and(|a| !a.trim().is_empty()) {
            if let Some(value) = http_get_json(&format!("{LRCLIB_BASE}/api/get"), &query)? {
                let record: ProviderRecord = serde_json::from_value(value)
                    .map_err(|e| format!("Failed to parse LRCLIB record: {e}"))?;
                return Ok(Some(record));
            }
        }

        // Exact signature not found: perform a conservative search with title + artist.
        let mut search_query = vec![("track_name", title.to_string())];
        if let Some(artist) = artist.filter(|a| !a.trim().is_empty()) {
            search_query.push(("artist_name", artist.to_string()));
        }
        let Some(value) = http_get_json(&format!("{LRCLIB_BASE}/api/search"), &search_query)?
        else {
            return Ok(None);
        };
        let array = value
            .as_array()
            .ok_or_else(|| "Unexpected LRCLIB search response".to_string())?;
        let candidates: Vec<ProviderRecord> = array
            .iter()
            .filter_map(|v| serde_json::from_value::<ProviderRecord>(v.clone()).ok())
            .collect();
        let best = candidates
            .into_iter()
            .map(|rec| {
                let score = score_candidate(&rec, title, artist, duration_ms);
                (score, rec)
            })
            .filter(|(score, _)| *score >= 40)
            .max_by_key(|(score, _)| *score);
        Ok(best.map(|(_, rec)| rec))
    }
}

/// Parse standard LRC `[mm:ss.xx] text` lines (including multiple timestamps per line).
pub fn parse_lrc(input: &str) -> Vec<LyricLine> {
    let mut lines = Vec::new();
    for raw in input.lines() {
        let line = raw.trim();
        if line.is_empty() {
            continue;
        }
        let mut rest = line;
        let mut timestamps: Vec<i64> = Vec::new();
        while rest.starts_with('[') {
            if let Some(end) = rest.find(']') {
                let tag = &rest[1..end];
                if let Some(ms) = parse_lrc_timestamp(tag) {
                    timestamps.push(ms);
                }
                rest = rest[end + 1..].trim_start();
            } else {
                break;
            }
        }
        if timestamps.is_empty() {
            continue;
        }
        for start_ms in timestamps {
            lines.push(LyricLine {
                text: rest.trim().to_string(),
                start_ms: Some(start_ms),
                end_ms: None,
                words: None,
            });
        }
    }
    lines.sort_by_key(|l| l.start_ms.unwrap_or(0));
    fill_line_ends(&mut lines);
    lines
}

fn parse_lrc_timestamp(tag: &str) -> Option<i64> {
    let parts: Vec<&str> = tag.split([':', '.', ',']).collect();
    if parts.len() < 2 || parts.len() > 3 {
        return None;
    }
    let minutes: i64 = parts[0].parse().ok()?;
    let seconds: i64 = parts[1].parse().ok()?;
    let fraction: i64 = if parts.len() == 3 {
        let frac = parts[2];
        let divisor = 10_i64.pow(frac.len() as u32);
        frac.parse::<i64>().ok()? * 1000 / divisor
    } else {
        0
    };
    Some(minutes * 60_000 + seconds * 1000 + fraction)
}

fn yaml_scalar(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.len() >= 2
        && ((trimmed.starts_with('\'') && trimmed.ends_with('\''))
            || (trimmed.starts_with('"') && trimmed.ends_with('"')))
    {
        return trimmed[1..trimmed.len() - 1].replace("\\'", "'").replace("\\\"", "\"");
    }
    trimmed.to_string()
}

/// Parse the subset of LRCLIB's Lyricsfile YAML used for timed lines and words.
/// Word-level entries appear as `words:` with `- text:` / `start_ms:` children.
pub fn parse_lyricsfile(input: &str) -> Vec<LyricLine> {
    let mut lines: Vec<LyricLine> = Vec::new();
    let mut current: Option<LyricLine> = None;
    let mut in_words = false;
    let mut current_word: Option<LyricWord> = None;

    fn flush_word(
        current_word: &mut Option<LyricWord>,
        current: &mut Option<LyricLine>,
    ) {
        if let Some(mut word) = current_word.take() {
            if let Some(line) = current.as_mut() {
                word.end_ms = word.end_ms.or(None);
                line.words.get_or_insert_with(Vec::new).push(word);
            }
        }
    }

    fn flush_line(
        current: &mut Option<LyricLine>,
        lines: &mut Vec<LyricLine>,
        current_word: &mut Option<LyricWord>,
    ) {
        flush_word(current_word, current);
        if let Some(line) = current.take() {
            lines.push(line);
        }
    }

    for raw in input.lines() {
        let line = raw.trim_end();
        let trimmed = line.trim_start();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }
        if trimmed.starts_with("version:") || trimmed.starts_with("metadata:") || trimmed.starts_with("lines:") {
            continue;
        }
        if trimmed.starts_with("plain:") {
            break;
        }
        let indent = line.len() - trimmed.len();

        if indent == 0 && trimmed.starts_with("- text:") {
            flush_line(&mut current, &mut lines, &mut current_word);
            in_words = false;
            current = Some(LyricLine {
                text: yaml_scalar(trimmed.trim_start_matches("- text:")),
                start_ms: None,
                end_ms: None,
                words: None,
            });
        } else if indent == 2 && trimmed.starts_with("- text:") && in_words {
            flush_word(&mut current_word, &mut current);
            current_word = Some(LyricWord {
                text: yaml_scalar(trimmed.trim_start_matches("- text:")),
                start_ms: 0,
                end_ms: None,
            });
        } else if indent == 2 && trimmed.starts_with("start_ms:") {
            if let (Some(cur), Ok(ms)) = (
                current.as_mut(),
                trimmed.trim_start_matches("start_ms:").trim().parse::<i64>(),
            ) {
                cur.start_ms = Some(ms);
            }
        } else if indent == 2 && trimmed.starts_with("end_ms:") {
            if let (Some(cur), Ok(ms)) = (
                current.as_mut(),
                trimmed.trim_start_matches("end_ms:").trim().parse::<i64>(),
            ) {
                cur.end_ms = Some(ms);
            }
        } else if indent == 2 && trimmed == "words:" {
            in_words = true;
        } else if indent == 4 && trimmed.starts_with("start_ms:") {
            if let (Some(word), Ok(ms)) = (
                current_word.as_mut(),
                trimmed.trim_start_matches("start_ms:").trim().parse::<i64>(),
            ) {
                word.start_ms = ms;
            }
        } else if indent == 4 && trimmed.starts_with("end_ms:") {
            if let (Some(word), Ok(ms)) = (
                current_word.as_mut(),
                trimmed.trim_start_matches("end_ms:").trim().parse::<i64>(),
            ) {
                word.end_ms = Some(ms);
            }
        }
    }
    flush_line(&mut current, &mut lines, &mut current_word);

    lines.sort_by_key(|l| l.start_ms.unwrap_or(0));
    // Derive word end times from the following word's start time.
    for line in &mut lines {
        if let Some(words) = line.words.as_mut() {
            for i in 0..words.len() {
                if words[i].end_ms.is_none() {
                    words[i].end_ms = words.get(i + 1).map(|w| Some(w.start_ms)).flatten();
                }
            }
        }
    }
    fill_line_ends(&mut lines);
    lines
}

fn fill_line_ends(lines: &mut [LyricLine]) {
    for i in 0..lines.len() {
        if lines[i].end_ms.is_none() {
            lines[i].end_ms = lines.get(i + 1).and_then(|next| next.start_ms);
        }
    }
}

fn result_from_record(record: ProviderRecord, provider: &str) -> LyricsResult {
    let title = record
        .track_name
        .or(record.name)
        .filter(|s| !s.trim().is_empty());
    let artist = record.artist_name.filter(|s| !s.trim().is_empty());
    let album = record.album_name.filter(|s| !s.trim().is_empty());

    let yaml_lines = record
        .lyricsfile
        .as_deref()
        .map(parse_lyricsfile)
        .unwrap_or_default();

    let has_words = yaml_lines.iter().any(|l| {
        l.words
            .as_ref()
            .is_some_and(|w| !w.is_empty())
    });
    let has_yaml_timing = yaml_lines.iter().any(|l| l.start_ms.is_some() && !l.text.is_empty());

    let (sync_type, lines) = if has_words && record.has_word_sync {
        ("word", yaml_lines)
    } else if has_yaml_timing {
        ("line", yaml_lines)
    } else if let Some(lrc) = record.synced_lyrics.as_deref().filter(|s| !s.trim().is_empty()) {
        ("line", parse_lrc(lrc))
    } else if let Some(plain) = record.plain_lyrics.as_deref().filter(|s| !s.trim().is_empty()) {
        (
            "plain",
            plain
                .lines()
                .filter(|l| !l.trim().is_empty())
                .map(|l| LyricLine {
                    text: l.trim().to_string(),
                    start_ms: None,
                    end_ms: None,
                    words: None,
                })
                .collect(),
        )
    } else {
        (
            "none",
            Vec::new(),
        )
    };

    let found = !lines.is_empty();
    LyricsResult {
        found,
        provider: provider.to_string(),
        sync_type: sync_type.to_string(),
        title,
        artist,
        album,
        lines,
        instrumental: record.instrumental,
        cached: false,
        message: if found {
            None
        } else if record.instrumental {
            Some("Instrumental track — no lyrics available".into())
        } else {
            Some("No lyrics available from permitted providers".into())
        },
    }
}

pub fn cache_key(artist: Option<&str>, title: &str) -> String {
    format!("{}|{}", normalized(artist.unwrap_or("")), normalized(title))
}

fn cache_age_secs(fetched_at: &str) -> i64 {
    // SQLite stores UTC 'YYYY-MM-DD HH:MM:SS'.
    use std::time::{SystemTime, UNIX_EPOCH};
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    let Ok(parsed) = chrono_utc_to_unix(fetched_at) else {
        return i64::MAX;
    };
    (now - parsed).max(0)
}

fn chrono_utc_to_unix(value: &str) -> Result<i64, ()> {
    let parts: Vec<&str> = value.split(|c| c == ' ' || c == '-' || c == ':').collect();
    if parts.len() < 6 {
        return Err(());
    }
    let year: i64 = parts[0].parse().map_err(|_| ())?;
    let month: i64 = parts[1].parse().map_err(|_| ())?;
    let day: i64 = parts[2].parse().map_err(|_| ())?;
    let hour: i64 = parts[3].parse().map_err(|_| ())?;
    let minute: i64 = parts[4].parse().map_err(|_| ())?;
    let second: i64 = parts[5].parse().map_err(|_| ())?;

    // Civil-from-days (Howard Hinnant's algorithm), UTC.
    let y = year - if month <= 2 { 1 } else { 0 };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = y - era * 400;
    let mp = month + if month > 2 { -3 } else { 9 };
    let doy = (153 * mp + 2) / 5 + day - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    let days = era * 146097 + doe - 719468;
    Ok(days * 86400 + hour * 3600 + minute * 60 + second)
}

pub fn fetch_lyrics(
    db_state: &DbState,
    provider: &dyn LyricsProvider,
    title: &str,
    artist: Option<&str>,
    album: Option<&str>,
    duration_ms: Option<i64>,
    cache_enabled: bool,
) -> LyricsResult {
    if title.trim().is_empty() {
        return LyricsResult {
            message: Some("No track metadata is available to search for lyrics".into()),
            ..Default::default()
        };
    }

    let key = cache_key(artist, title);
    let conn = match db_state.conn.lock() {
        Ok(c) => c,
        Err(_) => return LyricsResult {
            message: Some("Database unavailable".into()),
            ..Default::default()
        },
    };

    let cached: Option<(LyricsResult, i64)> = if cache_enabled {
        db::get_lyrics_cache(&conn, &key)
            .ok()
            .flatten()
            .and_then(|(payload, fetched_at)| {
                let age = cache_age_secs(&fetched_at);
                serde_json::from_str::<LyricsResult>(&payload)
                    .ok()
                    .map(|res| (res, age))
            })
    } else {
        None
    };

    if let Some((cached_result, age)) = &cached {
        let ttl = if cached_result.found {
            CACHE_TTL_FOUND.as_secs() as i64
        } else {
            CACHE_TTL_MISSING.as_secs() as i64
        };
        if *age <= ttl {
            let mut result = cached_result.clone();
            result.cached = true;
            return result;
        }
    }

    match provider.search(title, artist, album, duration_ms) {
        Ok(Some(record)) => {
            let result = result_from_record(record, provider.name());
            if result.found && cache_enabled {
                let payload = serde_json::to_string(&result).unwrap_or_default();
                let _ = db::set_lyrics_cache(&conn, &key, &payload, provider.name());
            }
            result
        }
        Ok(None) => {
            let result = LyricsResult {
                provider: provider.name().into(),
                message: Some("No lyrics found for this track".into()),
                ..Default::default()
            };
            if cache_enabled {
                let payload = serde_json::to_string(&result).unwrap_or_default();
                let _ = db::set_lyrics_cache(&conn, &key, &payload, provider.name());
            }
            result
        }
        Err(error) => {
            if let Some((mut stale, _)) = cached {
                stale.cached = true;
                stale.message = Some(format!("Offline — showing cached lyrics ({error})"));
                return stale;
            }
            LyricsResult {
                provider: provider.name().into(),
                message: Some(error),
                ..Default::default()
            }
        }
    }
}

#[tauri::command]
pub async fn get_lyrics(
    app: tauri::AppHandle,
    title: String,
    artist: Option<String>,
    album: Option<String>,
    duration_ms: Option<i64>,
) -> Result<LyricsResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let Some(db_state) = app.try_state::<DbState>() else {
            return Err("Database unavailable".to_string());
        };
        let cache_enabled = db::get_setting(&db_state.conn.lock().unwrap(), "app_settings")
            .ok()
            .flatten()
            .and_then(|raw| serde_json::from_str::<serde_json::Value>(&raw).ok())
            .and_then(|v| v.get("lyrics").and_then(|l| l.get("cacheEnabled")).and_then(|c| c.as_bool()))
            .unwrap_or(true);
        let provider = LrclibProvider;
        Ok(fetch_lyrics(
            &db_state,
            &provider,
            &title,
            artist.as_deref(),
            album.as_deref(),
            duration_ms,
            cache_enabled,
        ))
    })
    .await
    .map_err(|e| format!("Lyrics task failed: {e}"))?
}

#[tauri::command]
pub fn clear_lyrics_cache(state: tauri::State<'_, DbState>) -> Result<(), String> {
    let conn = state
        .conn
        .lock()
        .map_err(|e| format!("Database lock error: {e}"))?;
    conn.execute("DELETE FROM lyrics_cache", [])
        .map_err(|e| format!("Failed to clear lyrics cache: {e}"))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_lrc_line_timings() {
        let lines = parse_lrc("[00:01.50] First synthetic line\n[00:04.00] Second synthetic line\n[01:02.25] Third synthetic line");
        assert_eq!(lines.len(), 3);
        assert_eq!(lines[0].start_ms, Some(1500));
        assert_eq!(lines[0].end_ms, Some(4000));
        assert_eq!(lines[1].text, "Second synthetic line");
        assert_eq!(lines[2].start_ms, Some(62250));
    }

    #[test]
    fn parses_lyricsfile_word_timings() {
        let yaml = "version: '1.0'\nmetadata:\n  title: Synthetic\nlines:\n- text: Alpha beta\n  start_ms: 1000\n  end_ms: 2500\n  words:\n  - text: 'Alpha '\n    start_ms: 1000\n  - text: 'beta'\n    start_ms: 1800\n- text: Gamma\n  start_ms: 2500\n  end_ms: 4000\nplain: |\n  Alpha beta\n  Gamma\n";
        let lines = parse_lyricsfile(yaml);
        assert_eq!(lines.len(), 2);
        let words = lines[0].words.as_ref().unwrap();
        assert_eq!(words.len(), 2);
        assert_eq!(words[0].start_ms, 1000);
        assert_eq!(words[0].end_ms, Some(1800));
        assert_eq!(words[1].text, "beta");
        assert_eq!(lines[0].end_ms, Some(2500));
    }

    #[test]
    fn normalize_cache_key_is_stable() {
        assert_eq!(cache_key(Some("The Band!"), "A-Song"), "theband|asong");
    }

    #[test]
    fn unix_conversion_is_accurate() {
        assert_eq!(chrono_utc_to_unix("1970-01-01 00:00:00"), Ok(0));
        assert_eq!(chrono_utc_to_unix("2024-01-01 00:00:00"), Ok(1_704_067_200));
    }

    /// Live diagnostic against LRCLIB; run with `cargo test -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn live_lrclib_word_sync_and_cache() {
        use rusqlite::Connection;
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "CREATE TABLE lyrics_cache (cache_key TEXT PRIMARY KEY, payload TEXT NOT NULL, provider TEXT NOT NULL, fetched_at TEXT NOT NULL DEFAULT (datetime('now')));",
        )
        .unwrap();
        let state = DbState {
            conn: std::sync::Mutex::new(conn),
        };
        let result = fetch_lyrics(
            &state,
            &LrclibProvider,
            "Still Alive",
            Some("Maximillian"),
            Some("Still Alive"),
            Some(192000),
            true,
        );
        println!(
            "found={} sync={} provider={} lines={} cached={} message={:?}",
            result.found,
            result.sync_type,
            result.provider,
            result.lines.len(),
            result.cached,
            result.message
        );
        assert!(result.found);
        let cached = fetch_lyrics(
            &state,
            &LrclibProvider,
            "Still Alive",
            Some("Maximillian"),
            Some("Still Alive"),
            Some(192000),
            true,
        );
        assert!(cached.cached);
    }
}
