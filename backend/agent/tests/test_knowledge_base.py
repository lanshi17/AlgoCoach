from __future__ import annotations

import io
import json
import zipfile

import httpx
import pytest

from app.memory import knowledge_base as kb


class FakeStore:
    def __init__(self):
        self.records = {}
        self.embedding = None

    async def upsert(self, _collection, records):
        self.records.update({record.id: record for record in records})
        return len(records)

    async def delete(self, _collection, *, where=None, ids=None):
        before = len(self.records)
        for record_id in list(self.records):
            record = self.records[record_id]
            if ids and record_id in ids:
                del self.records[record_id]
            elif where and all(record.metadata.get(key) == value for key, value in where.items()):
                del self.records[record_id]
        return before - len(self.records)

    async def count(self, _collection):
        return len(self.records)

    async def ids(self, _collection, *, where=None):
        return [record_id for record_id, record in self.records.items()
                if not where or all(record.metadata.get(key) == value for key, value in where.items())]

    async def reset(self):
        self.embedding = None

    def configure_embedding(self, embedding):
        self.embedding = embedding


@pytest.mark.asyncio
async def test_upload_extracts_text_formats_and_indexes_chunks(tmp_path, monkeypatch):
    monkeypatch.setattr(kb, "knowledge_dir", lambda: str(tmp_path / "knowledge"))
    store = FakeStore()
    monkeypatch.setattr(kb, "knowledge_store", store)
    monkeypatch.setattr(kb, "_configured_signature", None)

    archive = tmp_path / "sources.zip"
    with zipfile.ZipFile(archive, "w") as output:
        output.writestr("lesson.md", "滑动窗口需要维护不变量。")
        output.writestr("data.json", json.dumps({"topic": "DP", "level": 2}))

    result = await kb.add_source("sources.zip", archive.read_bytes())

    assert result["chunks"] >= 2
    assert len(store.records) == result["chunks"]
    assert all(record.metadata["source_type"] == "user_knowledge" for record in store.records.values())
    assert kb.list_sources()[0]["name"].endswith("sources.zip")


@pytest.mark.asyncio
async def test_custom_embedding_config_is_local_and_reconfigures_store(tmp_path, monkeypatch):
    monkeypatch.setattr(kb, "knowledge_dir", lambda: str(tmp_path / "knowledge"))
    store = FakeStore()
    monkeypatch.setattr(kb, "knowledge_store", store)
    monkeypatch.setattr(kb, "_configured_signature", None)

    config = kb.configure({
        "provider": "openai-compatible",
        "model": "text-embedding-3-small",
        "baseUrl": "https://example.test/v1",
        "apiKey": "secret-value",
        "dimensions": 1536,
    })
    await kb.apply_config(config)

    assert config.public()["hasApiKey"] is True
    assert kb._collection_for(config) != kb._collection_for(kb.KnowledgeConfig())
    persisted = json.loads((tmp_path / "knowledge/config.json").read_text())
    assert persisted["apiKey"] == "secret-value"
    assert store.embedding is not None


def test_rejects_unsupported_source_and_provider(tmp_path, monkeypatch):
    monkeypatch.setattr(kb, "knowledge_dir", lambda: str(tmp_path / "knowledge"))
    with pytest.raises(kb.KnowledgeBaseError):
        kb.configure({"provider": "unknown", "model": "x"})


@pytest.mark.asyncio
async def test_workspace_sources_search_and_delete_are_isolated(tmp_path, monkeypatch, fake_embedding):
    monkeypatch.setattr(kb, "knowledge_dir", lambda: str(tmp_path / "knowledge"))
    store = kb.VectorStore(path=str(tmp_path / "chroma"), embedding_function=fake_embedding)
    monkeypatch.setattr(kb, "knowledge_store", store)
    config = kb.KnowledgeConfig()

    async def configured():
        return config

    monkeypatch.setattr(kb, "_ensure_configured", configured)
    a = await kb.add_source("lesson.txt", b"graph breadth first search", "a")
    await kb.add_source("lesson.txt", b"dynamic programming knapsack", "b")
    assert len(kb.list_sources("a")) == len(kb.list_sources("b")) == 1
    assert kb.list_sources() == []
    assert "graph" in (await kb.search_sources("graph", workspace_id="a"))[0]["excerpt"]
    assert "dynamic" in (await kb.search_sources("graph", workspace_id="b"))[0]["excerpt"]
    await kb.remove_source(a["id"], "a")
    assert await kb.search_sources("graph", workspace_id="a") == []
    assert len(kb.list_sources("b")) == 1


@pytest.mark.asyncio
async def test_knowledge_http_routes_keep_workspace_boundaries(client, tmp_path, monkeypatch, fake_embedding):
    monkeypatch.setattr(kb, "knowledge_dir", lambda: str(tmp_path / "knowledge"))
    monkeypatch.setattr(kb, "knowledge_store", kb.VectorStore(
        path=str(tmp_path / "chroma"), embedding_function=fake_embedding
    ))

    async def configured():
        return kb.KnowledgeConfig()

    monkeypatch.setattr(kb, "_ensure_configured", configured)
    uploaded = await client.post(
        "/knowledge/sources?workspaceId=alpha",
        files=[("files", ("notes.txt", b"graph traversal", "text/plain"))],
    )
    assert uploaded.status_code == 200
    source_id = uploaded.json()["sources"][0]["id"]
    alpha = await client.get("/knowledge/status?workspaceId=alpha")
    beta = await client.get("/knowledge/status?workspaceId=beta")
    assert alpha.json()["indexedChunks"] == 1
    assert beta.json()["indexedChunks"] == 0
    assert beta.json()["sources"] == []

    removed = await client.delete(f"/knowledge/sources/{source_id}?workspaceId=beta")
    assert removed.json()["removedChunks"] == 0
    assert (await client.get("/knowledge/sources?workspaceId=alpha")).json()["sources"][0]["id"] == source_id
    assert (await client.post("/knowledge/reindex?workspaceId=alpha")).json()["files"] == 1


@pytest.mark.asyncio
async def test_zip_keeps_relative_paths_for_duplicate_basenames(tmp_path, monkeypatch):
    monkeypatch.setattr(kb, "knowledge_dir", lambda: str(tmp_path / "knowledge"))
    store = FakeStore()
    monkeypatch.setattr(kb, "knowledge_store", store)
    monkeypatch.setattr(kb, "_configured_signature", None)

    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("folder-a/note.md", "广度优先搜索使用队列。")
        archive.writestr("folder-b/note.md", "深度优先搜索使用栈。")

    result = await kb.add_source("vault.zip", buffer.getvalue())

    names = {record.metadata["source_name"] for record in store.records.values()}
    assert "folder-a/note.md" in names
    assert "folder-b/note.md" in names
    assert result["chunks"] == len(store.records) == 2


def test_zip_display_name_decodes_gbk_without_utf8_flag():
    gbk_info = zipfile.ZipInfo("笔记.md".encode("gbk").decode("cp437"))
    gbk_info.flag_bits = 0
    assert kb._zip_display_name(gbk_info) == "笔记.md"

    utf8_info = zipfile.ZipInfo("笔记.md")
    utf8_info.flag_bits = 0x800
    assert kb._zip_display_name(utf8_info) == "笔记.md"


def test_zip_rejects_archives_over_entry_limit(monkeypatch):
    monkeypatch.setattr(kb, "MAX_ZIP_ENTRIES", 1)
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("a.md", "a")
        archive.writestr("b.md", "b")
    with pytest.raises(kb.KnowledgeBaseError):
        kb._extract_bytes("vault.zip", buffer.getvalue())


def test_markdown_extraction_strips_image_refs():
    raw = '标题\n\n![](assets/screenshot.png)\n\n<img src="diagram.jpg" />\n\n正文内容'
    [(name, text)] = kb._extract_bytes("note.md", raw.encode("utf-8"))
    assert name == "note.md"
    assert "assets/screenshot" not in text
    assert "<img" not in text
    assert "正文内容" in text


class _FakeResponse:
    def __init__(self, status_code=200, payload=None):
        self.status_code = status_code
        self._payload = {} if payload is None else payload

    def json(self):
        return self._payload


def _embedding_payload(count: int) -> dict:
    return {
        "data": [
            {"index": index, "embedding": [float(index), float(index) + 0.5]}
            for index in range(count)
        ]
    }


class _FakeHttpx:
    """Scripted ``httpx.Client`` replacement recording batched requests."""

    def __init__(self, responses):
        self.responses = list(responses)
        self.calls: list[list[str]] = []

    def Client(self, *, timeout=None):
        return self

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def post(self, endpoint, headers, json):
        self.calls.append(list(json["input"]))
        response = self.responses[min(len(self.calls) - 1, len(self.responses) - 1)]
        if isinstance(response, Exception):
            raise response
        return response


def test_remote_embedding_batches_requests_and_preserves_order(monkeypatch):
    fake = _FakeHttpx([
        _FakeResponse(payload=_embedding_payload(kb.EMBEDDING_BATCH_SIZE)),
        _FakeResponse(payload=_embedding_payload(kb.EMBEDDING_BATCH_SIZE)),
        _FakeResponse(payload=_embedding_payload(2)),
    ])
    monkeypatch.setattr(kb.httpx, "Client", fake.Client)
    function = kb.RemoteEmbeddingFunction("https://example.test/v1", "model", "key")

    vectors = function([f"doc-{index}" for index in range(130)])

    assert [len(call) for call in fake.calls] == [64, 64, 2]
    assert len(vectors) == 130
    assert vectors[70] == [6.0, 6.5]


def test_remote_embedding_retries_transient_status(monkeypatch):
    fake = _FakeHttpx([
        _FakeResponse(status_code=503),
        _FakeResponse(payload=_embedding_payload(3)),
    ])
    monkeypatch.setattr(kb.httpx, "Client", fake.Client)
    monkeypatch.setattr(kb.time, "sleep", lambda *_: None)

    vectors = kb.RemoteEmbeddingFunction("https://example.test/v1", "m", "k")(["a", "b", "c"])

    assert len(fake.calls) == 2
    assert len(vectors) == 3


def test_remote_embedding_fails_fast_on_client_error(monkeypatch):
    fake = _FakeHttpx([_FakeResponse(status_code=400)])
    monkeypatch.setattr(kb.httpx, "Client", fake.Client)
    with pytest.raises(kb.KnowledgeBaseError, match="HTTP 400"):
        kb.RemoteEmbeddingFunction("https://example.test/v1", "m", "k")(["a"])
    assert len(fake.calls) == 1


def test_remote_embedding_retries_timeouts_then_raises(monkeypatch):
    fake = _FakeHttpx([httpx.TimeoutException("slow")])
    monkeypatch.setattr(kb.httpx, "Client", fake.Client)
    monkeypatch.setattr(kb.time, "sleep", lambda *_: None)
    with pytest.raises(kb.KnowledgeBaseError, match="超时"):
        kb.RemoteEmbeddingFunction("https://example.test/v1", "m", "k")(["a"])
    assert len(fake.calls) == kb.EMBEDDING_MAX_ATTEMPTS
