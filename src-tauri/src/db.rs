//! SQLite storage for settings, the queue and download history.

use std::{
    fs,
    path::Path,
    sync::{Mutex, MutexGuard, PoisonError},
};

use rusqlite::{Connection, OptionalExtension, Row, params};
use serde::Serialize;

use crate::{analyzer::Quality, downloader::QueueItem};

const SCHEMA: &str = "
    CREATE TABLE IF NOT EXISTS settings (
        id    INTEGER PRIMARY KEY CHECK (id = 1),
        json  TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS queue (
        id    INTEGER PRIMARY KEY,
        json  TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS history (
        id             INTEGER PRIMARY KEY,
        url            TEXT NOT NULL,
        playlist_item  INTEGER,
        title          TEXT NOT NULL,
        site           TEXT NOT NULL,
        thumbnail_url  TEXT,
        quality        TEXT NOT NULL,
        size_bytes     INTEGER NOT NULL,
        file_path      TEXT NOT NULL,
        downloaded_at  INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS history_by_date ON history (downloaded_at DESC);
";

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryEntry {
    pub id: i64,
    pub url: String,
    pub playlist_item: Option<u32>,
    pub title: String,
    pub site: String,
    pub thumbnail_url: Option<String>,
    pub quality: Quality,
    pub size_bytes: u64,
    pub file_path: String,
    /// Milliseconds since the Unix epoch.
    pub downloaded_at: i64,
}

pub struct Db(Mutex<Connection>);

impl Db {
    /// Opens the database. A damaged file is set aside, not deleted, so the
    /// app can still start.
    pub fn open(path: &Path) -> rusqlite::Result<Self> {
        let connection = Self::connect(path).or_else(|_| {
            // If the file can't be moved either, the second attempt reports why.
            let _ = fs::rename(path, path.with_extension("damaged.db"));
            Self::connect(path)
        })?;
        Ok(Self(Mutex::new(connection)))
    }

    fn connect(path: &Path) -> rusqlite::Result<Connection> {
        let connection = Connection::open(path)?;
        connection.execute_batch(SCHEMA)?;
        Ok(connection)
    }

    fn lock(&self) -> MutexGuard<'_, Connection> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub fn settings(&self) -> rusqlite::Result<Option<String>> {
        self.lock()
            .query_row("SELECT json FROM settings WHERE id = 1", [], |row| {
                row.get(0)
            })
            .optional()
    }

    pub fn save_settings(&self, json: &str) -> rusqlite::Result<()> {
        self.lock().execute(
            "INSERT INTO settings (id, json) VALUES (1, ?1)
             ON CONFLICT (id) DO UPDATE SET json = excluded.json",
            [json],
        )?;
        Ok(())
    }

    /// Items this version can't read are skipped.
    pub fn queue(&self) -> rusqlite::Result<Vec<QueueItem>> {
        let connection = self.lock();
        let mut statement = connection.prepare("SELECT json FROM queue ORDER BY id")?;
        let rows = statement.query_map([], |row| row.get::<_, String>(0))?;
        let mut items = Vec::new();
        for json in rows {
            items.extend(serde_json::from_str::<QueueItem>(&json?));
        }
        Ok(items)
    }

    pub fn save_queue(&self, items: &[QueueItem]) -> rusqlite::Result<()> {
        let mut connection = self.lock();
        let transaction = connection.transaction()?;
        transaction.execute("DELETE FROM queue", [])?;
        {
            let mut insert = transaction.prepare("INSERT INTO queue (id, json) VALUES (?1, ?2)")?;
            for item in items {
                let json = serde_json::to_string(item)
                    .map_err(|error| rusqlite::Error::ToSqlConversionFailure(error.into()))?;
                insert.execute(params![item.id, json])?;
            }
        }
        transaction.commit()
    }

    pub fn history(&self) -> rusqlite::Result<Vec<HistoryEntry>> {
        let connection = self.lock();
        let mut statement = connection.prepare(
            "SELECT id, url, playlist_item, title, site, thumbnail_url, quality,
                    size_bytes, file_path, downloaded_at
             FROM history ORDER BY downloaded_at DESC",
        )?;
        statement.query_map([], read_entry)?.collect()
    }

    pub fn add_history(&self, entry: &HistoryEntry) -> rusqlite::Result<()> {
        self.lock().execute(
            "INSERT OR REPLACE INTO history
                (id, url, playlist_item, title, site, thumbnail_url, quality,
                 size_bytes, file_path, downloaded_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            params![
                entry.id,
                entry.url,
                entry.playlist_item,
                entry.title,
                entry.site,
                entry.thumbnail_url,
                entry.quality.as_str(),
                entry.size_bytes as i64,
                entry.file_path,
                entry.downloaded_at,
            ],
        )?;
        Ok(())
    }

    pub fn delete_history(&self, id: i64) -> rusqlite::Result<()> {
        self.lock()
            .execute("DELETE FROM history WHERE id = ?1", [id])?;
        Ok(())
    }
}

fn read_entry(row: &Row<'_>) -> rusqlite::Result<HistoryEntry> {
    let quality: String = row.get(6)?;
    let size: i64 = row.get(7)?;
    Ok(HistoryEntry {
        id: row.get(0)?,
        url: row.get(1)?,
        playlist_item: row.get(2)?,
        title: row.get(3)?,
        site: row.get(4)?,
        thumbnail_url: row.get(5)?,
        quality: Quality::parse(&quality).unwrap_or(Quality::Best),
        size_bytes: size.unsigned_abs(),
        file_path: row.get(8)?,
        downloaded_at: row.get(9)?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(id: i64) -> HistoryEntry {
        HistoryEntry {
            id,
            url: "https://example.com/v".into(),
            playlist_item: Some(2),
            title: "একাকী মন".into(),
            site: "YouTube".into(),
            thumbnail_url: None,
            quality: Quality::P720,
            size_bytes: 5_000_000_000,
            file_path: r"D:\Videos\v.mp4".into(),
            downloaded_at: id,
        }
    }

    #[test]
    fn history_survives_a_reopen_newest_first() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("app.db");
        {
            let db = Db::open(&path).unwrap();
            for id in 1..=3 {
                db.add_history(&entry(id)).unwrap();
            }
            db.delete_history(2).unwrap();
            db.save_settings("{}").unwrap();
            db.save_settings("{\"a\":1}").unwrap();
        }
        let db = Db::open(&path).unwrap();
        assert_eq!(db.history().unwrap(), [entry(3), entry(1)]);
        assert_eq!(db.settings().unwrap().as_deref(), Some("{\"a\":1}"));
    }

    #[test]
    fn damaged_database_is_set_aside() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("app.db");
        fs::write(&path, "this is not a database, just some text").unwrap();
        let db = Db::open(&path).unwrap();
        assert!(db.history().unwrap().is_empty());
        assert!(dir.path().join("app.damaged.db").exists());
    }
}
