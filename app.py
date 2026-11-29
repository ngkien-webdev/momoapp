import csv
import hashlib
import io
import json
import os
import random
import re
import secrets
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
from datetime import date
from typing import Literal, Optional

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, HTTPException, Request, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, PlainTextResponse, StreamingResponse
from fastapi.security import HTTPBasic, HTTPBasicCredentials
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from agent.embeddings import embed_text
from agent.investigator import investigate_message, investigate_message_stream
from agent.ocr_service import extract_text_from_image
from db import get_conn, is_postgres, link_report_entity, upsert_entity
from graph import build_clusters
from mask import mask_pii

load_dotenv()

if os.environ.get("SENTRY_DSN"):
    import sentry_sdk

    sentry_sdk.init(dsn=os.environ["SENTRY_DSN"], traces_sample_rate=0.2)

# Backward-compatible alias for existing tests
mask = mask_pii

app = FastAPI(
    title="Ghép Mảnh API",
    version="1.1.0",
    description="AI Investigator (LangGraph + Mistral AI + NetworkX + RapidFuzz + Presidio) chống lừa đảo — MoMo Tech Contest 2026",
)

# CORS: set CORS_ORIGINS="https://your-app.vercel.app,http://localhost:3000" in production.
# Authentication uses the Authorization header (no cookies), so credentials mode is not needed.
_origins = [o.strip() for o in os.environ.get("CORS_ORIGINS", "*").split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=_origins or ["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)
security = HTTPBasic()

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
STATIC_DIR = os.path.join(BASE_DIR, "static")
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")

DEMO_PREFIX = "[DEMO-RING]"
E3_CONDITIONS = ("none", "generic", "evidence")

# --------------------------------------------------------------------------------------
# Rate limiting
# --------------------------------------------------------------------------------------
_RATE_BUCKETS: dict[str, list[float]] = defaultdict(list)
_RATE_LIMIT_MAX = 30  # requests per IP
_RATE_LIMIT_WIN = 60  # seconds


def _check_rate_limit(request: Request) -> None:
    ip = request.client.host if request.client else "local"
    now = time.time()
    bucket = [t for t in _RATE_BUCKETS[ip] if now - t < _RATE_LIMIT_WIN]
    if len(bucket) >= _RATE_LIMIT_MAX:
        raise HTTPException(status_code=429, detail="Quá nhiều yêu cầu, vui lòng thử lại sau 1 phút.")
    bucket.append(now)
    _RATE_BUCKETS[ip] = bucket


# Global LLM budget: Mistral free-tier limits are tight, so once the budget for the current
# minute is used up we transparently fall back to rule-based analysis and tell the user.
_LLM_CALLS: list[float] = []


def _llm_budget_ok() -> bool:
    budget = int(os.environ.get("LLM_BUDGET_PER_MIN", "10"))
    now = time.time()
    _LLM_CALLS[:] = [t for t in _LLM_CALLS if now - t < 60]
    if len(_LLM_CALLS) >= budget:
        return False
    _LLM_CALLS.append(now)
    return True


def _llm_decision() -> tuple[bool, str]:
    """Return (use_llm, reason). Reason is 'ok' when the LLM will be used."""
    if not (os.environ.get("MISTRAL_API_KEY") or os.environ.get("MISTRAL_BACKUP_API_KEY")):
        return False, "no_key"
    if os.environ.get("SKIP_LLM") == "1":
        return False, "disabled"
    if not _llm_budget_ok():
        return False, "budget"
    return True, "ok"


def _analysis_mode(use_llm: bool, reason: str, trace: dict) -> dict:
    if trace.get("llm_used"):
        return {"mode": "ai", "reason": "ok"}
    return {"mode": "rules", "reason": "llm_error" if use_llm else reason}


# --------------------------------------------------------------------------------------
# Accounts: judge (demo data only) vs ops (real data)
# --------------------------------------------------------------------------------------
def _credential_table() -> list[tuple[str, str, str]]:
    table: list[tuple[str, str, str]] = []
    ops_user = os.environ.get("OPS_USER", "").strip()
    ops_pass = os.environ.get("OPS_PASS", "")
    # The ops account only exists when its password is explicitly configured (no default).
    if ops_user and ops_pass:
        table.append((ops_user, ops_pass, "ops"))
    judge_user = os.environ.get("JUDGE_USER", "giamkhao").strip()
    judge_pass = os.environ.get("JUDGE_PASS", "ghepmanh2026")
    table.append((judge_user, judge_pass, "judge"))
    return table


def _verify_ops(credentials: HTTPBasicCredentials = Depends(security)) -> str:
    """Return the role ('ops' or 'judge') of the authenticated account."""
    for user, pw, role in _credential_table():
        ok_u = secrets.compare_digest(credentials.username.encode(), user.encode())
        ok_p = secrets.compare_digest(credentials.password.encode(), pw.encode())
        if ok_u and ok_p:
            return role
    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Cần đăng nhập tài khoản vận hành.",
        headers={"WWW-Authenticate": "Basic"},
    )


def _resolve_scope(role: str, requested: str) -> str:
    """Judges only ever see demo data; ops sees real data unless it asks for demo."""
    if role == "judge":
        return "demo"
    return "demo" if requested == "demo" else "real"


def _scope_sql(scope: str) -> str:
    return "is_demo = 1" if scope == "demo" else "is_demo = 0"


# --------------------------------------------------------------------------------------
# Schemas
# --------------------------------------------------------------------------------------
class Report(BaseModel):
    text: str = Field(min_length=10, max_length=5000)
    channel: Literal["SMS", "Zalo", "Messenger", "Cuộc gọi", "Khác"]
    received_on: Optional[date] = None
    lost_money: Optional[bool] = None
    source_type: Literal["text", "image_ocr"] = "text"
    adult: bool
    consent: bool


class CheckRequest(BaseModel):
    text: str = Field(min_length=6, max_length=5000)
    channel: Literal["SMS", "Zalo", "Messenger", "Cuộc gọi", "Khác"] = "SMS"


def _reporter_hash(request: Request) -> str:
    ip = request.client.host if request.client else "local"
    ua = request.headers.get("user-agent", "")
    return hashlib.sha256(f"{ip}|{ua}".encode("utf-8")).hexdigest()[:16]


class DemoMergeRequest(BaseModel):
    messages: list[str] = Field(min_length=2, max_length=5)


class E3Submission(BaseModel):
    session_id: str = Field(min_length=4, max_length=64)
    # Ignored: the condition is fixed server-side when the session starts (/api/e3/start).
    condition: Optional[Literal["none", "generic", "evidence"]] = None
    scenario_id: str = Field(min_length=1, max_length=32)
    decision: Literal["stop", "transfer"]
    reaction_ms: int = Field(ge=100, le=600000)
    confidence_rating: Optional[int] = Field(default=None, ge=1, le=5)


def _insert_report(
    conn,
    *,
    masked: str,
    result: dict,
    channel: str,
    received_on: Optional[str],
    lost_money: Optional[int],
    source_type: str,
    is_demo: int,
    source_method: str = "agent",
    reporter_hash: Optional[str] = None,
) -> int:
    warn = result["warning"]
    text_hash = hashlib.sha256(masked.encode("utf-8")).hexdigest()[:16]
    try:
        emb_vec, _ = embed_text(result.get("text_normalized") or masked)
        embedding_json = json.dumps(emb_vec)
    except Exception:
        embedding_json = None
    with conn:
        cur = conn.execute(
            """INSERT INTO reports(
                   text_masked, text_normalized, text_hash, channel,
                   received_on, lost_money, source_type,
                   scam_type, risk_level, confidence, warning_json, agent_trace_json,
                   embedding_json, reporter_hash, is_demo
               ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                masked,
                result["text_normalized"],
                text_hash,
                channel,
                received_on,
                lost_money,
                source_type,
                warn["scam_type"],
                warn["risk_level"],
                warn["confidence"],
                json.dumps(warn, ensure_ascii=False),
                json.dumps(result["trace"], ensure_ascii=False),
                embedding_json,
                reporter_hash,
                is_demo,
            ),
        )
        report_id = int(cur.lastrowid)
        for ent in result["entities"]:
            enrich = result["entity_enrichments"].get((ent["type"], ent["value"]))
            eid = upsert_entity(
                conn,
                etype=ent["type"],
                value_norm=ent["value"],
                value_raw=ent.get("raw_span", ent["value"]),
                enrichment=enrich,
            )
            link_report_entity(
                conn,
                report_id=report_id,
                entity_id=eid,
                confidence=warn["confidence"],
                source_method=ent.get("source", source_method),
            )
    return report_id


def _migrate_demo_flags() -> None:
    """Older builds seeded demo rows without is_demo=1; flag them so they never pollute real stats."""
    try:
        conn = get_conn()
        try:
            with conn:
                conn.execute(
                    "UPDATE reports SET is_demo = 1 WHERE text_masked LIKE ? AND is_demo = 0",
                    (DEMO_PREFIX + "%",),
                )
        finally:
            conn.close()
    except Exception:
        pass


def _prewarm_nlp() -> None:
    """Warm up Presidio & Underthesea NER in background so the first request has zero cold-start lag."""
    try:
        mask_pii("Kiểm tra khởi động hệ thống 0912345678")
    except Exception:
        pass


@asynccontextmanager
async def _lifespan(_app: FastAPI):
    _migrate_demo_flags()
    import threading

    threading.Thread(target=_prewarm_nlp, daemon=True).start()
    yield


app.router.lifespan_context = _lifespan


# --------------------------------------------------------------------------------------
# Public endpoints
# --------------------------------------------------------------------------------------
@app.post("/api/report")
def submit_report(r: Report, request: Request):
    _check_rate_limit(request)
    if not (r.adult and r.consent):
        return {"ok": False, "error": "Cần xác nhận từ 18 tuổi và đồng ý."}

    masked = mask_pii(r.text.strip())

    conn = get_conn()
    try:
        use_llm, reason = _llm_decision()
        allow_net = os.environ.get("SKIP_NETWORK_TOOLS") != "1"

        result = investigate_message(
            text_masked=masked,
            conn=conn,
            use_llm=use_llm,
            allow_network_tools=allow_net,
            demo_scope="real",
        )
        report_id = _insert_report(
            conn,
            masked=masked,
            result=result,
            channel=r.channel,
            received_on=r.received_on.isoformat() if r.received_on else None,
            lost_money=None if r.lost_money is None else int(r.lost_money),
            source_type=r.source_type,
            is_demo=0,
            reporter_hash=_reporter_hash(request),
        )
        return {
            "ok": True,
            "report_id": report_id,
            "text_masked": masked,
            "entities": result["entities"],
            "warning": result["warning"],
            "graph_match": result["graph_match"],
            "trace": result["trace"],
            "analysis_mode": _analysis_mode(use_llm, reason, result["trace"]),
        }
    finally:
        conn.close()


@app.post("/api/check")
def check_message_readonly(req: CheckRequest, request: Request):
    """Read-only quick check: analyzes message & checks existing scam rings without saving to DB."""
    _check_rate_limit(request)
    raw_stripped = req.text.strip()
    is_bare_lookup = bool(re.fullmatch(r"[\d\s.\-]{6,20}", raw_stripped))
    masked = raw_stripped if is_bare_lookup else mask_pii(raw_stripped)
    conn = get_conn()
    try:
        use_llm, reason = _llm_decision()
        allow_net = os.environ.get("SKIP_NETWORK_TOOLS") != "1"
        result = investigate_message(
            text_masked=masked,
            conn=conn,
            use_llm=use_llm,
            allow_network_tools=allow_net,
            demo_scope="real",
        )
        return {
            "ok": True,
            "readonly": True,
            "text_masked": masked,
            "entities": result["entities"],
            "warning": result["warning"],
            "graph_match": result["graph_match"],
            "trace": result["trace"],
            "analysis_mode": _analysis_mode(use_llm, reason, result["trace"]),
        }
    finally:
        conn.close()


@app.post("/api/check/stream")
def check_message_stream(req: CheckRequest, request: Request):
    """SSE streaming endpoint for real-time LangGraph step progress during read-only check."""
    _check_rate_limit(request)
    raw_stripped = req.text.strip()
    is_bare_lookup = bool(re.fullmatch(r"[\d\s.\-]{6,20}", raw_stripped))
    masked = raw_stripped if is_bare_lookup else mask_pii(raw_stripped)
    use_llm, reason = _llm_decision()
    allow_net = os.environ.get("SKIP_NETWORK_TOOLS") != "1"

    def _event_gen():
        conn = get_conn()
        try:
            for kind, payload in investigate_message_stream(
                text_masked=masked,
                conn=conn,
                use_llm=use_llm,
                allow_network_tools=allow_net,
                demo_scope="real",
            ):
                if kind == "node":
                    yield f"data: {json.dumps({'type': 'node', 'node': payload})}\n\n"
                elif kind == "result":
                    res_body = {
                        "type": "result",
                        "data": {
                            "ok": True,
                            "readonly": True,
                            "text_masked": masked,
                            "entities": payload["entities"],
                            "warning": payload["warning"],
                            "graph_match": payload["graph_match"],
                            "trace": payload["trace"],
                            "analysis_mode": _analysis_mode(use_llm, reason, payload["trace"]),
                        },
                    }
                    yield f"data: {json.dumps(res_body, ensure_ascii=False)}\n\n"
        finally:
            conn.close()

    return StreamingResponse(_event_gen(), media_type="text/event-stream")


@app.get("/api/stats/public")
def public_stats():
    """Aggregate counter for the volunteer page (no PII, real reports only)."""
    conn = get_conn()
    try:
        row = conn.execute("SELECT COUNT(*) AS cnt FROM reports WHERE is_demo = 0").fetchone()
        return {"valid_reports": int(row["cnt"]) if row else 0, "target": 100}
    finally:
        conn.close()


@app.post("/api/ocr")
async def ocr_screenshot(request: Request, file: UploadFile = File(...)):
    _check_rate_limit(request)
    if file.content_type not in ("image/png", "image/jpeg", "image/webp"):
        raise HTTPException(status_code=400, detail="Chỉ hỗ trợ ảnh PNG, JPG hoặc WEBP.")
    data = await file.read()
    if len(data) > 5 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Ảnh tối đa 5MB.")
    try:
        raw_text, engine = extract_text_from_image(data, mime_type=file.content_type)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Không thể đọc ảnh (OCR): {str(exc)[:120]}")
    if not raw_text:
        return {"ok": False, "error": "Không tìm thấy chữ trong ảnh."}
    return {"ok": True, "text": mask_pii(raw_text), "engine": engine}


@app.post("/api/demo/merge")
def demo_merge(req: DemoMergeRequest, request: Request):
    """Run 3-pane demo: investigate each message independently, then reveal shared entities linking them."""
    _check_rate_limit(request)
    allow_net = os.environ.get("SKIP_NETWORK_TOOLS") != "1"

    per_msg = []
    ent_to_msgs: dict[tuple[str, str], list[int]] = defaultdict(list)
    llm_used_count = 0

    def _scan_one(item: tuple[int, str]) -> dict:
        idx, raw = item
        masked = mask_pii(raw.strip())
        use_llm, _reason = _llm_decision()
        res = investigate_message(
            text_masked=masked,
            conn=None,
            use_llm=use_llm,
            allow_network_tools=allow_net,
        )
        return {
            "index": idx,
            "text_masked": masked,
            "res": res,
        }

    with ThreadPoolExecutor(max_workers=min(5, len(req.messages))) as pool:
        scanned = list(pool.map(_scan_one, enumerate(req.messages, start=1)))

    for item in scanned:
        idx = item["index"]
        masked = item["text_masked"]
        res = item["res"]
        if res["trace"].get("llm_used"):
            llm_used_count += 1
        per_msg.append(
            {
                "index": idx,
                "text_masked": masked,
                "entities": res["entities"],
                "scam_type": res["warning"]["scam_type"],
                "explanation_vi": res["warning"]["explanation_vi"],
                "elapsed_ms": res["trace"].get("elapsed_ms"),
            }
        )
        for e in res["entities"]:
            ent_to_msgs[(e["type"], e["value"])].append(idx)

    shared = []
    nodes = []
    edges = []
    seen_e = set()

    for m in per_msg:
        mid = f"m_{m['index']}"
        nodes.append({"id": mid, "label": f"Người #{m['index']}", "group": "report", "title": m["text_masked"]})
        for e in m["entities"]:
            key = (e["type"], e["value"])
            eid = f"e_{e['type']}_{e['value']}"
            is_shared = len(set(ent_to_msgs[key])) >= 2
            if eid not in seen_e:
                seen_e.add(eid)
                nodes.append(
                    {
                        "id": eid,
                        "label": f"{e['type'].upper()}\n{e['value']}",
                        "group": "shared" if is_shared else f"entity_{e['type']}",
                        "shared": is_shared,
                    }
                )
                if is_shared:
                    shared.append(
                        {
                            "type": e["type"],
                            "value": e["value"],
                            "messages": sorted(set(ent_to_msgs[key])),
                        }
                    )
            edges.append({"from": mid, "to": eid})

    return {
        "ok": True,
        "messages": per_msg,
        "shared_entities": shared,
        "graph": {"nodes": nodes, "edges": edges},
        "analysis_mode": {
            "mode": "ai" if llm_used_count == len(per_msg) else "rules",
            "llm_calls": llm_used_count,
        },
    }


# --------------------------------------------------------------------------------------
# Ops / judge endpoints
# --------------------------------------------------------------------------------------
@app.get("/api/ops/clusters")
def ops_clusters(scope: Literal["real", "demo"] = "real", role: str = Depends(_verify_ops)):
    sc = _resolve_scope(role, scope)
    conn = get_conn()
    try:
        data = build_clusters(conn, only_demo=(sc == "demo"))
        data["role"] = role
        data["scope"] = sc
        return data
    finally:
        conn.close()


_DEMO_RING_REPORTS = [
    ("SMS", False, f"{DEMO_PREFIX} Em giao đơn hàng Shopee ở cổng mà gọi không nghe máy. Anh/chị chuyển tạm 28.000đ phí ship vào STK 190388445566 Techcombank rồi nhắn Zalo 0912.345.678 nhé."),
    ("Zalo", True, f"{DEMO_PREFIX} Tuyển CTV đánh giá sản phẩm tại nhà thu nhập 300k/ngày. Đăng ký tại https://shopee-ctv-vn.xyz/reg hoặc liên hệ Zalo 0912 345 678 để nhận đơn."),
    ("Messenger", True, f"{DEMO_PREFIX} Tài khoản của bạn bị tạm giữ hoàn tiền 1.500.000đ. Xác minh tại shopee-ctv-vn.xyz/xacminh và nộp phí kích hoạt vào STK 190388445566 Techcombank."),
    ("Zalo", False, f"{DEMO_PREFIX} Nhiệm vụ CTV VIP hoa hồng 20%. Đăng nhập shopee-ctv-vnn [.] xyz và chuyển cọc s.t.k 088192837465 MBBank, hỗ trợ Telegram @hotro_ctv88."),
    ("Cuộc gọi", True, f"{DEMO_PREFIX} Gọi từ số 0987654321 tự xưng CSKH yêu cầu chuyển 450.000đ phí mở khóa hệ thống vào STK 088192837465 MBBank."),
    ("SMS", False, f"{DEMO_PREFIX} Chúc mừng bạn nhận quà tri ân khách hàng. Liên hệ Telegram @hotro_ctv88 hoặc gọi 0987.654.321 để nhận thưởng."),
    ("SMS", False, f"{DEMO_PREFIX} Vietcombank thông báo tài khoản bị tạm khóa. Xác minh ngay tại http://vcb-xacminh-vn.xyz/login và nhập mã OTP 482910."),
    ("Zalo", True, f"{DEMO_PREFIX} Nhân viên hỗ trợ mở khóa ngân hàng hướng dẫn vào vcb-xacminh-vn.xyz/verify và gọi số 0909112233."),
]


@app.post("/api/ops/seed-ring")
def ops_seed_ring(_role: str = Depends(_verify_ops)):
    """Seed an 8-victim multi-channel scam syndicate (is_demo=1, never mixed with real statistics)."""
    conn = get_conn()
    try:
        existing = conn.execute(
            "SELECT COUNT(*) AS cnt FROM reports WHERE is_demo = 1"
        ).fetchone()
        if existing and existing["cnt"] > 0:
            return {"ok": True, "inserted": 0, "message": "Đường dây mẫu đã có sẵn trong hệ thống."}

        inserted = 0
        for channel, lost_money, raw_text in _DEMO_RING_REPORTS:
            masked = mask_pii(raw_text)
            result = investigate_message(
                text_masked=masked,
                conn=conn,
                use_llm=False,
                allow_network_tools=False,
                demo_scope="demo",
            )
            _insert_report(
                conn,
                masked=masked,
                result=result,
                channel=channel,
                received_on=date.today().isoformat(),
                lost_money=int(lost_money),
                source_type="text",
                is_demo=1,
                source_method="demo_seed",
            )
            inserted += 1
        return {"ok": True, "inserted": inserted, "message": f"Đã nạp {inserted} báo cáo của 2 đường dây mẫu."}
    finally:
        conn.close()


@app.delete("/api/ops/clear-ring")
def ops_clear_ring(_role: str = Depends(_verify_ops)):
    """Remove only demo records (is_demo=1); real volunteer reports are never touched."""
    conn = get_conn()
    try:
        with conn:
            conn.execute("DELETE FROM reports WHERE is_demo = 1")
            conn.execute(
                "DELETE FROM entities WHERE id NOT IN (SELECT entity_id FROM report_entities)"
            )
        return {"ok": True, "message": "Đã xóa dữ liệu đường dây mẫu."}
    finally:
        conn.close()


@app.delete("/api/ops/reports/{report_id}")
def ops_delete_report(report_id: int, role: str = Depends(_verify_ops)):
    """Moderation endpoint: allow ops to delete a spam/false-positive report and orphan entities."""
    if role != "ops":
        raise HTTPException(status_code=403, detail="Chỉ tài khoản Đội vận hành mới có quyền kiểm duyệt báo cáo.")
    conn = get_conn()
    try:
        row = conn.execute("SELECT id, is_demo FROM reports WHERE id = ?", (report_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Không tìm thấy báo cáo.")
        with conn:
            conn.execute("DELETE FROM reports WHERE id = ?", (report_id,))
            conn.execute("DELETE FROM entities WHERE id NOT IN (SELECT entity_id FROM report_entities)")
        return {"ok": True, "deleted_id": report_id}
    finally:
        conn.close()


@app.get("/api/ops/export")
def ops_export(
    format: Literal["json", "csv"] = "csv",
    scope: Literal["real", "demo"] = "real",
    role: str = Depends(_verify_ops),
):
    sc = _resolve_scope(role, scope)
    conn = get_conn()
    try:
        data = build_clusters(conn, only_demo=(sc == "demo"))
        rows = []
        for c in data["clusters"]:
            for e in c["all_entities"]:
                rows.append(
                    {
                        "cluster_id": c["cluster_id"],
                        "entity_type": e["type"],
                        "entity_value": e["value"],
                        "report_count": e["report_count"],
                        "cluster_reports": c["report_count"],
                        "channels": "|".join(c["channels"]),
                        "lost_money_reports": c["lost_money_count"],
                        "confidence": c["confidence"],
                    }
                )
        if format == "json":
            return {"count": len(rows), "scope": sc, "entities": rows}

        buf = io.StringIO()
        fieldnames = [
            "cluster_id", "entity_type", "entity_value", "report_count",
            "cluster_reports", "channels", "lost_money_reports", "confidence",
        ]
        writer = csv.DictWriter(buf, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)
        return PlainTextResponse(
            content=buf.getvalue(),
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": "attachment; filename=ghep-manh-entities.csv"},
        )
    finally:
        conn.close()


# --------------------------------------------------------------------------------------
# E3 experiment: condition is assigned server-side, balanced across conditions
# --------------------------------------------------------------------------------------
@app.post("/api/e3/start")
def e3_start(request: Request):
    _check_rate_limit(request)
    conn = get_conn()
    try:
        counts = {c: 0 for c in E3_CONDITIONS}
        for r in conn.execute(
            "SELECT condition, COUNT(*) AS n FROM e3_sessions GROUP BY condition"
        ).fetchall():
            if r["condition"] in counts:
                counts[r["condition"]] = int(r["n"])
        lowest = min(counts.values())
        condition = random.choice([c for c, n in counts.items() if n == lowest])
        session_id = "e3_" + secrets.token_hex(6)
        with conn:
            conn.execute(
                "INSERT INTO e3_sessions(session_id, condition) VALUES (?, ?)",
                (session_id, condition),
            )
        return {"ok": True, "session_id": session_id, "condition": condition}
    finally:
        conn.close()


@app.post("/api/e3/submit")
def submit_e3(sub: E3Submission, request: Request):
    _check_rate_limit(request)
    conn = get_conn()
    try:
        sess = conn.execute(
            "SELECT condition FROM e3_sessions WHERE session_id = ?", (sub.session_id,)
        ).fetchone()
        if not sess:
            raise HTTPException(status_code=400, detail="Phiên khảo sát không hợp lệ. Hãy tải lại trang.")
        dup = conn.execute(
            "SELECT id FROM e3_responses WHERE session_id = ? AND scenario_id = ?",
            (sub.session_id, sub.scenario_id),
        ).fetchone()
        if dup:
            return {"ok": True, "duplicate": True}
        with conn:
            conn.execute(
                """INSERT INTO e3_responses(session_id, condition, scenario_id, decision, reaction_ms, confidence_rating)
                   VALUES (?, ?, ?, ?, ?, ?)""",
                (
                    sub.session_id,
                    sess["condition"],
                    sub.scenario_id,
                    sub.decision,
                    sub.reaction_ms,
                    sub.confidence_rating,
                ),
            )
        return {"ok": True}
    finally:
        conn.close()


@app.get("/api/e3/stats")
def e3_stats(_role: str = Depends(_verify_ops)):
    conn = get_conn()
    try:
        rows = conn.execute(
            """SELECT condition,
                      COUNT(*) AS n_trials,
                      COUNT(DISTINCT session_id) AS n_participants,
                      SUM(CASE WHEN decision = 'stop' THEN 1 ELSE 0 END) AS n_stop,
                      ROUND(AVG(reaction_ms), 0) AS avg_reaction_ms
               FROM e3_responses
               GROUP BY condition"""
        ).fetchall()
        out = []
        for r in rows:
            d = dict(r)
            d["stop_rate"] = round(100.0 * d["n_stop"] / d["n_trials"], 1) if d["n_trials"] else 0.0
            out.append(d)
        return {"conditions": out}
    finally:
        conn.close()


@app.get("/api/analytics/summary")
def analytics_summary(scope: Literal["real", "demo"] = "real"):
    """Aggregate statistics for charts (no PII). Scope keeps demo and real data separate."""
    conn = get_conn()
    try:
        cluster_data = build_clusters(conn, only_demo=(scope == "demo"))
        cond = _scope_sql(scope)
        ch_rows = conn.execute(
            f"SELECT channel, COUNT(*) AS count FROM reports WHERE {cond} GROUP BY channel ORDER BY count DESC"
        ).fetchall()
        risk_rows = conn.execute(
            f"SELECT COALESCE(risk_level, 'unknown') AS risk_level, COUNT(*) AS count FROM reports WHERE {cond} GROUP BY risk_level"
        ).fetchall()
        e3_rows = conn.execute(
            """SELECT condition, COUNT(*) AS n_trials,
                      SUM(CASE WHEN decision = 'stop' THEN 1 ELSE 0 END) AS n_stop,
                      ROUND(AVG(reaction_ms), 0) AS avg_reaction_ms
               FROM e3_responses GROUP BY condition"""
        ).fetchall()
        e3 = []
        for r in e3_rows:
            d = dict(r)
            d["stop_rate"] = round(100.0 * d["n_stop"] / d["n_trials"], 1) if d["n_trials"] else 0.0
            e3.append(d)
        return {
            "scope": scope,
            "e1_stats": cluster_data["stats"],
            "by_channel": [dict(r) for r in ch_rows],
            "by_risk": [dict(r) for r in risk_rows],
            "e3": e3,
        }
    finally:
        conn.close()


@app.get("/api/health")
def health():
    return {
        "ok": True,
        "service": "ghep-manh",
        "db_backend": "postgres" if is_postgres() else "sqlite",
        "stack": ["LangGraph", "Mistral", "NetworkX", "RapidFuzz", "Presidio", "Underthesea"],
    }


@app.get("/")
def page_index():
    return FileResponse(os.path.join(STATIC_DIR, "index.html"))


@app.get("/demo")
def page_demo():
    return FileResponse(os.path.join(STATIC_DIR, "demo.html"))


@app.get("/ops")
def page_ops():
    return FileResponse(os.path.join(STATIC_DIR, "ops.html"))


@app.get("/e3")
def page_e3():
    return FileResponse(os.path.join(STATIC_DIR, "e3.html"))
