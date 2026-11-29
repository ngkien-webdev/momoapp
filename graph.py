"""Graph Processing & Entity Resolution using NetworkX + RapidFuzz."""
import json
import sqlite3
from collections import defaultdict
from typing import Any

import networkx as nx
from rapidfuzz import fuzz

from agent.embeddings import cosine_similarity


def build_clusters(
    conn: sqlite3.Connection, include_demo: bool = False, only_demo: bool = False
) -> dict[str, Any]:
    """Build scam ring clusters using NetworkX connected components + RapidFuzz fuzzy entity matching.

    Scope: real data only (default), demo data only (only_demo=True), or both (include_demo=True).
    """
    if only_demo:
        where = "WHERE is_demo = 1"
    elif include_demo:
        where = ""
    else:
        where = "WHERE is_demo = 0"
    reports = {
        r["id"]: dict(r)
        for r in conn.execute(
            f"""SELECT id, created, text_masked, channel, received_on, lost_money,
                       scam_type, risk_level, confidence, embedding_json
                FROM reports {where} ORDER BY id ASC"""
        ).fetchall()
    }
    if not reports:
        return {
            "clusters": [],
            "graph": {"nodes": [], "edges": []},
            "stats": {
                "total_reports": 0,
                "total_entities": 0,
                "total_clusters": 0,
                "multi_report_clusters": 0,
                "pct_multi_report_clusters": 0.0,
                "reports_linked_to_ring": 0,
                "pct_reports_linked": 0.0,
            },
        }

    report_ids = set(reports.keys())
    entities = {
        e["id"]: dict(e)
        for e in conn.execute("SELECT id, type, value_norm, value_raw, enrichment_json FROM entities").fetchall()
    }

    links = conn.execute("SELECT report_id, entity_id FROM report_entities").fetchall()
    rep_to_ents: dict[int, list[int]] = defaultdict(list)
    ent_to_reps: dict[int, list[int]] = defaultdict(list)

    G = nx.Graph()
    for rid, r in reports.items():
        G.add_node(f"r_{rid}", kind="report", report_id=rid, channel=r["channel"])

    for row in links:
        rid, eid = row["report_id"], row["entity_id"]
        if rid in report_ids and eid in entities:
            rep_to_ents[rid].append(eid)
            ent_to_reps[eid].append(rid)
            e = entities[eid]
            G.add_node(f"e_{eid}", kind="entity", entity_id=eid, etype=e["type"], value=e["value_norm"])
            G.add_edge(f"r_{rid}", f"e_{eid}", relation="mentions")

    # RapidFuzz fuzzy matching for obfuscated domains & social handles (similarity >= 90%)
    fuzzy_eids = [
        eid
        for eid, e in entities.items()
        if e["type"] in ("domain", "social") and len(e["value_norm"]) >= 7 and eid in ent_to_reps
    ]
    for i in range(len(fuzzy_eids)):
        for j in range(i + 1, len(fuzzy_eids)):
            e1, e2 = entities[fuzzy_eids[i]], entities[fuzzy_eids[j]]
            if e1["type"] == e2["type"]:
                v1, v2 = e1["value_norm"], e2["value_norm"]
                max_len = max(len(v1), len(v2))
                # Fast length-difference bound: fuzz.ratio cannot reach 90% if lengths differ > 12%
                if abs(len(v1) - len(v2)) > max_len * 0.12:
                    continue
                sim = fuzz.ratio(v1, v2)
                if sim >= 90.0:
                    G.add_edge(f"e_{e1['id']}", f"e_{e2['id']}", relation="fuzzy_match", similarity=round(sim, 1))

    # Semantic similarity edges between reports with matching scam_type & >= 88% vector similarity
    rep_vecs: dict[int, list[float]] = {}
    for rid, r in reports.items():
        raw_emb = r.get("embedding_json")
        if raw_emb:
            try:
                vec = json.loads(raw_emb) if isinstance(raw_emb, str) else raw_emb
                if isinstance(vec, list) and len(vec) > 0:
                    rep_vecs[rid] = vec
            except Exception:
                pass
    vec_rids = sorted(rep_vecs.keys())
    for i in range(len(vec_rids)):
        for j in range(i + 1, len(vec_rids)):
            r1, r2 = vec_rids[i], vec_rids[j]
            st1 = reports[r1].get("scam_type") or ""
            st2 = reports[r2].get("scam_type") or ""
            if st1 and st1 == st2 and st1 not in ("khong_ro_hoac_binh_thuong", "khac_nghi_ngo"):
                sim = cosine_similarity(rep_vecs[r1], rep_vecs[r2])
                if sim >= 0.88:
                    G.add_edge(
                        f"r_{r1}",
                        f"r_{r2}",
                        relation="semantic_match",
                        similarity=round(sim * 100, 1),
                    )

    centrality = nx.degree_centrality(G) if len(G) > 1 else {}

    clusters = []
    nodes = []
    edges = []
    seen_ent_nodes = set()
    seen_fuzzy_edges = set()

    # Extract connected components from NetworkX graph
    raw_comps = []
    for comp in nx.connected_components(G):
        rids = sorted(G.nodes[n]["report_id"] for n in comp if G.nodes[n].get("kind") == "report")
        if rids:
            raw_comps.append(rids)

    raw_comps.sort(key=lambda rids: (-len(rids), rids[0]))

    for idx, rids in enumerate(raw_comps, start=1):
        cid = f"C-{idx:03d}"
        channels = sorted({reports[r]["channel"] for r in rids})
        lost_money = sum(1 for r in rids if reports[r]["lost_money"] == 1)
        scam_types = sorted({reports[r]["scam_type"] or "khac_nghi_ngo" for r in rids})

        ent_counts: dict[int, int] = defaultdict(int)
        for rid in rids:
            for eid in rep_to_ents[rid]:
                ent_counts[eid] += 1

        all_ents = []
        shared_ents = []
        for eid, cnt in sorted(ent_counts.items(), key=lambda kv: (-kv[1], kv[0])):
            e = entities[eid]
            item = {
                "id": eid,
                "type": e["type"],
                "value": e["value_norm"],
                "report_count": cnt,
                "centrality": round(centrality.get(f"e_{eid}", 0.0), 3),
                "enrichment": json.loads(e["enrichment_json"]) if e["enrichment_json"] else {},
            }
            all_ents.append(item)
            if cnt >= 2:
                shared_ents.append(item)

        priority = round(
            len(rids) * 2.5 + len(channels) * 1.5 + lost_money * 4.0 + len(shared_ents) * 2.0,
            1,
        )
        avg_conf = round(sum((reports[r]["confidence"] or 0.5) for r in rids) / len(rids), 2)

        clusters.append(
            {
                "cluster_id": cid,
                "report_count": len(rids),
                "is_multi_report": len(rids) >= 2,
                "channels": channels,
                "lost_money_count": lost_money,
                "scam_types": scam_types,
                "priority_score": priority,
                "confidence": avg_conf,
                "shared_entities": shared_ents,
                "all_entities": all_ents,
                "reports": [
                    {
                        "id": rid,
                        "channel": reports[rid]["channel"],
                        "received_on": reports[rid]["received_on"],
                        "lost_money": reports[rid]["lost_money"],
                        "risk_level": reports[rid]["risk_level"],
                        "snippet": reports[rid]["text_masked"][:180],
                    }
                    for rid in rids
                ],
            }
        )

        for rid in rids:
            r = reports[rid]
            nodes.append(
                {
                    "id": f"r_{rid}",
                    "label": f"Tin #{rid} ({r['channel']})",
                    "group": "report",
                    "cluster_id": cid,
                    "title": r["text_masked"][:240],
                }
            )
            for eid in rep_to_ents[rid]:
                e = entities[eid]
                enode = f"e_{eid}"
                if enode not in seen_ent_nodes:
                    seen_ent_nodes.add(enode)
                    nodes.append(
                        {
                            "id": enode,
                            "label": f"{e['type'].upper()}: {e['value_norm']}",
                            "group": f"entity_{e['type']}",
                            "cluster_id": cid,
                            "shared": ent_counts[eid] >= 2,
                        }
                    )
                edges.append({"from": f"r_{rid}", "to": enode})

        # Include intra-cluster fuzzy_match and semantic_match edges
        cid_eids = {eid for rid in rids for eid in rep_to_ents[rid]}
        cid_rids = set(rids)
        for u, v, edata in G.edges(data=True):
            rel = edata.get("relation")
            if rel == "fuzzy_match":
                u_id = int(u.replace("e_", "")) if u.startswith("e_") and u[2:].isdigit() else None
                v_id = int(v.replace("e_", "")) if v.startswith("e_") and v[2:].isdigit() else None
                if u_id in cid_eids and v_id in cid_eids:
                    ekey = (min(u, v), max(u, v))
                    if ekey not in seen_fuzzy_edges:
                        seen_fuzzy_edges.add(ekey)
                        sim_val = edata.get("similarity", 90.0)
                        edges.append({
                            "from": u,
                            "to": v,
                            "relation": "fuzzy_match",
                            "similarity": sim_val,
                            "label": f"Khớp mờ {sim_val}%",
                        })
            elif rel == "semantic_match":
                u_id = int(u.replace("r_", "")) if u.startswith("r_") and u[2:].isdigit() else None
                v_id = int(v.replace("r_", "")) if v.startswith("r_") and v[2:].isdigit() else None
                if u_id in cid_rids and v_id in cid_rids:
                    ekey = (min(u, v), max(u, v))
                    if ekey not in seen_fuzzy_edges:
                        seen_fuzzy_edges.add(ekey)
                        sim_val = edata.get("similarity", 88.0)
                        edges.append({
                            "from": u,
                            "to": v,
                            "relation": "semantic_match",
                            "similarity": sim_val,
                            "label": f"Kịch bản tương đồng {sim_val}%",
                        })

    clusters.sort(key=lambda c: (-c["priority_score"], -c["report_count"]))
    multi = sum(1 for c in clusters if c["is_multi_report"])
    reports_in_multi = sum(c["report_count"] for c in clusters if c["is_multi_report"])
    total_clusters = len(clusters)

    return {
        "clusters": clusters,
        "graph": {"nodes": nodes, "edges": edges},
        "stats": {
            "total_reports": len(reports),
            "total_entities": len(seen_ent_nodes),
            "total_clusters": total_clusters,
            "multi_report_clusters": multi,
            "pct_multi_report_clusters": round(100.0 * multi / total_clusters, 1) if total_clusters else 0.0,
            "reports_linked_to_ring": reports_in_multi,
            "pct_reports_linked": round(100.0 * reports_in_multi / len(reports), 1) if reports else 0.0,
        },
    }
