# Hybrid Search and Cross-Encoder Re-Ranking Guide

## Why Hybrid Search Matters
Keyword search algorithms like BM25 (Best Matching 25) build on TF-IDF principles by rewarding rare matching terms while normalizing for document length. BM25 excels at exact names, API flags, function identifiers, and technical jargon. Meanwhile, dense semantic search captures synonyms, paraphrases, and user intent. Hybrid search combines both signals so neither exact keywords nor conceptual meaning gets lost.

## Reciprocal Rank Fusion (RRF)
Because dense cosine similarity scores and BM25 scores live on completely different numerical scales, simply adding their raw scores together is unreliable. Reciprocal Rank Fusion (RRF) solves this cleanly by ignoring raw scores and combining the *ranks* from each retriever instead.

The standard RRF formula assigns each candidate document a fused score based on its position in each ranked list:
`RRF_score(d) = sum(1 / (k + rank_i(d)))`
where `k` is a smoothing constant (commonly 60) and `rank_i(d)` is the document's rank in retriever `i`. A chunk that appears near the top of both the dense list and the BM25 list rises to the very top of the fused list.

## Two-Stage Retrieval with Cross-Encoder Re-Ranking
Bi-encoder models (like BGE-small) encode the query and every document independently so vectors can be pre-computed and indexed in Qdrant. That makes first-stage retrieval fast, but the query and document cannot attend to each other token by token during encoding.

In stage two, a cross-encoder re-ranker (such as `Xenova/ms-marco-MiniLM-L-6-v2`) receives the `[query, chunk_text]` pair together inside a single transformer forward pass. Full self-attention across query and document tokens produces a much more accurate relevance score. Because cross-encoders are slower than vector lookups, we only re-rank the top RRF candidates (for example, the top 15 to 25 chunks) to return the highest-quality top 5 results to the user.
