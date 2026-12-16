"""Phase 7: BEIR SciFact evaluation comparing Dense, BM25, Hybrid RRF, and Hybrid + Re-Ranking.

Workflow:
  1. Download & extract BEIR SciFact (if not already cached under data/beir/scifact).
  2. Index SciFact corpus into a separate Qdrant collection ('scifact_eval').
  3. Tune (prefetch_limit, rerank_depth) ONLY on the validation split (dev.tsv or train.tsv).
  4. Evaluate all 4 methods ONCE on the held-out test split (qrels/test.tsv).
  5. Report Recall@10, MRR@10, NDCG@10, and average latency as a table and chart.
"""

import argparse
import csv
import json
import math
from pathlib import Path
import sys
import time
from typing import Any, Dict, Iterable, List, Sequence, Tuple
import uuid
import zipfile

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from qdrant_client import models
import requests

# Allow importing `app.*` from backend/ when running from the project root
BACKEND_DIR = Path(__file__).resolve().parent / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.config import settings
from app.services.embeddings import embedding_service
from app.services.qdrant_store import qdrant_store

SCIFACT_URL = (
    "https://public.ukp.informatik.tu-darmstadt.de/thakur/BEIR/datasets/scifact.zip"
)
SCIFACT_COLLECTION = "scifact_eval"
BEIR_DIR = settings.DATA_DIR / "beir"
SCIFACT_DIR = BEIR_DIR / "scifact"
CHART_PATH = BEIR_DIR / "scifact_evaluation.png"
REPORT_JSON_PATH = BEIR_DIR / "scifact_results.json"


def download_and_extract_scifact() -> Path:
    """Download and unzip BEIR SciFact into data/beir/scifact if not already present."""
    corpus_file = SCIFACT_DIR / "corpus.jsonl"
    if corpus_file.exists():
        return SCIFACT_DIR

    BEIR_DIR.mkdir(parents=True, exist_ok=True)
    zip_path = BEIR_DIR / "scifact.zip"

    if not zip_path.exists():
        print(f"Downloading BEIR SciFact from {SCIFACT_URL} ...")
        with requests.get(SCIFACT_URL, stream=True, timeout=60) as resp:
            resp.raise_for_status()
            with zip_path.open("wb") as fh:
                for chunk in resp.iter_content(chunk_size=1024 * 64):
                    if chunk:
                        fh.write(chunk)

    print(f"Extracting {zip_path} ...")
    with zipfile.ZipFile(zip_path, "r") as zf:
        zf.extractall(BEIR_DIR)

    if not corpus_file.exists():
        raise FileNotFoundError(
            f"Expected {corpus_file} after extracting {zip_path}, but it was not found."
        )
    return SCIFACT_DIR


def load_scifact_corpus(dataset_dir: Path) -> List[Dict[str, str]]:
    """Load corpus.jsonl into a list of {corpus_id, title, text} records."""
    docs: List[Dict[str, str]] = []
    with (dataset_dir / "corpus.jsonl").open("r", encoding="utf-8") as fh:
        for line in fh:
            row = json.loads(line)
            title = (row.get("title") or "").strip()
            body = (row.get("text") or "").strip()
            combined = f"{title}\n\n{body}".strip() if title else body
            docs.append(
                {
                    "corpus_id": str(row["_id"]),
                    "title": title,
                    "text": combined,
                }
            )
    return docs


def load_scifact_queries(dataset_dir: Path) -> Dict[str, str]:
    """Load queries.jsonl into a mapping of query_id -> query_text."""
    queries: Dict[str, str] = {}
    with (dataset_dir / "queries.jsonl").open("r", encoding="utf-8") as fh:
        for line in fh:
            row = json.loads(line)
            queries[str(row["_id"])] = str(row["text"]).strip()
    return queries


def load_qrels(qrels_path: Path) -> Dict[str, Dict[str, float]]:
    """Load a BEIR TSV qrels file into {query_id: {corpus_id: relevance_score}}."""
    qrels: Dict[str, Dict[str, float]] = {}
    with qrels_path.open("r", encoding="utf-8") as fh:
        reader = csv.DictReader(fh, delimiter="\t")
        for row in reader:
            qid = str(row["query-id"])
            cid = str(row["corpus-id"])
            score = float(row["score"])
            if score > 0:
                qrels.setdefault(qid, {})[cid] = score
    return qrels


def resolve_splits(dataset_dir: Path) -> Tuple[Path, Path]:
    """Return (validation_qrels_path, test_qrels_path) without leaking test data."""
    qrels_dir = dataset_dir / "qrels"
    test_path = qrels_dir / "test.tsv"
    if not test_path.exists():
        raise FileNotFoundError(f"Missing BEIR test qrels at {test_path}")

    # SciFact ships train.tsv and test.tsv; use dev.tsv if present, otherwise train.tsv
    dev_path = qrels_dir / "dev.tsv"
    train_path = qrels_dir / "train.tsv"
    if dev_path.exists():
        val_path = dev_path
    elif train_path.exists():
        val_path = train_path
    else:
        raise FileNotFoundError(
            f"Neither dev.tsv nor train.tsv found in {qrels_dir} for validation tuning."
        )
    return val_path, test_path


def scifact_point_id(corpus_id: str) -> str:
    """Create a deterministic UUID string for a SciFact corpus document."""
    return str(uuid.uuid5(uuid.NAMESPACE_DNS, f"scifact:{corpus_id}"))


def ensure_scifact_indexed(docs: List[Dict[str, str]], reindex: bool = False) -> None:
    """Create 'scifact_eval' collection and batch-index all corpus documents."""
    client = qdrant_store.client
    exists = client.collection_exists(collection_name=SCIFACT_COLLECTION)

    if exists and reindex:
        print(f"Deleting existing '{SCIFACT_COLLECTION}' collection for re-indexing...")
        client.delete_collection(collection_name=SCIFACT_COLLECTION)
        exists = False

    if not exists:
        print(f"Creating Qdrant collection '{SCIFACT_COLLECTION}'...")
        client.create_collection(
            collection_name=SCIFACT_COLLECTION,
            vectors_config={
                settings.DENSE_VECTOR_NAME: models.VectorParams(
                    size=settings.DENSE_VECTOR_SIZE,
                    distance=models.Distance.COSINE,
                )
            },
            sparse_vectors_config={
                settings.SPARSE_VECTOR_NAME: models.SparseVectorParams(
                    modifier=models.Modifier.IDF,
                )
            },
        )
        client.create_payload_index(
            collection_name=SCIFACT_COLLECTION,
            field_name="corpus_id",
            field_schema=models.PayloadSchemaType.KEYWORD,
        )

    info = client.get_collection(collection_name=SCIFACT_COLLECTION)
    existing_count = info.points_count or 0
    if existing_count >= len(docs):
        print(
            f"Collection '{SCIFACT_COLLECTION}' already has {existing_count} points "
            f"(corpus size {len(docs)}). Skipping indexing."
        )
        return

    print(f"Indexing {len(docs)} SciFact documents into '{SCIFACT_COLLECTION}'...")
    batch_size = settings.UPSERT_BATCH_SIZE
    start_time = time.perf_counter()

    for start in range(0, len(docs), batch_size):
        batch = docs[start : start + batch_size]
        texts = [d["text"] for d in batch]

        dense_vecs = embedding_service.embed_dense_passages(texts)
        sparse_vecs = embedding_service.embed_sparse_passages(texts)

        points = [
            models.PointStruct(
                id=scifact_point_id(doc["corpus_id"]),
                vector={
                    settings.DENSE_VECTOR_NAME: d_vec,
                    settings.SPARSE_VECTOR_NAME: models.SparseVector(
                        indices=s_vec.indices,
                        values=s_vec.values,
                    ),
                },
                payload={
                    "corpus_id": doc["corpus_id"],
                    "title": doc["title"],
                    "text": doc["text"],
                },
            )
            for doc, d_vec, s_vec in zip(batch, dense_vecs, sparse_vecs)
        ]
        client.upsert(collection_name=SCIFACT_COLLECTION, points=points, wait=True)

        done = min(start + batch_size, len(docs))
        if done % (batch_size * 10) == 0 or done == len(docs):
            elapsed = time.perf_counter() - start_time
            print(f"  Indexed {done}/{len(docs)} documents ({elapsed:.1f}s)")


def _search_dense(query: str, limit: int) -> List[Tuple[str, str]]:
    """Return [(corpus_id, text)] using dense vector only."""
    dense_vec = embedding_service.embed_dense_query(query)
    res = qdrant_store.client.query_points(
        collection_name=SCIFACT_COLLECTION,
        query=dense_vec,
        using=settings.DENSE_VECTOR_NAME,
        limit=limit,
        with_payload=True,
    )
    return [
        (str(p.payload["corpus_id"]), str(p.payload["text"]))
        for p in res.points
        if p.payload
    ]


def _search_bm25(query: str, limit: int) -> List[Tuple[str, str]]:
    """Return [(corpus_id, text)] using BM25 sparse vector only."""
    sparse_vec = embedding_service.embed_sparse_query(query)
    if not sparse_vec.indices:
        return []
    res = qdrant_store.client.query_points(
        collection_name=SCIFACT_COLLECTION,
        query=models.SparseVector(indices=sparse_vec.indices, values=sparse_vec.values),
        using=settings.SPARSE_VECTOR_NAME,
        limit=limit,
        with_payload=True,
    )
    return [
        (str(p.payload["corpus_id"]), str(p.payload["text"]))
        for p in res.points
        if p.payload
    ]


def _search_hybrid_rrf(
    query: str,
    limit: int,
    prefetch_limit: int,
) -> List[Tuple[str, str]]:
    """Return [(corpus_id, text)] using 2 prefetches (dense + bm25) fused via RRF."""
    dense_vec = embedding_service.embed_dense_query(query)
    sparse_vec = embedding_service.embed_sparse_query(query)

    effective_prefetch = max(limit, prefetch_limit)
    prefetches: List[models.Prefetch] = [
        models.Prefetch(
            query=dense_vec,
            using=settings.DENSE_VECTOR_NAME,
            limit=effective_prefetch,
        )
    ]
    if sparse_vec.indices:
        prefetches.append(
            models.Prefetch(
                query=models.SparseVector(
                    indices=sparse_vec.indices,
                    values=sparse_vec.values,
                ),
                using=settings.SPARSE_VECTOR_NAME,
                limit=effective_prefetch,
            )
        )

    res = qdrant_store.client.query_points(
        collection_name=SCIFACT_COLLECTION,
        prefetch=prefetches,
        query=models.FusionQuery(fusion=models.Fusion.RRF),
        limit=limit,
        with_payload=True,
    )
    return [
        (str(p.payload["corpus_id"]), str(p.payload["text"]))
        for p in res.points
        if p.payload
    ]


def _search_hybrid_rerank(
    query: str,
    limit: int,
    prefetch_limit: int,
    rerank_depth: int,
) -> List[Tuple[str, str]]:
    """Return [(corpus_id, text)] by re-ranking top rerank_depth RRF hits."""
    candidates = _search_hybrid_rrf(
        query=query,
        limit=max(limit, rerank_depth),
        prefetch_limit=max(prefetch_limit, rerank_depth),
    )
    if not candidates:
        return []

    scores = embedding_service.rerank(query, [text for _, text in candidates])
    ranked = sorted(
        zip(candidates, scores),
        key=lambda item: item[1],
        reverse=True,
    )
    return [pair for pair, _ in ranked[:limit]]


def compute_metrics_for_query(
    retrieved_ids: Sequence[str],
    relevant: Dict[str, float],
    k: int = 10,
) -> Tuple[float, float, float]:
    """Compute (Recall@k, MRR@k, NDCG@k) for one query."""
    top_k = list(retrieved_ids[:k])
    if not relevant:
        return 0.0, 0.0, 0.0

    # Recall@k
    hits = sum(1 for cid in top_k if cid in relevant)
    recall = hits / len(relevant)

    # MRR@k
    mrr = 0.0
    for rank, cid in enumerate(top_k, start=1):
        if cid in relevant:
            mrr = 1.0 / rank
            break

    # NDCG@k
    dcg = 0.0
    for rank, cid in enumerate(top_k, start=1):
        rel = relevant.get(cid, 0.0)
        if rel > 0:
            dcg += (2.0**rel - 1.0) / math.log2(rank + 1)

    ideal_rels = sorted(relevant.values(), reverse=True)[:k]
    idcg = sum(
        (2.0**rel - 1.0) / math.log2(rank + 1)
        for rank, rel in enumerate(ideal_rels, start=1)
    )
    ndcg = dcg / idcg if idcg > 0 else 0.0

    return recall, mrr, ndcg


def evaluate_method(
    method_name: str,
    query_ids: Iterable[str],
    queries: Dict[str, str],
    qrels: Dict[str, Dict[str, float]],
    prefetch_limit: int = 50,
    rerank_depth: int = 30,
    k: int = 10,
) -> Dict[str, Any]:
    """Run a retrieval method over a query split and aggregate metrics + avg latency."""
    recalls: List[float] = []
    mrrs: List[float] = []
    ndcgs: List[float] = []
    latencies_ms: List[float] = []

    qids = list(query_ids)
    for qid in qids:
        query_text = queries[qid]
        start = time.perf_counter()

        if method_name == "dense":
            hits = _search_dense(query_text, limit=k)
        elif method_name == "bm25":
            hits = _search_bm25(query_text, limit=k)
        elif method_name == "hybrid_rrf":
            hits = _search_hybrid_rrf(
                query_text, limit=k, prefetch_limit=prefetch_limit
            )
        elif method_name == "hybrid_rerank":
            hits = _search_hybrid_rerank(
                query_text,
                limit=k,
                prefetch_limit=prefetch_limit,
                rerank_depth=rerank_depth,
            )
        else:
            raise ValueError(f"Unknown retrieval method: {method_name}")

        elapsed_ms = (time.perf_counter() - start) * 1000.0
        latencies_ms.append(elapsed_ms)

        retrieved_ids = [cid for cid, _ in hits]
        recall, mrr, ndcg = compute_metrics_for_query(retrieved_ids, qrels[qid], k=k)
        recalls.append(recall)
        mrrs.append(mrr)
        ndcgs.append(ndcg)

    n = len(qids)
    return {
        "method": method_name,
        "num_queries": n,
        "recall_at_10": round(sum(recalls) / n, 4),
        "mrr_at_10": round(sum(mrrs) / n, 4),
        "ndcg_at_10": round(sum(ndcgs) / n, 4),
        "avg_latency_ms": round(sum(latencies_ms) / n, 2),
    }


def tune_on_validation(
    val_qids: List[str],
    queries: Dict[str, str],
    val_qrels: Dict[str, Dict[str, float]],
) -> Tuple[int, int, List[Dict[str, Any]]]:
    """Grid-search (prefetch_limit, rerank_depth) on the validation split only."""
    prefetch_grid = [20, 50, 100]
    rerank_depth_grid = [10, 20, 30, 50]

    trials: List[Dict[str, Any]] = []
    print(f"\n=== Validation Tuning ({len(val_qids)} validation queries) ===")
    print(
        f"{'Prefetch':>8} | {'RerankDepth':>11} | {'Recall@10':>9} | "
        f"{'MRR@10':>8} | {'NDCG@10':>8} | {'Latency(ms)':>11}"
    )
    print("-" * 70)

    for prefetch in prefetch_grid:
        for depth in rerank_depth_grid:
            if depth > prefetch:
                continue
            metrics = evaluate_method(
                method_name="hybrid_rerank",
                query_ids=val_qids,
                queries=queries,
                qrels=val_qrels,
                prefetch_limit=prefetch,
                rerank_depth=depth,
                k=10,
            )
            trial = {
                "prefetch_limit": prefetch,
                "rerank_depth": depth,
                "recall_at_10": metrics["recall_at_10"],
                "mrr_at_10": metrics["mrr_at_10"],
                "ndcg_at_10": metrics["ndcg_at_10"],
                "avg_latency_ms": metrics["avg_latency_ms"],
            }
            trials.append(trial)
            print(
                f"{prefetch:>8} | {depth:>11} | {trial['recall_at_10']:>9.4f} | "
                f"{trial['mrr_at_10']:>8.4f} | {trial['ndcg_at_10']:>8.4f} | "
                f"{trial['avg_latency_ms']:>11.2f}"
            )

    best = max(
        trials,
        key=lambda t: (t["ndcg_at_10"], t["mrr_at_10"], -t["avg_latency_ms"]),
    )
    print(
        f"\nSelected on validation -> prefetch_limit={best['prefetch_limit']}, "
        f"rerank_depth={best['rerank_depth']} (NDCG@10={best['ndcg_at_10']:.4f})"
    )
    return int(best["prefetch_limit"]), int(best["rerank_depth"]), trials


def print_test_table(results: List[Dict[str, Any]]) -> None:
    """Print the final held-out test split comparison table."""
    labels = {
        "dense": "1. Dense (BGE-small)",
        "bm25": "2. Sparse (BM25 + IDF)",
        "hybrid_rrf": "3. Hybrid (Dense+BM25+RRF)",
        "hybrid_rerank": "4. Hybrid + CrossEncoder",
    }

    print("\n=== Final Held-Out Test Split Results (BEIR SciFact) ===")
    print(
        f"{'Method':<28} | {'Recall@10':>9} | {'MRR@10':>8} | "
        f"{'NDCG@10':>8} | {'Avg Latency (ms)':>16}"
    )
    print("-" * 80)
    for row in results:
        label = labels.get(row["method"], row["method"])
        print(
            f"{label:<28} | {row['recall_at_10']:>9.4f} | {row['mrr_at_10']:>8.4f} | "
            f"{row['ndcg_at_10']:>8.4f} | {row['avg_latency_ms']:>16.2f}"
        )


def save_chart(results: List[Dict[str, Any]], output_path: Path) -> None:
    """Generate a 2-panel comparison chart (Metrics + Average Latency)."""
    display_names = {
        "dense": "Dense",
        "bm25": "BM25",
        "hybrid_rrf": "Hybrid RRF",
        "hybrid_rerank": "Hybrid + Rerank",
    }
    methods = [display_names.get(r["method"], r["method"]) for r in results]
    recall_vals = [r["recall_at_10"] for r in results]
    mrr_vals = [r["mrr_at_10"] for r in results]
    ndcg_vals = [r["ndcg_at_10"] for r in results]
    latencies = [r["avg_latency_ms"] for r in results]

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(13, 5))

    x = list(range(len(methods)))
    width = 0.25

    bars1 = ax1.bar([i - width for i in x], recall_vals, width, label="Recall@10", color="#2563eb")
    bars2 = ax1.bar(x, mrr_vals, width, label="MRR@10", color="#10b981")
    bars3 = ax1.bar([i + width for i in x], ndcg_vals, width, label="NDCG@10", color="#f59e0b")

    ax1.set_title("BEIR SciFact Test Retrieval Quality")
    ax1.set_xticks(x)
    ax1.set_xticklabels(methods)
    ax1.set_ylim(0, 1.05)
    ax1.set_ylabel("Score")
    ax1.grid(axis="y", linestyle="--", alpha=0.4)
    ax1.legend()

    for bars in (bars1, bars2, bars3):
        for bar in bars:
            h = bar.get_height()
            ax1.annotate(
                f"{h:.3f}",
                xy=(bar.get_x() + bar.get_width() / 2, h),
                xytext=(0, 3),
                textcoords="offset points",
                ha="center",
                va="bottom",
                fontsize=7,
            )

    lat_bars = ax2.bar(methods, latencies, color=["#64748b", "#0ea5e9", "#8b5cf6", "#ef4444"])
    ax2.set_title("Average Query Latency (ms)")
    ax2.set_ylabel("Milliseconds / Query")
    ax2.grid(axis="y", linestyle="--", alpha=0.4)

    for bar in lat_bars:
        h = bar.get_height()
        ax2.annotate(
            f"{h:.1f} ms",
            xy=(bar.get_x() + bar.get_width() / 2, h),
            xytext=(0, 3),
            textcoords="offset points",
            ha="center",
            va="bottom",
            fontsize=8,
        )

    plt.tight_layout()
    output_path.parent.mkdir(parents=True, exist_ok=True)
    plt.savefig(output_path, dpi=150)
    plt.close(fig)
    print(f"\nSaved comparison chart to: {output_path}")


def main() -> None:
    """Run full BEIR SciFact validation tuning and held-out test evaluation."""
    parser = argparse.ArgumentParser(description="Evaluate Hybrid Retrieval on BEIR SciFact.")
    parser.add_argument(
        "--val-limit",
        type=int,
        default=100,
        help="Max validation queries for tuning (0 = use all validation queries).",
    )
    parser.add_argument(
        "--reindex",
        action="store_true",
        help="Force deleting and re-indexing the scifact_eval Qdrant collection.",
    )
    args = parser.parse_args()

    # Load all three models once before timing anything
    embedding_service.load_models()

    dataset_dir = download_and_extract_scifact()
    docs = load_scifact_corpus(dataset_dir)
    queries = load_scifact_queries(dataset_dir)
    val_qrels_path, test_qrels_path = resolve_splits(dataset_dir)

    ensure_scifact_indexed(docs, reindex=args.reindex)

    val_qrels = load_qrels(val_qrels_path)
    test_qrels = load_qrels(test_qrels_path)

    val_qids = sorted(qid for qid in val_qrels if qid in queries)
    if args.val_limit > 0:
        val_qids = val_qids[: args.val_limit]
    test_qids = sorted(qid for qid in test_qrels if qid in queries)

    print(
        f"\nSplits -> validation={val_qrels_path.name} ({len(val_qids)} queries), "
        f"test={test_qrels_path.name} ({len(test_qids)} queries)"
    )

    best_prefetch, best_rerank_depth, val_trials = tune_on_validation(
        val_qids=val_qids,
        queries=queries,
        val_qrels=val_qrels,
    )

    print(f"\nEvaluating all 4 methods on held-out test split ({len(test_qids)} queries)...")
    test_results: List[Dict[str, Any]] = []
    for method in ("dense", "bm25", "hybrid_rrf", "hybrid_rerank"):
        res = evaluate_method(
            method_name=method,
            query_ids=test_qids,
            queries=queries,
            qrels=test_qrels,
            prefetch_limit=best_prefetch,
            rerank_depth=best_rerank_depth,
            k=10,
        )
        test_results.append(res)

    print_test_table(test_results)
    save_chart(test_results, CHART_PATH)

    report = {
        "dataset": "BEIR SciFact",
        "collection": SCIFACT_COLLECTION,
        "corpus_size": len(docs),
        "validation_split": val_qrels_path.name,
        "validation_queries_used": len(val_qids),
        "test_split": test_qrels_path.name,
        "test_queries": len(test_qids),
        "tuned_params": {
            "prefetch_limit": best_prefetch,
            "rerank_depth": best_rerank_depth,
        },
        "validation_trials": val_trials,
        "test_results": test_results,
    }
    REPORT_JSON_PATH.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(f"Saved JSON report to   : {REPORT_JSON_PATH}")


if __name__ == "__main__":
    main()
