"""Comprehensive Verification Script for Technical and Graph Fixes."""
import os
import sys
import sqlite3

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from extract import extract_regex
from graph import build_clusters
from db import init_schema, upsert_entity
from agent.tools import _BRAND_KEYWORDS, check_domain_passive, parse_vietqr_emv, search_existing_reports
from agent.embeddings import embed_text


def test_extract_fixes():
    print("Testing extract.py fixes...")
    # Test STK variations
    text1 = "Vui long chuyen vao s.t.k 190388445566 Techcombank hoac stk: 098765432101."
    e1 = extract_regex(text1)
    accts = {v for t, v in e1 if t == "account"}
    assert "190388445566" in accts, f"Failed to extract s.t.k: {accts}"
    assert "098765432101" in accts, f"Failed to extract stk: {accts}"

    # Test phone vs account starting with 84
    text2 = "STK 84123456789 Techcombank, goi 0912345678"
    e2 = extract_regex(text2)
    phones = {v for t, v in e2 if t == "phone"}
    assert "0912345678" in phones, f"Missing real phone: {phones}"
    # 84123456789 is an account, so it shouldn't also be present as phone "0123456789"
    assert "0123456789" not in phones, f"Account starting with 84 leaked as phone: {phones}"
    print("  -> extract.py PASSED!")


def test_graph_fuzzy_edges():
    print("Testing graph.py fuzzy edge serialization...")
    conn = sqlite3.connect(":memory:")
    conn.row_factory = sqlite3.Row
    init_schema(conn)

    # Insert two reports with fuzzy-matching domains
    with conn:
        conn.execute(
            """INSERT INTO reports(id, text_masked, channel, lost_money, is_demo)
               VALUES (1, 'Vao shopee-ctv-vn.xyz/reg', 'SMS', 0, 0),
                      (2, 'Vao shopee-ctv-vnn.xyz/reg', 'Zalo', 1, 0)"""
        )
        e1_id = upsert_entity(conn, "domain", "shopee-ctv-vn.xyz")
        e2_id = upsert_entity(conn, "domain", "shopee-ctv-vnn.xyz")
        conn.execute("INSERT INTO report_entities(report_id, entity_id) VALUES (1, ?), (2, ?)", (e1_id, e2_id))

    res = build_clusters(conn, include_demo=False)
    assert len(res["clusters"]) == 1, f"Expected 1 cluster, got {len(res['clusters'])}"
    assert res["clusters"][0]["report_count"] == 2, "Expected 2 reports linked by fuzzy matching"

    # Verify fuzzy_match edge is in edges payload
    fuzzy_edges = [e for e in res["graph"]["edges"] if e.get("relation") == "fuzzy_match"]
    assert len(fuzzy_edges) >= 1, f"Expected fuzzy_match edge in graph, got: {res['graph']['edges']}"
    assert fuzzy_edges[0]["similarity"] >= 90.0
    print(f"  -> graph.py PASSED! Found fuzzy edge: {fuzzy_edges[0]}")


def test_db_upsert():
    print("Testing db.py upsert_entity resilience...")
    conn = sqlite3.connect(":memory:")
    conn.row_factory = sqlite3.Row
    init_schema(conn)

    id1 = upsert_entity(conn, "phone", "0912345678")
    id2 = upsert_entity(conn, "phone", "0912345678")
    assert id1 == id2, f"Expected duplicate upsert to return same ID: {id1} vs {id2}"
    print("  -> db.py PASSED!")


def test_tools_dedup():
    print("Testing agent/tools.py dedup and brand keywords...")
    # Check no duplicates in brand keywords
    assert len(_BRAND_KEYWORDS) == len(set(_BRAND_KEYWORDS)), "Duplicates found in _BRAND_KEYWORDS"

    # Check search_existing_reports doesn't double-count duplicate entity inputs
    conn = sqlite3.connect(":memory:")
    conn.row_factory = sqlite3.Row
    init_schema(conn)
    with conn:
        conn.execute("INSERT INTO reports(id, text_masked, channel, lost_money, is_demo) VALUES (1, 't', 'SMS', 1, 0)")
        eid = upsert_entity(conn, "phone", "0912345678")
        conn.execute("INSERT INTO report_entities(report_id, entity_id) VALUES (1, ?)", (eid,))

    # Pass duplicated entity in query
    dup_entities = [
        {"type": "phone", "value": "0912345678"},
        {"type": "phone", "value": "0912345678"},
    ]
    search_res = search_existing_reports(conn, dup_entities, demo_scope="real")
    assert search_res["total_linked_reports"] == 1
    assert search_res["linked_lost_money_reports"] == 1, f"Double-counted lost money: {search_res}"
    print("  -> agent/tools.py PASSED!")


def test_vietqr_and_semantic_and_api():
    import json
    os.environ["SKIP_LLM"] = "1"
    os.environ["SKIP_NETWORK_TOOLS"] = "1"

    print("Testing VietQR EMVCo decoder...")
    qr = parse_vietqr_emv("00020101021138540010A00000072701240006970407011019038844550208QRIBFTTA53037045802VN6304ABCD")
    assert qr and qr["bank_name"] == "Techcombank" and qr["account"] == "1903884455", qr
    print("  -> VietQR PASSED!")

    print("Testing semantic clustering...")
    conn = sqlite3.connect(":memory:")
    conn.row_factory = sqlite3.Row
    init_schema(conn)
    v1, _ = embed_text("Tuyen CTV danh gia san pham Shopee hoa hong 300k")
    v2, _ = embed_text("Tuyen CTV danh gia san pham Shopee hoa hong 350k")
    with conn:
        conn.execute(
            "INSERT INTO reports(id, text_masked, channel, scam_type, embedding_json, is_demo) VALUES (1, 'a', 'Zalo', 'tuyen_dung_ctv_nhiem_vu', ?, 0)",
            (json.dumps(v1),),
        )
        conn.execute(
            "INSERT INTO reports(id, text_masked, channel, scam_type, embedding_json, is_demo) VALUES (2, 'b', 'SMS', 'tuyen_dung_ctv_nhiem_vu', ?, 0)",
            (json.dumps(v2),),
        )
    cl = build_clusters(conn)
    sem_edges = [e for e in cl["graph"]["edges"] if e.get("relation") == "semantic_match"]
    assert len(cl["clusters"]) == 1 and len(sem_edges) == 1, cl
    print("  -> Semantic Clustering PASSED!")

    print("Testing /api/check and /api/check/stream SSE...")
    from fastapi.testclient import TestClient
    from app import app
    with TestClient(app) as c:
        r = c.post("/api/check", json={"text": "Chuyen 28k vao STK 190388445566 Techcombank goi 0912345678", "channel": "SMS"})
        assert r.status_code == 200 and r.json()["readonly"] is True
        r_short = c.post("/api/check", json={"text": "190388445566", "channel": "SMS"})
        assert r_short.status_code == 200 and any(e["value"] == "190388445566" for e in r_short.json()["entities"])
        s = c.post("/api/check/stream", json={"text": "Chuyen 28k vao STK 190388445566 Techcombank goi 0912345678", "channel": "SMS"})
        assert s.status_code == 200 and "synthesize_warning" in s.text
    print("  -> /api/check & SSE PASSED!")

    print("Testing leetspeak brand impersonation detection...")
    leet_res = check_domain_passive("https://m0m0-hotro.xyz/login", allow_network=False)
    assert "momo" in leet_res["impersonation_keywords"], leet_res
    leet_res2 = check_domain_passive("https://vietc0mbank-vn.cc", allow_network=False)
    assert "vietcombank" in leet_res2["impersonation_keywords"], leet_res2
    print("  -> Leetspeak lookalike detection PASSED!")


if __name__ == "__main__":
    test_extract_fixes()
    test_graph_fuzzy_edges()
    test_db_upsert()
    test_tools_dedup()
    test_vietqr_and_semantic_and_api()
    print("\nALL TECHNICAL VERIFICATION CHECKS PASSED SUCCESSFULLY!")
