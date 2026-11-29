"""Unified Database Layer: Supabase PostgreSQL (via psycopg) with automatic SQLite WAL fallback."""
import json
import os
import re
import sqlite3
from typing import Any, Optional


def _pg_url() -> str:
    url = os.environ.get("DATABASE_URL", "").strip()
    if url.startswith(("postgres://", "postgresql://")) and "[YOUR-DATABASE-PASSWORD]" not in url:
        return url
    return ""


def is_postgres() -> bool:
    return bool(_pg_url())


def get_db_path() -> str:
    db_path = os.environ.get("DB_PATH", "").strip()
    if db_path:
        return db_path
    if os.environ.get("VERCEL"):
        return "/tmp/data.db"
    return "data.db"


class _PGCursorProxy:
    def __init__(self, cur: Any, lastrowid: Optional[int] = None) -> None:
        self._cur = cur
        self.lastrowid = lastrowid

    def fetchone(self):
        return self._cur.fetchone()

    def fetchall(self):
        return self._cur.fetchall()


class PGConnectionAdapter:
    """Thin wrapper around psycopg connection matching the sqlite3 interface used across the app."""

    def __init__(self, raw_conn: Any) -> None:
        self._conn = raw_conn

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        if exc_type is None:
            self._conn.commit()
        else:
            self._conn.rollback()

    def execute(self, sql: str, params: tuple = ()):
        pg_sql = sql.replace("?", "%s")
        # Translate SQLite 'INSERT OR REPLACE' into Postgres UPSERT for known tables
        if re.match(r"^\s*INSERT\s+OR\s+REPLACE\s+INTO\s+lookup_cache", pg_sql, re.I):
            pg_sql = (
                "INSERT INTO lookup_cache(cache_key, result_json) VALUES (%s, %s) "
                "ON CONFLICT (cache_key) DO UPDATE SET result_json = EXCLUDED.result_json"
            )
        elif re.match(r"^\s*INSERT\s+OR\s+REPLACE\s+INTO\s+report_entities", pg_sql, re.I):
            pg_sql = (
                "INSERT INTO report_entities(report_id, entity_id, confidence, source_method) "
                "VALUES (%s, %s, %s, %s) "
                "ON CONFLICT (report_id, entity_id) DO UPDATE SET "
                "confidence = EXCLUDED.confidence, source_method = EXCLUDED.source_method"
            )

        wants_id = bool(
            re.match(r"^\s*INSERT\s+INTO\s+(reports|entities)\b", pg_sql, re.I)
            and "RETURNING" not in pg_sql.upper()
        )
        if wants_id:
            pg_sql = pg_sql.rstrip().rstrip(";") + " RETURNING id"

        cur = self._conn.cursor()
        cur.execute(pg_sql, params)
        last_id = None
        if wants_id:
            row = cur.fetchone()
            last_id = row["id"] if row else None
        return _PGCursorProxy(cur, lastrowid=last_id)

    def commit(self) -> None:
        self._conn.commit()

    def close(self) -> None:
        self._conn.close()


_PG_INIT_DONE = False


def _init_postgres(raw_conn: Any) -> None:
    global _PG_INIT_DONE
    if _PG_INIT_DONE:
        return
    with raw_conn.cursor() as cur:
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS reports (
                id BIGSERIAL PRIMARY KEY,
                created TIMESTAMPTZ DEFAULT NOW(),
                text_masked TEXT NOT NULL,
                text_normalized TEXT,
                text_hash VARCHAR(32),
                channel VARCHAR(32) NOT NULL,
                received_on TEXT,
                lost_money INTEGER,
                source_type VARCHAR(24) DEFAULT 'text',
                scam_type VARCHAR(64),
                risk_level VARCHAR(16),
                confidence DOUBLE PRECISION,
                warning_json TEXT,
                agent_trace_json TEXT,
                embedding_json TEXT,
                reporter_hash VARCHAR(32),
                is_demo INTEGER DEFAULT 0
            );
            CREATE TABLE IF NOT EXISTS entities (
                id BIGSERIAL PRIMARY KEY,
                type VARCHAR(24) NOT NULL,
                value_norm TEXT NOT NULL,
                value_raw TEXT,
                enrichment_json TEXT,
                UNIQUE(type, value_norm)
            );
            CREATE TABLE IF NOT EXISTS report_entities (
                report_id BIGINT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
                entity_id BIGINT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
                confidence DOUBLE PRECISION DEFAULT 1.0,
                source_method VARCHAR(32) DEFAULT 'langgraph_agent',
                PRIMARY KEY (report_id, entity_id)
            );
            CREATE TABLE IF NOT EXISTS lookup_cache (
                cache_key TEXT PRIMARY KEY,
                result_json TEXT NOT NULL,
                created TIMESTAMPTZ DEFAULT NOW()
            );
            CREATE TABLE IF NOT EXISTS e3_sessions (
                session_id VARCHAR(64) PRIMARY KEY,
                condition VARCHAR(24) NOT NULL,
                created TIMESTAMPTZ DEFAULT NOW()
            );
            CREATE TABLE IF NOT EXISTS e3_responses (
                created TIMESTAMPTZ DEFAULT NOW(),
                session_id VARCHAR(64) NOT NULL,
                condition VARCHAR(24) NOT NULL,
                scenario_id VARCHAR(32) NOT NULL,
                decision VARCHAR(16) NOT NULL,
                reaction_ms INTEGER NOT NULL,
                confidence_rating INTEGER
            );
            """
        )
    raw_conn.commit()
    _PG_INIT_DONE = True


def get_conn() -> Any:
    pg = _pg_url()
    if pg:
        import psycopg
        from psycopg.rows import dict_row

        raw = psycopg.connect(pg, row_factory=dict_row, connect_timeout=10, prepare_threshold=None)
        _init_postgres(raw)
        return PGConnectionAdapter(raw)

    conn = sqlite3.connect(get_db_path(), timeout=15)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    init_schema(conn)
    return conn


def init_schema(conn: sqlite3.Connection) -> None:
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS reports (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            created TEXT DEFAULT CURRENT_TIMESTAMP,
            text_masked TEXT NOT NULL,
            text_normalized TEXT,
            text_hash TEXT,
            channel TEXT NOT NULL,
            received_on TEXT,
            lost_money INTEGER,
            source_type TEXT DEFAULT 'text',
            scam_type TEXT,
            risk_level TEXT,
            confidence REAL,
            warning_json TEXT,
            agent_trace_json TEXT,
            embedding_json TEXT,
            reporter_hash TEXT,
            is_demo INTEGER DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS entities (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            type TEXT NOT NULL,
            value_norm TEXT NOT NULL,
            value_raw TEXT,
            enrichment_json TEXT,
            UNIQUE(type, value_norm)
        );

        CREATE TABLE IF NOT EXISTS report_entities (
            report_id INTEGER NOT NULL,
            entity_id INTEGER NOT NULL,
            confidence REAL DEFAULT 1.0,
            source_method TEXT DEFAULT 'agent',
            PRIMARY KEY (report_id, entity_id),
            FOREIGN KEY (report_id) REFERENCES reports(id) ON DELETE CASCADE,
            FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS lookup_cache (
            cache_key TEXT PRIMARY KEY,
            result_json TEXT NOT NULL,
            created TEXT DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS e3_sessions (
            session_id TEXT PRIMARY KEY,
            condition TEXT NOT NULL,
            created TEXT DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS e3_responses (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            created TEXT DEFAULT CURRENT_TIMESTAMP,
            session_id TEXT NOT NULL,
            condition TEXT NOT NULL,
            scenario_id TEXT NOT NULL,
            decision TEXT NOT NULL,
            reaction_ms INTEGER NOT NULL,
            confidence_rating INTEGER
        );

        CREATE INDEX IF NOT EXISTS idx_reports_hash ON reports(text_hash);
        CREATE INDEX IF NOT EXISTS idx_entities_type_val ON entities(type, value_norm);
        CREATE INDEX IF NOT EXISTS idx_re_entity ON report_entities(entity_id);
        """
    )
    # Safe column migrations for existing local SQLite databases
    cols = {r[1] for r in conn.execute("PRAGMA table_info(reports)").fetchall()}
    if "embedding_json" not in cols:
        conn.execute("ALTER TABLE reports ADD COLUMN embedding_json TEXT")
    if "reporter_hash" not in cols:
        conn.execute("ALTER TABLE reports ADD COLUMN reporter_hash TEXT")


def cache_get(conn: Any, key: str) -> Optional[Any]:
    row = conn.execute(
        "SELECT result_json FROM lookup_cache WHERE cache_key = ?", (key,)
    ).fetchone()
    if not row:
        return None
    val = row["result_json"]
    return json.loads(val) if isinstance(val, str) else val


def cache_set(conn: Any, key: str, value: Any) -> None:
    with conn:
        conn.execute(
            "INSERT OR REPLACE INTO lookup_cache(cache_key, result_json) VALUES (?, ?)",
            (key, json.dumps(value, ensure_ascii=False)),
        )


def upsert_entity(
    conn: Any,
    etype: str,
    value_norm: str,
    value_raw: str = "",
    enrichment: Optional[dict] = None,
) -> int:
    row = conn.execute(
        "SELECT id, enrichment_json FROM entities WHERE type = ? AND value_norm = ?",
        (etype, value_norm),
    ).fetchone()
    if row:
        if enrichment:
            raw_ej = row["enrichment_json"]
            existing = json.loads(raw_ej) if isinstance(raw_ej, str) and raw_ej else (raw_ej or {})
            existing.update(enrichment)
            conn.execute(
                "UPDATE entities SET enrichment_json = ? WHERE id = ?",
                (json.dumps(existing, ensure_ascii=False), row["id"]),
            )
        return int(row["id"])
    try:
        cur = conn.execute(
            "INSERT INTO entities(type, value_norm, value_raw, enrichment_json) VALUES (?, ?, ?, ?)",
            (
                etype,
                value_norm,
                value_raw or value_norm,
                json.dumps(enrichment, ensure_ascii=False) if enrichment else None,
            ),
        )
        return int(cur.lastrowid)
    except Exception:
        # Concurrent race-condition fallback: retrieve entity if inserted by another worker
        row2 = conn.execute(
            "SELECT id FROM entities WHERE type = ? AND value_norm = ?",
            (etype, value_norm),
        ).fetchone()
        if row2:
            return int(row2["id"])
        raise


def link_report_entity(
    conn: Any,
    report_id: int,
    entity_id: int,
    confidence: float = 1.0,
    source_method: str = "agent",
) -> None:
    conn.execute(
        """INSERT OR REPLACE INTO report_entities(report_id, entity_id, confidence, source_method)
           VALUES (?, ?, ?, ?)""",
        (report_id, entity_id, confidence, source_method),
    )
