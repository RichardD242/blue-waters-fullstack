// Fjord Search: a local full-text index (SQLite FTS5, built into Electron's Node runtime).
// It lives in <userData>/fjord-index.sqlite and is only an index: the source of truth stays in
// store.cjs (history, visits, bookmarks) and the library files. Everything here can be rebuilt.
//
// scope = an environment's data ("bluewaters", "whitehighlands", "offroad") or "library" (saved
// resources, shared by every environment). Military mode and private tabs are never indexed.

const { app } = require("electron");
const path = require("node:path");

const SCHEMA_VERSION = 1;
const MAX_BODY = 200_000; // characters of text kept per entry
const MAX_RESULTS = 40;

let db = null;
let DatabaseSync = null;

function open() {
  if (db) return db;
  ({ DatabaseSync } = require("node:sqlite"));
  db = new DatabaseSync(path.join(app.getPath("userData"), "fjord-index.sqlite"));
  db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;");
  const version = db.prepare("PRAGMA user_version").get().user_version;
  if (version !== SCHEMA_VERSION) {
    // the index can always be rebuilt from the source data, so a new schema simply starts over
    db.exec("DROP TABLE IF EXISTS entries");
    db.exec(`CREATE VIRTUAL TABLE entries USING fts5(
      doc_id UNINDEXED, scope UNINDEXED, kind UNINDEXED,
      title, body, url,
      meta UNINDEXED,
      tokenize = 'unicode61 remove_diacritics 2'
    )`);
    db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
  }
  return db;
}

function close() {
  if (db) db.close();
  db = null;
}

function transaction(fn) {
  const d = open();
  d.exec("BEGIN");
  try {
    fn(d);
    d.exec("COMMIT");
  } catch (error) {
    d.exec("ROLLBACK");
    throw error;
  }
}

const INSERT = "INSERT INTO entries (doc_id, scope, kind, title, body, url, meta) VALUES (?, ?, ?, ?, ?, ?, ?)";

/** doc: { id, scope, kind, title, body?, url?, meta? }. the caller makes sure the id isn't in the index yet */
function add(statement, doc) {
  statement.run(
    doc.id,
    doc.scope,
    doc.kind,
    String(doc.title ?? "").slice(0, 500),
    String(doc.body ?? "").slice(0, MAX_BODY),
    String(doc.url ?? "").slice(0, 2000),
    JSON.stringify(doc.meta ?? {}),
  );
}

function upsert(doc) {
  transaction((d) => {
    d.prepare("DELETE FROM entries WHERE doc_id = ?").run(doc.id);
    add(d.prepare(INSERT), doc);
  });
}

function remove(id) {
  open().prepare("DELETE FROM entries WHERE doc_id = ?").run(id);
}

/**
 * replace every entry of one kind in one scope (history, visits, bookmarks, library). ids carry their
 * scope and kind, so after the delete none of them is left; a repeated id keeps its last version.
 * (deleting each id on its own would scan the whole table once per entry: minutes for a long history)
 */
function replaceAll(scope, kind, docs) {
  const unique = new Map();
  for (const doc of docs) {
    unique.delete(doc.id);
    unique.set(doc.id, doc);
  }
  transaction((d) => {
    d.prepare("DELETE FROM entries WHERE scope = ? AND kind = ?").run(scope, kind);
    const statement = d.prepare(INSERT);
    for (const doc of unique.values()) add(statement, { ...doc, scope, kind });
  });
}

function clearScope(scope) {
  open().prepare("DELETE FROM entries WHERE scope = ?").run(scope);
}

/** turn what someone typed into a safe FTS5 query: every word as a quoted prefix match */
function toMatch(query) {
  const words = String(query)
    .normalize("NFKC")
    .split(/[\s"'`^*():,;.!?+\-–—/\\[\]{}<>|=~]+/)
    .filter(Boolean)
    .slice(0, 12);
  return words.map((w) => `"${w.replace(/"/g, '""')}"*`).join(" ");
}

/**
 * search the given scopes. Ranking: fts5 bm25 (title counts most), plus a little for exact title
 * matches and recency. Returns [{ id, scope, kind, title, url, snippet, meta }].
 */
function search(query, scopes, kinds = null) {
  const match = toMatch(query);
  if (!match || scopes.length === 0) return [];
  const d = open();
  const scopeMarks = scopes.map(() => "?").join(",");
  const kindFilter = kinds?.length ? ` AND kind IN (${kinds.map(() => "?").join(",")})` : "";
  const rows = d
    .prepare(
      `SELECT doc_id, scope, kind, title, url, meta,
              snippet(entries, 4, char(2), char(3), '…', 16) AS snippet,
              bm25(entries, 0, 0, 0, 10.0, 1.0, 3.0) AS score
         FROM entries
        WHERE entries MATCH ? AND scope IN (${scopeMarks})${kindFilter}
        ORDER BY score
        LIMIT 120`,
    )
    .all(match, ...scopes, ...(kinds ?? []));

  const lower = String(query).trim().toLowerCase();
  const now = Date.now();
  return rows
    .map((row) => {
      let meta = {};
      try {
        meta = JSON.parse(row.meta);
      } catch {}
      const title = String(row.title);
      let score = -row.score; // bm25: lower is better
      if (title.toLowerCase() === lower) score += 6;
      else if (title.toLowerCase().startsWith(lower)) score += 2;
      if (meta.time) score += Math.max(0, 2 - (now - meta.time) / (30 * 24 * 3600 * 1000)); // up to +2 for the last month
      return { id: row.doc_id, scope: row.scope, kind: row.kind, title, url: row.url, snippet: row.snippet, meta, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_RESULTS)
    .map(({ score: _score, ...rest }) => rest);
}

module.exports = { open, close, upsert, remove, replaceAll, clearScope, search, toMatch };
