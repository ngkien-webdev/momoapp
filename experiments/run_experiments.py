"""Ghép Mảnh Experiments Suite (E1–E4) powered by Pandas + NumPy + NetworkX."""
import argparse
import json
import math
import os
import sys

import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from db import get_conn
from extract import extract_regex, score
from graph import build_clusters
from mask import normalize_evasion


def wilson_ci(k: int, n: int, z: float = 1.96) -> tuple[float, float]:
    """95% Wilson score confidence interval for a binomial proportion."""
    if n == 0:
        return 0.0, 0.0
    p = k / n
    denom = 1 + z**2 / n
    center = (p + z**2 / (2 * n)) / denom
    half = z * math.sqrt((p * (1 - p) + z**2 / (4 * n)) / n) / denom
    return round(100 * max(0.0, center - half), 1), round(100 * min(1.0, center + half), 1)


def run_e1() -> dict:
    """E1: Measure % scam rings exposed only by merging >= 2 independent reports."""
    conn = get_conn()
    try:
        res = build_clusters(conn, include_demo=False)
        stats = res["stats"]
        sizes = [c["report_count"] for c in res["clusters"]]
        df = pd.DataFrame({"cluster_size": sizes}) if sizes else pd.DataFrame({"cluster_size": []})
        return {
            "experiment": "E1_clustering",
            "stats": stats,
            "size_distribution": df["cluster_size"].value_counts().sort_index().to_dict() if len(df) else {},
        }
    finally:
        conn.close()


def run_e3() -> dict:
    """E3: Compare stop-transfer rate & reaction time across (none, generic, evidence) with 95% Wilson CI."""
    conn = get_conn()
    try:
        df = pd.read_sql_query("SELECT condition, session_id, decision, reaction_ms FROM e3_responses", conn)
        if df.empty:
            return {"experiment": "E3_warning_effectiveness", "note": "No responses recorded yet.", "rows": []}
        rows = []
        for cond, grp in df.groupby("condition"):
            n = int(len(grp))
            k = int((grp["decision"] == "stop").sum())
            lo, hi = wilson_ci(k, n)
            rows.append(
                {
                    "condition": cond,
                    "n_participants": int(grp["session_id"].nunique()),
                    "n_trials": n,
                    "n_stop": k,
                    "stop_rate_pct": round(100.0 * k / n, 1),
                    "ci95_low": lo,
                    "ci95_high": hi,
                    "median_reaction_ms": float(np.median(grp["reaction_ms"])),
                }
            )
        return {"experiment": "E3_warning_effectiveness", "rows": rows}
    finally:
        conn.close()


def run_e4(samples: list[tuple[str, set[tuple[str, str]]]]) -> dict:
    """E4: Measure recall drop under evasion perturbations & recovery after normalize_evasion()."""
    def perturb(text: str) -> list[str]:
        return [
            # 1. Zero-width characters between digits
            text.replace("09", "0\u200b9").replace("19", "1\u200b9"),
            # 2. Spaced digits
            text.replace("0912345678", "0 9 1 2 . 3 4 5 . 6 7 8"),
            # 3. Obfuscated URL dot
            text.replace(".", " [.] "),
        ]

    gold_all = []
    pred_before = []
    pred_after = []

    for txt, gold in samples:
        for ptxt in perturb(txt):
            gold_all.append(gold)
            pred_before.append(extract_regex(ptxt))
            pred_after.append(extract_regex(normalize_evasion(ptxt)))

    p0, r0, f0 = score(pred_before, gold_all)
    p1, r1, f1 = score(pred_after, gold_all)
    return {
        "experiment": "E4_evasion_robustness",
        "n_perturbed_cases": len(gold_all),
        "before_patch": {"precision": round(p0, 3), "recall": round(r0, 3), "f1": round(f0, 3)},
        "after_patch": {"precision": round(p1, 3), "recall": round(r1, 3), "f1": round(f1, 3)},
        "recall_recovery_pp": round(100 * (r1 - r0), 1),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Run Ghép Mảnh E1/E3/E4 analyses")
    parser.add_argument("--exp", choices=["e1", "e3", "e4", "all"], default="all")
    args = parser.parse_args()

    out = {}
    if args.exp in ("e1", "all"):
        out["e1"] = run_e1()
    if args.exp in ("e3", "all"):
        out["e3"] = run_e3()
    if args.exp in ("e4", "all"):
        demo_samples = [
            (
                "Chuyển STK 190388445566 hoặc gọi 0912345678 vào http://vcb-vn.xyz/login",
                {("account", "190388445566"), ("phone", "0912345678"), ("url", "http://vcb-vn.xyz/login")},
            )
        ]
        out["e4"] = run_e4(demo_samples)
    print(json.dumps(out, ensure_ascii=False, indent=2))
