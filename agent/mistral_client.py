import base64
import hashlib
import json
import os
import threading
import time
from collections import OrderedDict
from typing import Any, Optional

import httpx
from dotenv import load_dotenv

from db import cache_get, cache_set, get_conn

load_dotenv()

MISTRAL_BASE = "https://api.mistral.ai/v1"

# Persistent connection-pooled HTTP client for fast keep-alive requests
_CLIENT_LOCK = threading.Lock()
_SHARED_CLIENT: Optional[httpx.Client] = None

# Fast thread-safe in-memory LRU cache (avoids SQLite/Postgres roundtrips on repeated prompts)
_CACHE_LOCK = threading.Lock()
_MEM_CACHE: OrderedDict[str, dict[str, Any]] = OrderedDict()
_MEM_CACHE_MAX = 512


def _get_client(timeout: float = 15.0) -> httpx.Client:
    global _SHARED_CLIENT
    with _CLIENT_LOCK:
        if _SHARED_CLIENT is None or _SHARED_CLIENT.is_closed:
            _SHARED_CLIENT = httpx.Client(
                timeout=timeout,
                limits=httpx.Limits(max_connections=20, max_keepalive_connections=10),
            )
        return _SHARED_CLIENT


def _mem_get(key: str) -> Optional[dict[str, Any]]:
    with _CACHE_LOCK:
        val = _MEM_CACHE.get(key)
        if val is not None:
            _MEM_CACHE.move_to_end(key)
        return val


def _mem_set(key: str, val: dict[str, Any]) -> None:
    with _CACHE_LOCK:
        _MEM_CACHE[key] = val
        _MEM_CACHE.move_to_end(key)
        if len(_MEM_CACHE) > _MEM_CACHE_MAX:
            _MEM_CACHE.popitem(last=False)


def _api_keys() -> list[str]:
    keys = [
        os.environ.get("MISTRAL_API_KEY", "").strip(),
        os.environ.get("MISTRAL_BACKUP_API_KEY", "").strip(),
    ]
    return [k for k in keys if k]


def _model_chain(primary: Optional[str] = None) -> list[str]:
    p = (primary or os.environ.get("MISTRAL_MODEL", "ministral-14b-2512")).strip()
    fb = os.environ.get("MISTRAL_FALLBACK_MODELS", "ministral-8b-2512,ministral-3b-2512")
    models = [p] + [m.strip() for m in fb.split(",") if m.strip() and m.strip() != p]
    return models


def _ocr_model() -> str:
    return os.environ.get("MISTRAL_OCR_MODEL", "mistral-ocr-latest").strip()


def chat_json(
    messages: list[dict[str, Any]],
    model: Optional[str] = None,
    temperature: float = 0.0,
    timeout: float = 14.0,
    use_cache: bool = True,
) -> dict[str, Any]:
    """Call Mistral chat completions requesting JSON, with in-memory + DB cache & connection pooling."""
    keys = _api_keys()
    if not keys:
        raise RuntimeError("MISTRAL_API_KEY is not configured")

    cache_key = "llm:" + hashlib.sha256(
        json.dumps(messages, ensure_ascii=False, sort_keys=True).encode("utf-8")
    ).hexdigest()[:24]

    if use_cache:
        mem_hit = _mem_get(cache_key)
        if mem_hit is not None:
            return mem_hit
        try:
            conn = get_conn()
            try:
                cached = cache_get(conn, cache_key)
                if cached is not None:
                    _mem_set(cache_key, cached)
                    return cached
            finally:
                conn.close()
        except Exception:
            pass

    last_err: Optional[Exception] = None
    client = _get_client(timeout=timeout)

    for key in keys:
        headers = {
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json",
        }
        for mdl in _model_chain(model):
            payload = {
                "model": mdl,
                "messages": messages,
                "temperature": temperature,
                "response_format": {"type": "json_object"},
            }
            try:
                resp = client.post(f"{MISTRAL_BASE}/chat/completions", headers=headers, json=payload, timeout=timeout)
                if resp.status_code in (401, 403, 429):
                    last_err = RuntimeError(f"{mdl}: HTTP {resp.status_code}")
                    time.sleep(0.1)
                    continue
                resp.raise_for_status()
                data = resp.json()
                content = data["choices"][0]["message"]["content"]
                if isinstance(content, list):
                    content = "".join(part.get("text", "") for part in content if isinstance(part, dict))
                parsed = json.loads(content)
                if use_cache:
                    _mem_set(cache_key, parsed)
                    try:
                        conn = get_conn()
                        try:
                            cache_set(conn, cache_key, parsed)
                        finally:
                            conn.close()
                    except Exception:
                        pass
                return parsed
            except Exception as exc:
                last_err = exc
                continue

    raise last_err or RuntimeError("All Mistral models/keys failed")


def ocr_image(image_bytes: bytes, mime_type: str = "image/png", timeout: float = 30.0) -> str:
    """Extract Vietnamese/English text from a screenshot using Mistral OCR API (625 PPM) with key failover."""
    keys = _api_keys()
    if not keys:
        raise RuntimeError("MISTRAL_API_KEY is not configured")

    b64 = base64.b64encode(image_bytes).decode("ascii")
    data_uri = f"data:{mime_type};base64,{b64}"

    payload = {
        "model": _ocr_model(),
        "document": {
            "type": "image_url",
            "image_url": data_uri,
        },
    }
    last_err: Optional[Exception] = None
    with httpx.Client(timeout=timeout) as client:
        for key in keys:
            headers = {
                "Authorization": f"Bearer {key}",
                "Content-Type": "application/json",
            }
            try:
                resp = client.post(f"{MISTRAL_BASE}/ocr", headers=headers, json=payload)
                if resp.status_code in (401, 403, 429):
                    last_err = RuntimeError(f"OCR HTTP {resp.status_code}")
                    continue
                resp.raise_for_status()
                data = resp.json()
                pages = data.get("pages", [])
                return "\n".join(p.get("markdown", "").strip() for p in pages if p.get("markdown")).strip()
            except Exception as exc:
                last_err = exc
                continue
    raise last_err or RuntimeError("All Mistral OCR keys failed")
