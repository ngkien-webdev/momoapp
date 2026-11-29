import base64
import os

import pytest
from fastapi.testclient import TestClient

JUDGE = {"Authorization": "Basic " + base64.b64encode(b"giamkhao:ghepmanh2026").decode()}
OPS = {"Authorization": "Basic " + base64.b64encode(b"ops-test:ops-secret-123").decode()}


@pytest.fixture()
def client(tmp_path, monkeypatch):
    db_file = tmp_path / "pytest_ghepmanh.db"
    monkeypatch.setenv("DB_PATH", str(db_file))
    monkeypatch.setenv("DATABASE_URL", "")
    monkeypatch.setenv("SKIP_LLM", "1")
    monkeypatch.setenv("SKIP_NETWORK_TOOLS", "1")
    monkeypatch.setenv("JUDGE_USER", "giamkhao")
    monkeypatch.setenv("JUDGE_PASS", "ghepmanh2026")
    monkeypatch.setenv("OPS_USER", "ops-test")
    monkeypatch.setenv("OPS_PASS", "ops-secret-123")
    from app import app

    with TestClient(app) as c:
        yield c


def _post_report(client, text, channel, lost=False):
    return client.post(
        "/api/report",
        json={"text": text, "channel": channel, "lost_money": lost, "adult": True, "consent": True},
    ).json()


def test_presidio_and_evasion_normalization():
    from mask import mask_pii, normalize_evasion

    assert mask_pii("Mã OTP 123456 gửi a@b.com CCCD 012345678901") == "Mã OTP [OTP] gửi [EMAIL] CCCD [CCCD]"
    assert "0912345678" in normalize_evasion("Gọi 0 9 1 2 . 3 4 5 . 6 7 8")
    assert "0912345678" in normalize_evasion("không chín một hai ba bốn năm sáu bảy tám")
    assert "vcb-xacminh-vn.xyz" in normalize_evasion("vào vcb-xacminh-vn [.] xyz")


def test_names_and_addresses_masked_but_scammer_entities_kept():
    from mask import mask_pii

    out = mask_pii("Chuyển cho chị Nguyễn Thị Lan ở số 12 đường Lê Lợi, phường Bến Nghé, STK 190388445566 Techcombank")
    assert "Nguyễn Thị Lan" not in out and "Lê Lợi" not in out
    assert "190388445566" in out and "Techcombank" in out

    out2 = mask_pii("Họ tên: Trần Minh Khoa. Địa chỉ: 45/3 Hoàng Diệu, Quận 4, TP.HCM. SĐT 0987654321")
    assert "Trần Minh Khoa" not in out2 and "Hoàng Diệu" not in out2
    assert "0987654321" in out2

    out3 = mask_pii("Đăng ký tại https://shopee-ctv-vn.xyz/reg, tên miền shopee-ctv-vn.xyz mới tạo")
    assert out3 == "Đăng ký tại https://shopee-ctv-vn.xyz/reg, tên miền shopee-ctv-vn.xyz mới tạo"


def test_langgraph_networkx_rapidfuzz_e2e(client):
    r1 = _post_report(client, "Shipper gọi chuyển 28k vào STK 190388445566 Techcombank hoặc gọi 0912345678", "SMS")
    assert r1["ok"]
    assert r1["trace"]["framework"] == "langgraph"
    assert r1["analysis_mode"]["mode"] == "rules"
    assert r1["warning"]["linked_report_count"] == 0

    r2 = _post_report(client, "Tuyển CTV Zalo 0912 345 678 đăng ký tại https://shopee-ctv-vn.xyz/reg", "Zalo", True)
    assert r2["warning"]["linked_report_count"] == 1
    assert any(ev["kind"] == "cross_report" for ev in r2["warning"]["evidence_items"])

    # Fuzzy-matching domain variant (1-char difference -> RapidFuzz >= 90%)
    r3 = _post_report(
        client, "Xác minh hoàn tiền tại https://shopee-ctv-vnn.xyz/xacminh chuyển STK 9988776655", "Messenger"
    )
    assert r3["ok"]

    ops = client.get("/api/ops/clusters", headers=OPS).json()
    assert ops["role"] == "ops" and ops["scope"] == "real"
    assert ops["stats"]["total_reports"] == 3
    assert ops["stats"]["multi_report_clusters"] == 1
    assert ops["clusters"][0]["report_count"] == 3

    analytics = client.get("/api/analytics/summary").json()
    assert analytics["e1_stats"]["total_reports"] == 3
    assert client.get("/api/stats/public").json()["valid_reports"] == 3


def test_demo_data_never_pollutes_real_stats_or_evidence(client):
    # Seed demo ring as a judge, real stats must stay at zero.
    seeded = client.post("/api/ops/seed-ring", headers=JUDGE).json()
    assert seeded["ok"] and seeded["inserted"] == 8

    real = client.get("/api/ops/clusters", headers=OPS).json()
    assert real["scope"] == "real" and real["stats"]["total_reports"] == 0
    assert client.get("/api/stats/public").json()["valid_reports"] == 0

    demo = client.get("/api/ops/clusters?scope=demo", headers=OPS).json()
    assert demo["stats"]["total_reports"] == 8
    assert demo["stats"]["multi_report_clusters"] >= 1

    # A real report that shares entities with the demo ring must NOT get fake "independent reports".
    r = _post_report(client, "Chuyển phí ship vào STK 190388445566 hoặc gọi 0912345678", "SMS")
    assert r["warning"]["linked_report_count"] == 0
    assert not any(ev["kind"] == "cross_report" for ev in r["warning"]["evidence_items"])

    # Clearing demo data leaves the real report in place.
    assert client.delete("/api/ops/clear-ring", headers=OPS).json()["ok"]
    assert client.get("/api/ops/clusters", headers=OPS).json()["stats"]["total_reports"] == 1


def test_accounts_are_separated(client):
    _post_report(client, "Chuyển phí ship vào STK 190388445566 hoặc gọi 0912345678", "SMS")

    assert client.get("/api/ops/clusters").status_code == 401
    bad = {"Authorization": "Basic " + base64.b64encode(b"giamkhao:wrong").decode()}
    assert client.get("/api/ops/clusters", headers=bad).status_code == 401

    # Judge is forced to demo scope even if it asks for real data.
    judge = client.get("/api/ops/clusters?scope=real", headers=JUDGE).json()
    assert judge["role"] == "judge" and judge["scope"] == "demo"
    assert judge["stats"]["total_reports"] == 0

    ops = client.get("/api/ops/clusters", headers=OPS).json()
    assert ops["stats"]["total_reports"] == 1


def test_ops_account_requires_configured_password(tmp_path, monkeypatch):
    monkeypatch.setenv("DB_PATH", str(tmp_path / "x.db"))
    monkeypatch.setenv("DATABASE_URL", "")
    monkeypatch.setenv("OPS_USER", "ops-test")
    monkeypatch.delenv("OPS_PASS", raising=False)
    from app import app

    with TestClient(app) as c:
        # No default ops password exists: only the judge account can log in.
        assert c.get("/api/ops/clusters", headers=OPS).status_code == 401
        assert c.get("/api/ops/clusters", headers=JUDGE).status_code == 200


def test_e3_server_side_balanced_assignment(client):
    conditions = []
    for _ in range(6):
        s = client.post("/api/e3/start").json()
        assert s["ok"] and s["condition"] in ("none", "generic", "evidence")
        conditions.append(s["condition"])
    # Balanced: each condition exactly twice after 6 sessions.
    assert {c: conditions.count(c) for c in set(conditions)} == {"none": 2, "generic": 2, "evidence": 2}

    sid = client.post("/api/e3/start").json()["session_id"]
    body = {
        "session_id": sid,
        "scenario_id": "S1_shipper",
        "decision": "stop",
        "reaction_ms": 3500,
        "confidence_rating": 4,
    }
    assert client.post("/api/e3/submit", json=body).json()["ok"]
    # Duplicate answers for the same scenario are ignored.
    assert client.post("/api/e3/submit", json=body).json().get("duplicate") is True
    # Unknown sessions are rejected.
    assert client.post("/api/e3/submit", json={**body, "session_id": "e3_unknown"}).status_code == 400

    stats = client.get("/api/e3/stats", headers=OPS).json()
    assert sum(c["n_trials"] for c in stats["conditions"]) == 1


def test_demo_merge_and_health(client):
    h = client.get("/api/health").json()
    assert h["ok"] and "LangGraph" in h["stack"]

    demo = client.post(
        "/api/demo/merge",
        json={
            "messages": [
                "Chuyển phí ship STK 190388445566 gọi 0912345678",
                "Tuyển CTV gọi 0912 345 678 vào shopee-ctv-vn.xyz",
            ]
        },
    ).json()
    assert demo["ok"] and len(demo["shared_entities"]) >= 1
