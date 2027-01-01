use rusqlite::{params, Connection};
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, Manager};

pub struct DbState {
    pub conn: Mutex<Connection>,
}

fn db_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app data dir: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("Failed to create app data dir: {e}"))?;
    Ok(dir.join("larpblox.db"))
}

pub fn init(app: &AppHandle) -> Result<DbState, String> {
    let path = db_path(app)?;
    let conn = Connection::open(path).map_err(|e| format!("Failed to open database: {e}"))?;
    conn.execute_batch(
        "
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS media_history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            artist TEXT NOT NULL,
            album TEXT,
            source TEXT,
            played_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        CREATE TABLE IF NOT EXISTS lyrics_cache (
            cache_key TEXT PRIMARY KEY,
            payload TEXT NOT NULL,
            provider TEXT NOT NULL,
            fetched_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        CREATE TABLE IF NOT EXISTS game_sessions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            place_id INTEGER,
            universe_id INTEGER,
            name TEXT,
            creator TEXT,
            icon_url TEXT,
            started_at INTEGER NOT NULL,
            ended_at INTEGER,
            duration_secs INTEGER NOT NULL DEFAULT 0
        );
        ",
    )
    .map_err(|e| format!("Failed to initialize database: {e}"))?;

    Ok(DbState {
        conn: Mutex::new(conn),
    })
}

pub fn get_setting(conn: &Connection, key: &str) -> Result<Option<String>, String> {
    let mut stmt = conn
        .prepare("SELECT value FROM settings WHERE key = ?1")
        .map_err(|e| format!("Failed to prepare query: {e}"))?;
    let mut rows = stmt
        .query(params![key])
        .map_err(|e| format!("Failed to query setting: {e}"))?;
    if let Some(row) = rows.next().map_err(|e| format!("Failed to read row: {e}"))? {
        let value: String = row.get(0).map_err(|e| format!("Failed to read value: {e}"))?;
        Ok(Some(value))
    } else {
        Ok(None)
    }
}

pub fn set_setting(conn: &Connection, key: &str, value: &str) -> Result<(), String> {
    conn.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )
    .map_err(|e| format!("Failed to save setting: {e}"))?;
    Ok(())
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaHistoryEntry {
    pub id: i64,
    pub title: String,
    pub artist: String,
    pub album: Option<String>,
    pub source: Option<String>,
    pub played_at: String,
}

pub fn record_media_history(
    conn: &Connection,
    title: &str,
    artist: &str,
    album: Option<&str>,
    source: &str,
) -> Result<(), String> {
    conn.execute(
        "INSERT INTO media_history (title, artist, album, source) VALUES (?1, ?2, ?3, ?4)",
        params![title, artist, album, source],
    )
    .map_err(|e| format!("Failed to record media history: {e}"))?;
    // Keep history bounded to the 200 most recent entries.
    conn.execute(
        "DELETE FROM media_history WHERE id NOT IN (
            SELECT id FROM media_history ORDER BY id DESC LIMIT 200
        )",
        [],
    )
    .map_err(|e| format!("Failed to prune media history: {e}"))?;
    Ok(())
}

pub fn get_media_history(conn: &Connection, limit: u32) -> Result<Vec<MediaHistoryEntry>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, title, artist, album, source, played_at
             FROM media_history ORDER BY id DESC LIMIT ?1",
        )
        .map_err(|e| format!("Failed to prepare history query: {e}"))?;
    let rows = stmt
        .query_map(params![limit], |row| {
            Ok(MediaHistoryEntry {
                id: row.get(0)?,
                title: row.get(1)?,
                artist: row.get(2)?,
                album: row.get(3)?,
                source: row.get(4)?,
                played_at: row.get(5)?,
            })
        })
        .map_err(|e| format!("Failed to query media history: {e}"))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed to read media history: {e}"))
}

pub fn clear_media_history(conn: &Connection) -> Result<(), String> {
    conn.execute("DELETE FROM media_history", [])
        .map_err(|e| format!("Failed to clear media history: {e}"))?;
    Ok(())
}

pub fn get_lyrics_cache(conn: &Connection, key: &str) -> Result<Option<(String, String)>, String> {
    let mut stmt = conn
        .prepare("SELECT payload, fetched_at FROM lyrics_cache WHERE cache_key = ?1")
        .map_err(|e| format!("Failed to prepare lyrics cache query: {e}"))?;
    let mut rows = stmt
        .query(params![key])
        .map_err(|e| format!("Failed to query lyrics cache: {e}"))?;
    if let Some(row) = rows.next().map_err(|e| format!("Failed to read lyrics cache: {e}"))? {
        let payload: String = row.get(0).map_err(|e| format!("Failed to read payload: {e}"))?;
        let fetched_at: String = row.get(1).map_err(|e| format!("Failed to read timestamp: {e}"))?;
        Ok(Some((payload, fetched_at)))
    } else {
        Ok(None)
    }
}

pub fn set_lyrics_cache(
    conn: &Connection,
    key: &str,
    payload: &str,
    provider: &str,
) -> Result<(), String> {
    conn.execute(
        "INSERT INTO lyrics_cache (cache_key, payload, provider) VALUES (?1, ?2, ?3)
         ON CONFLICT(cache_key) DO UPDATE SET
            payload = excluded.payload,
            provider = excluded.provider,
            fetched_at = datetime('now')",
        params![key, payload, provider],
    )
    .map_err(|e| format!("Failed to save lyrics cache: {e}"))?;
    Ok(())
}

#[derive(serde::Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct GameSessionEntry {
    pub id: i64,
    pub place_id: Option<i64>,
    pub universe_id: Option<i64>,
    pub name: Option<String>,
    pub creator: Option<String>,
    pub icon_url: Option<String>,
    pub started_at: i64,
    pub ended_at: Option<i64>,
    pub duration_secs: i64,
    pub ongoing: bool,
}

#[derive(serde::Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct TopGame {
    pub name: String,
    pub place_id: Option<i64>,
    pub seconds: i64,
    pub sessions: i64,
}

#[derive(serde::Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct GameStats {
    pub total_seconds: i64,
    pub session_count: i64,
    pub distinct_games: i64,
    pub top_games: Vec<TopGame>,
}

pub fn finalize_stale_sessions(conn: &Connection) -> Result<(), String> {
    conn.execute(
        "UPDATE game_sessions SET ended_at = started_at, duration_secs = 0 WHERE ended_at IS NULL",
        [],
    )
    .map_err(|e| format!("Failed to finalize stale sessions: {e}"))?;
    Ok(())
}

pub fn start_game_session(
    conn: &Connection,
    place_id: Option<i64>,
    universe_id: Option<i64>,
    name: Option<&str>,
    creator: Option<&str>,
    icon_url: Option<&str>,
    started_at: i64,
) -> Result<i64, String> {
    conn.execute(
        "INSERT INTO game_sessions (place_id, universe_id, name, creator, icon_url, started_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![place_id, universe_id, name, creator, icon_url, started_at],
    )
    .map_err(|e| format!("Failed to record game session: {e}"))?;
    Ok(conn.last_insert_rowid())
}

pub fn update_game_session_meta(
    conn: &Connection,
    id: i64,
    universe_id: Option<i64>,
    name: Option<&str>,
    creator: Option<&str>,
    icon_url: Option<&str>,
) -> Result<(), String> {
    conn.execute(
        "UPDATE game_sessions SET universe_id = COALESCE(?2, universe_id),
            name = COALESCE(?3, name), creator = COALESCE(?4, creator),
            icon_url = COALESCE(?5, icon_url)
         WHERE id = ?1",
        params![id, universe_id, name, creator, icon_url],
    )
    .map_err(|e| format!("Failed to update game session: {e}"))?;
    Ok(())
}

pub fn finish_game_session(conn: &Connection, id: i64, ended_at: i64, duration: i64) -> Result<(), String> {
    conn.execute(
        "UPDATE game_sessions SET ended_at = ?2, duration_secs = ?3 WHERE id = ?1",
        params![id, ended_at, duration.max(0)],
    )
    .map_err(|e| format!("Failed to finish game session: {e}"))?;
    Ok(())
}

pub fn get_game_history(conn: &Connection, limit: u32, now: i64) -> Result<Vec<GameSessionEntry>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, place_id, universe_id, name, creator, icon_url, started_at, ended_at, duration_secs
             FROM game_sessions ORDER BY id DESC LIMIT ?1",
        )
        .map_err(|e| format!("Failed to prepare history query: {e}"))?;
    let rows = stmt
        .query_map(params![limit], |row| {
            let ended_at: Option<i64> = row.get(7)?;
            let stored_duration: i64 = row.get(8)?;
            let started_at: i64 = row.get(6)?;
            let ongoing = ended_at.is_none();
            let duration_secs = if ongoing {
                (now - started_at).max(0)
            } else {
                stored_duration
            };
            Ok(GameSessionEntry {
                id: row.get(0)?,
                place_id: row.get(1)?,
                universe_id: row.get(2)?,
                name: row.get(3)?,
                creator: row.get(4)?,
                icon_url: row.get(5)?,
                started_at,
                ended_at,
                duration_secs,
                ongoing,
            })
        })
        .map_err(|e| format!("Failed to query game history: {e}"))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed to read game history: {e}"))
}

pub fn clear_game_history(conn: &Connection) -> Result<(), String> {
    conn.execute("DELETE FROM game_sessions", [])
        .map_err(|e| format!("Failed to clear game history: {e}"))?;
    Ok(())
}

pub fn get_game_stats(conn: &Connection, now: i64) -> Result<GameStats, String> {
    let (total_seconds, session_count, distinct_games): (i64, i64, i64) = conn
        .query_row(
            "SELECT COALESCE(SUM(CASE WHEN ended_at IS NULL THEN (?1 - started_at) ELSE duration_secs END), 0),
                    COUNT(*), COUNT(DISTINCT COALESCE(CAST(universe_id AS TEXT), CAST(place_id AS TEXT), name))
             FROM game_sessions",
            params![now],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .map_err(|e| format!("Failed to compute game stats: {e}"))?;
    let mut stmt = conn
        .prepare(
            "SELECT COALESCE(name, 'Unknown experience'), place_id,
                    SUM(CASE WHEN ended_at IS NULL THEN (?1 - started_at) ELSE duration_secs END), COUNT(*)
             FROM game_sessions GROUP BY COALESCE(CAST(universe_id AS TEXT), CAST(place_id AS TEXT), name)
             ORDER BY 3 DESC LIMIT 5",
        )
        .map_err(|e| format!("Failed to prepare top games query: {e}"))?;
    let rows = stmt
        .query_map(params![now], |row| {
            Ok(TopGame {
                name: row.get(0)?,
                place_id: row.get(1)?,
                seconds: row.get::<_, i64>(2)?,
                sessions: row.get(3)?,
            })
        })
        .map_err(|e| format!("Failed to query top games: {e}"))?;
    let top_games = rows.collect::<Result<Vec<_>, _>>().unwrap_or_default();
    Ok(GameStats {
        total_seconds,
        session_count,
        distinct_games,
        top_games,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn settings_round_trip() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);",
        )
        .unwrap();
        assert_eq!(get_setting(&conn, "app_settings").unwrap(), None);
        set_setting(&conn, "app_settings", r#"{"theme":"amoled"}"#).unwrap();
        assert_eq!(
            get_setting(&conn, "app_settings").unwrap(),
            Some(r#"{"theme":"amoled"}"#.to_string())
        );
        set_setting(&conn, "app_settings", r#"{"theme":"blue"}"#).unwrap();
        assert_eq!(
            get_setting(&conn, "app_settings").unwrap(),
            Some(r#"{"theme":"blue"}"#.to_string())
        );
    }

    #[test]
    fn history_and_lyrics_cache_round_trip() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "
            CREATE TABLE media_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL, artist TEXT NOT NULL, album TEXT,
                source TEXT, played_at TEXT NOT NULL DEFAULT (datetime('now'))
            );
            CREATE TABLE lyrics_cache (
                cache_key TEXT PRIMARY KEY, payload TEXT NOT NULL,
                provider TEXT NOT NULL, fetched_at TEXT NOT NULL DEFAULT (datetime('now'))
            );
            ",
        )
        .unwrap();

        record_media_history(&conn, "Alpha", "Beta", Some("Gamma"), "Spotify").unwrap();
        let history = get_media_history(&conn, 10).unwrap();
        assert_eq!(history.len(), 1);
        assert_eq!(history[0].title, "Alpha");
        clear_media_history(&conn).unwrap();
        assert!(get_media_history(&conn, 10).unwrap().is_empty());

        assert!(get_lyrics_cache(&conn, "beta|alpha").unwrap().is_none());
        set_lyrics_cache(&conn, "beta|alpha", r#"{"found":true}"#, "LRCLIB").unwrap();
        let (payload, _) = get_lyrics_cache(&conn, "beta|alpha").unwrap().unwrap();
        assert_eq!(payload, r#"{"found":true}"#);
    }

    /// Live diagnostic for the local SQLite database created by the running app.
    #[test]
    #[ignore]
    fn live_inspect_app_database() {
        let Some(dir) = dirs::data_dir().map(|d| d.join("com.larpblox.client")) else {
            return;
        };
        let path = dir.join("larpblox.db");
        if !path.exists() {
            println!("No database at {}", path.display());
            return;
        }
        let conn = Connection::open(&path).unwrap();
        println!("DB: {}", path.display());
        for row in get_media_history(&conn, 10).unwrap() {
            println!("  history: {} | {} | {} | {}", row.played_at, row.title, row.artist, row.source.unwrap_or_default());
        }
        if let Ok(Some(hud)) = get_setting(&conn, "hud_bounds") {
            println!("  hud_bounds: {hud}");
        }
        if let Ok(Some(settings)) = get_setting(&conn, "app_settings") {
            let value: serde_json::Value = serde_json::from_str(&settings).unwrap_or_default();
            println!("  overlay: {}", value.get("overlay").unwrap_or(&serde_json::Value::Null));
            println!("  shortcut: {}", value.get("shortcuts").unwrap_or(&serde_json::Value::Null));
        }
    }
}
