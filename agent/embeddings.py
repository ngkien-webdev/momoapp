"""Text Embeddings: Sentence Transformers (384-dim multilingual) for semantic similarity & pgvector."""
import hashlib
import math
import os
import re
from typing import List

import numpy as np

_ST_MODEL = None
_DIM = 384


def _load_st_model():
    global _ST_MODEL
    if _ST_MODEL is not None:
        return _ST_MODEL
    if os.environ.get("USE_SENTENCE_TRANSFORMERS", "1") != "1":
        return None
    try:
        from sentence_transformers import SentenceTransformer  # type: ignore

        model_name = os.environ.get(
            "EMBEDDING_MODEL", "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
        )
        _ST_MODEL = SentenceTransformer(model_name)
        return _ST_MODEL
    except Exception:
        return None


def _hash_ngram_embedding(text: str, dim: int = _DIM) -> List[float]:
    """Lightweight deterministic char 3-gram hashing vector fallback (384-dim, unit-normalized)."""
    vec = np.zeros(dim, dtype=np.float32)
    clean = re.sub(r"\s+", " ", text.lower()).strip()
    if len(clean) < 3:
        return vec.tolist()
    for i in range(len(clean) - 2):
        gram = clean[i : i + 3].encode("utf-8")
        h = int(hashlib.md5(gram).hexdigest()[:8], 16)
        vec[h % dim] += 1.0
    norm = float(np.linalg.norm(vec))
    if norm > 0:
        vec /= norm
    return vec.tolist()


def embed_text(text: str) -> tuple[List[float], str]:
    """Return (384-dim normalized vector, backend_name)."""
    model = _load_st_model()
    if model is not None:
        v = model.encode(text, normalize_embeddings=True)
        return v.tolist(), "sentence_transformers"
    return _hash_ngram_embedding(text), "char_ngram_fallback"


def cosine_similarity(a: List[float], b: List[float]) -> float:
    va = np.asarray(a, dtype=np.float32)
    vb = np.asarray(b, dtype=np.float32)
    denom = float(np.linalg.norm(va) * np.linalg.norm(vb))
    if denom == 0.0:
        return 0.0
    return float(np.dot(va, vb) / denom)
