/** Manga watch persistence (SQLite): what each conversation (sname) follows,
 * and which episodes it has already been told about. */
import { db } from '../lib/db.js';

db.exec(`
  CREATE TABLE IF NOT EXISTS manga_watch (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sname TEXT NOT NULL,
    kind TEXT NOT NULL,          -- 'keyword' (Jump+/Webry series-name match) | 'magapoke' (title id)
    key TEXT NOT NULL,           -- keyword as typed, or Magapoke title id
    label TEXT NOT NULL,         -- display name
    created_at TEXT NOT NULL,
    UNIQUE (sname, kind, key)
  );
  CREATE TABLE IF NOT EXISTS manga_seen (
    sname TEXT NOT NULL,
    episode_id TEXT NOT NULL,
    PRIMARY KEY (sname, episode_id)
  );
`);

const stmts = {
  add: db.prepare(`
    INSERT INTO manga_watch (sname, kind, key, label, created_at) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(sname, kind, key) DO NOTHING
  `),
  list: db.prepare('SELECT id, kind, key, label FROM manga_watch WHERE sname = ? ORDER BY id'),
  listAll: db.prepare('SELECT id, sname, kind, key, label FROM manga_watch ORDER BY id'),
  remove: db.prepare('DELETE FROM manga_watch WHERE sname = ? AND id = ?'),
  seen: db.prepare('SELECT 1 FROM manga_seen WHERE sname = ? AND episode_id = ?'),
  markSeen: db.prepare('INSERT OR IGNORE INTO manga_seen (sname, episode_id) VALUES (?, ?)'),
};

/** @returns {boolean} false if already registered */
export function addWatch(sname, kind, key, label) {
  return Number(stmts.add.run(sname, kind, key, label, new Date().toISOString()).changes) > 0;
}
export const listWatches = (sname) => stmts.list.all(sname);
export const listAllWatches = () => stmts.listAll.all();
export const removeWatch = (sname, id) => Number(stmts.remove.run(sname, id).changes) > 0;
export const isSeen = (sname, episodeId) => !!stmts.seen.get(sname, episodeId);
export const markSeen = (sname, episodeId) => void stmts.markSeen.run(sname, episodeId);
