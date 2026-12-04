# TASK-2026-12-04-knowledge-zip-vectorization — harden knowledge-base vectorization for large zips

Type: bugfix
Tier: T2
Tooling: repo-native
Risk: medium (ingestion path + embedding transport)
Design status: reviewed
Implementation: implemented
Verification: passed locally (AC-1–AC-3); CI-enforced green on 2c65ad1
Evidence: unknown

## Context

A 4.3 MB zip (`04-算法与编程.md.zip`, 63 entries / 49 markdown notes / 364
raw chunks) fails to vectorize. Stdlib extraction of the archive succeeds, so
the failure is in the ingestion and embedding pipeline rather than the archive
itself.

Findings from reproducing against the real archive:

- `RemoteEmbeddingFunction` POSTs every chunk in one HTTP request (60 s
  timeout, no batching, no retry). Hundreds of chunks in one call hit provider
  input limits or time out, failing the whole upload.
- Zip entries are flattened to a basename (`_safe_name`), so notes sharing a
  file name in different folders collide on chunk ids and silently overwrite.
- Entry names rely on the UTF-8 flag; Windows GBK archives without the flag
  become mojibake.
- Archive extraction has no entry-count / total-size / depth guards.
- Markdown image references (63 in this archive) and `<img>` tags enter chunks
  as embedding noise.
- `VectorStore._upsert_sync` sends the whole record set in one Chroma call.

## Requirements / entities

- REQ-kb-zip-1: remote embedding requests are bounded batches with transient
  failure retry; ordering and vector counts are preserved.
- REQ-kb-zip-2: zip entry names keep their sanitized relative folder path;
  duplicate relative names are skipped, not overwritten.
- REQ-kb-zip-3: GBK entry names without the UTF-8 flag decode correctly.
- REQ-kb-zip-4: extraction enforces entry, total-byte and nested-depth limits
  with user-correctable `KnowledgeBaseError`.
- REQ-kb-zip-5: markdown ingestion strips image references before chunking.
- REQ-kb-zip-6: Chroma upserts are internally batched; ids and idempotency are
  unchanged.

## Changes

- `backend/agent/app/memory/knowledge_base.py`: batched retrying
  `RemoteEmbeddingFunction`; `_extract_zip` guards and relative-path/GBK
  handling; `_markdown_text` cleanup.
- `backend/agent/app/memory/vector_store.py`: bounded `_upsert_sync` batches.
- `backend/agent/tests/test_knowledge_base.py`,
  `backend/agent/tests/test_vector_store.py`: focused coverage.

## Acceptance

- AC-1: the real archive extracts to 49 notes / 362 chunks with relative paths
  and no image-reference noise.
- AC-2: 130 texts through the remote function issue 64/64/2-sized requests;
  5xx/429 retry, 4xx fail fast, timeout exhausts the retry budget.
- AC-3: ruff, mypy and the focused pytest files pass.

## Verification record

Environment: macOS darwin 27.2.0 arm64; throwaway CPython 3.12.13 venv with
`requirements.txt` plus pytest/pytest-asyncio/ruff/mypy; chromadb 1.5.9,
ruff 0.17.6, mypy 1.x. All times UTC 2026-12-04.

Input fingerprint: `sha256 04-算法与编程.md.zip` =
`ab70d2688be1cd725ad7cdd397352592881484b259680f6daef3748318b96faf`
(4,477,921 bytes; 63 entries, 49 markdown notes, 14 assets).

```text
EVIDENCE-211  static checks (13:29:44–13:29:48 UTC, exit 0 for mypy/pytest)
backend/agent/: mypy app --ignore-missing-imports --follow-imports=silent
  -> Success: no issues found in 23 source files
backend/agent/: ruff check --isolated (changed 4 files vs HEAD baseline)
  -> identical rule-code histogram to baseline; every finding pre-existing
     (toolchain newer than lock; no new violation introduced)
backend/agent/: python -m pytest -q tests/test_knowledge_base.py
  tests/test_vector_store.py tests/test_embedding.py -> 29 passed

EVIDENCE-212  full agent suite (5 unrelated environmental failures)
backend/agent/: python -m pytest -q -> 347 passed, 4 skipped, 5 failed
  all 5 failures in tests/test_remotion_codegen.py due to missing
  remotion-compositions/node_modules (remotion_cli_missing / FileNotFoundError),
  untouched by this change

EVIDENCE-213  real-archive end to end with persistent ChromaDB
add_source("04-算法与编程.md.zip") -> 362 chunks, source id 7fa46f4b677887fdfbb738ff
status().indexedChunks == 362; search "BFS 广度优先搜索队列" top hit:
  04-算法与编程/01-算法套路/BFS 算法解题套路框架.md (relative path preserved)
reindex() -> {"files": 1, "chunks": 362}; remove_source() -> 362 removed, 0 left
extraction audit: 49 entries, 362 chunks, 0 residual markdown/HTML image refs

EVIDENCE-214  CI-enforced (run 47345772178, commit 2c65ad1, conclusion success)
GitHub Actions ci.yml: agent (ruff 0.15.17 / mypy 1.18.2 / pytest 9.2.0),
  gateway (mvn test), frontend (vitest + build), remotion, desktop-contract,
  desktop-macos-arm64 all success; Publish Release Assets skipped (push, not tag)
```

Notes:

- Chunks dropped from 364 to 362 because image-only lines no longer produce
  standalone chunks; no textual note content was removed.
- The remote embedding path is covered by scripted httpx doubles (64/64/2
  batching on 130 texts, 503 retry, 400 fail-fast, timeout budget exhaustion);
  no live provider was contacted.
- Remaining operational bound: with a remote provider the gateway knowledge
  timeout stays 180 s; six bounded batches (64 texts each) plus retries fit
  healthy providers, a persistently slow provider can still exhaust it.
