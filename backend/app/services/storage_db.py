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
                        mode TEXT NOT NULL DEFAULT 'rerank',
                        created_at TEXT NOT NULL
                    )
                    """
                )
                # Backward-compatible migration if feedback table was created before 'mode' existed
                cols = {
                    row["name"]
                    for row in conn.execute("PRAGMA table_info(feedback)").fetchall()
                }
                if "mode" not in cols:
                    conn.execute(
                        "ALTER TABLE feedback ADD COLUMN mode TEXT NOT NULL DEFAULT 'rerank'"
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

    def add_feedback(
        self,
        query: str,
        chunk_id: str,
        label: str,
        mode: str | None = None,
    ) -> Dict[str, Any]:
        """Store thumbs up ('up') or thumbs down ('down') feedback for a result."""
        self.init_db()
        created_at = datetime.now(timezone.utc).isoformat()
        with self._lock:
            with self._connect() as conn:
                resolved_mode = mode
                if not resolved_mode:
                    hist_row = conn.execute(
                        """
                        SELECT mode FROM search_history
                        WHERE query = ?
                        ORDER BY id DESC
                        LIMIT 1
                        """,
                        (query,),
                    ).fetchone()
                    resolved_mode = hist_row["mode"] if hist_row else "rerank"

                cursor = conn.execute(
                    """
                    INSERT INTO feedback (query, chunk_id, label, mode, created_at)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (query, chunk_id, label, resolved_mode, created_at),
                )
                conn.commit()
                row_id = int(cursor.lastrowid)

        return {
            "id": row_id,
            "query": query,
            "chunk_id": chunk_id,
            "label": label,
            "mode": resolved_mode,
            "created_at": created_at,
        }

    def get_feedback_summary(self) -> Dict[str, Any]:
        """Aggregate thumbs-up/down counts and thumbs-up rate per mode."""
        self.init_db()
        with self._lock:
            with self._connect() as conn:
                rows = conn.execute(
                    """
                    SELECT
                        mode,
                        COUNT(*) AS total,
                        SUM(CASE WHEN label = 'up' THEN 1 ELSE 0 END) AS up_count,
                        SUM(CASE WHEN label = 'down' THEN 1 ELSE 0 END) AS down_count
                    FROM feedback
                    GROUP BY mode
                    ORDER BY total DESC
                    """
                ).fetchall()

        by_mode: List[Dict[str, Any]] = []
        total_up = 0
        total_down = 0
        for row in rows:
            total = int(row["total"])
            up = int(row["up_count"] or 0)
            down = int(row["down_count"] or 0)
            total_up += up
            total_down += down
            by_mode.append(
                {
                    "mode": str(row["mode"]),
                    "total": total,
                    "up": up,
                    "down": down,
                    "up_rate": round((up / total) * 100.0, 1) if total > 0 else 0.0,
                }
            )

        total_feedback = total_up + total_down
        overall_up_rate = (
            round((total_up / total_feedback) * 100.0, 1)
            if total_feedback > 0
            else 0.0
        )
        return {
            "total_feedback": total_feedback,
            "total_up": total_up,
            "total_down": total_down,
            "overall_up_rate": overall_up_rate,
            "by_mode": by_mode,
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

    def get_total_searches(self) -> int:
        """Return total number of recorded searches across all history."""
        self.init_db()
        with self._lock:
            with self._connect() as conn:
                row = conn.execute("SELECT COUNT(*) AS cnt FROM search_history").fetchone()
                return int(row["cnt"]) if row else 0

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
