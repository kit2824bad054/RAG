"""SQLite persistence for search history (last 50) and result relevance feedback."""

from datetime import datetime, timezone
import json
from pathlib import Path
import sqlite3
import threading
from typing import Any, Dict, List

from app.config import settings


class StorageDB:
    """Thread-safe SQLite helper for feedback and search history."""

    def __init__(self, db_path: Path | None = None) -> None:
        self._db_path = db_path or settings.SQLITE_DB_PATH
        self._lock = threading.Lock()

    def _connect(self) -> sqlite3.Connection:
        self._db_path.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(str(self._db_path), check_same_thread=False)
        conn.row_factory = sqlite3.Row
        return conn

    def init_db(self) -> None:
        """Create feedback and search_history tables if they do not exist."""
        with self._lock:
            with self._connect() as conn:
                conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS feedback (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        query TEXT NOT NULL,
                        chunk_id TEXT NOT NULL,
                        label TEXT NOT NULL CHECK(label IN ('up', 'down')),
                        created_at TEXT NOT NULL
                    )
                    """
                )
                conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS search_history (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        query TEXT NOT NULL,
                        mode TEXT NOT NULL,
                        limit_value INTEGER NOT NULL,
                        results_count INTEGER NOT NULL,
                        latency_ms REAL NOT NULL,
                        filters_json TEXT,
                        created_at TEXT NOT NULL
                    )
                    """
                )
                conn.commit()

    def add_feedback(self, query: str, chunk_id: str, label: str) -> Dict[str, Any]:
        """Store thumbs up ('up') or thumbs down ('down') feedback for a result."""
        self.init_db()
        created_at = datetime.now(timezone.utc).isoformat()
        with self._lock:
            with self._connect() as conn:
                cursor = conn.execute(
                    """
                    INSERT INTO feedback (query, chunk_id, label, created_at)
                    VALUES (?, ?, ?, ?)
                    """,
                    (query, chunk_id, label, created_at),
                )
                conn.commit()
                row_id = int(cursor.lastrowid)

        return {
            "id": row_id,
            "query": query,
            "chunk_id": chunk_id,
            "label": label,
            "created_at": created_at,
        }

    def record_search(
        self,
        query: str,
        mode: str,
        limit_value: int,
        results_count: int,
        latency_ms: float,
        filters: Dict[str, Any] | None = None,
    ) -> None:
        """Record a search event in search_history."""
        self.init_db()
        created_at = datetime.now(timezone.utc).isoformat()
        filters_json = json.dumps(filters) if filters else None
        with self._lock:
            with self._connect() as conn:
                conn.execute(
                    """
                    INSERT INTO search_history
                        (query, mode, limit_value, results_count, latency_ms, filters_json, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        query,
                        mode,
                        limit_value,
                        results_count,
                        latency_ms,
                        filters_json,
                        created_at,
                    ),
                )
                conn.commit()

    def get_history(self, limit: int = 50) -> List[Dict[str, Any]]:
        """Return the most recent searches (default 50, newest first)."""
        self.init_db()
        with self._lock:
            with self._connect() as conn:
                rows = conn.execute(
                    """
                    SELECT id, query, mode, limit_value, results_count, latency_ms, filters_json, created_at
                    FROM search_history
                    ORDER BY id DESC
                    LIMIT ?
                    """,
                    (limit,),
                ).fetchall()

        items: List[Dict[str, Any]] = []
        for row in rows:
            items.append(
                {
                    "id": row["id"],
                    "query": row["query"],
                    "mode": row["mode"],
                    "limit": row["limit_value"],
                    "results_count": row["results_count"],
                    "latency_ms": row["latency_ms"],
                    "filters": json.loads(row["filters_json"]) if row["filters_json"] else None,
                    "created_at": row["created_at"],
                }
            )
        return items


storage_db = StorageDB()
