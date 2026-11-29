"""E2 Benchmark: Compare (a) Regex, (b) Single-shot LLM, and (c) LangGraph Agent on a held-out test split.

Also computes inter-annotator agreement (entity micro-F1 + scam_type Cohen's kappa) when two
independent annotators (`annotator_1`, `annotator_2`) are present in the JSONL dataset.

Usage:
    python experiments/e2_benchmark.py --data experiments/labels_sample.jsonl --offline
    python experiments/e2_benchmark.py --data experiments/real_labels.jsonl
"""
import argparse
import json
import os
import sys
from collections import Counter
from typing import Any

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from agent.baseline_llm import extract_llm_baseline
from agent.investigator import _is_grounded, investigate_message
from extract import extract_regex, score
from mask import normalize_evasion


def _to_entity_set(items: list[list[str]]) -> set[tuple[str, str]]:
    """Convert [[type, value], ...] into {(type, value)}, ignoring derived 'domain' unless gold has it."""
    return {(str(t).strip().lower(), str(v).strip().lower()) for t, v in items}


def cohen_kappa(y1: list[str], y2: list[str]) -> float:
    """Compute Cohen's kappa for categorical labels (e.g., scam_type)."""
    n = len(y1)
    if n == 0:
        return 0.0
    po = sum(a == b for a, b in zip(y1, y2)) / n
    c1, c2 = Counter(y1), Counter(y2)
    labels = set(c1) | set(c2)
    pe = sum((c1[k] / n) * (c2[k] / n) for k in labels)
    if pe >= 1.0:
        return 1.0 if po == 1.0 else 0.0
    return round((po - pe) / (1.0 - pe), 3)


def compute_iaa(rows: list[dict[str, Any]]) -> dict[str, Any]:
    """Compute inter-annotator agreement across rows that have both annotator_1 and annotator_2."""
    dual = [r for r in rows if "annotator_1" in r and "annotator_2" in r]
    if not dual:
        return {"n_dual_labeled": 0}
    s1 = [_to_entity_set(r["annotator_1"].get("entities", [])) for r in dual]
    s2 = [_to_entity_set(r["annotator_2"].get("entities", [])) for r in dual]
    _, _, ent_f1 = score(s1, s2)
    t1 = [r["annotator_1"].get("scam_type", "") for r in dual]
    t2 = [r["annotator_2"].get("scam_type", "") for r in dual]
    return {
        "n_dual_labeled": len(dual),
        "entity_micro_f1": round(ent_f1, 3),
        "scam_type_cohen_kappa": cohen_kappa(t1, t2),
    }


def _count_hallucinations(pred: set[tuple[str, str]], text: str) -> int:
    norm = normalize_evasion(text)
    return sum(1 for t, v in pred if not _is_grounded(t, v, text, norm))


def evaluate_e2(rows: list[dict[str, Any]], offline: bool = False) -> dict[str, Any]:
    test_rows = [r for r in rows if r.get("split", "test") == "test"]
    if not test_rows:
        raise ValueError("No rows with split == 'test' found.")

    gold_entities = [_to_entity_set(r["gold"]["entities"]) for r in test_rows]
    gold_types = [r["gold"].get("scam_type", "") for r in test_rows]
    gold_has_domain = any(t == "domain" for g in gold_entities for t, _ in g)

    systems: dict[str, dict[str, Any]] = {}

    # (a) Regex baseline
    regex_preds = [extract_regex(r["text"]) for r in test_rows]
    p, r_, f1 = score(regex_preds, gold_entities)
    systems["regex_baseline"] = {
        "precision": round(p, 3),
        "recall": round(r_, 3),
        "f1": round(f1, 3),
        "scam_type_acc": None,
        "hallucinations": sum(_count_hallucinations(pr, row["text"]) for pr, row in zip(regex_preds, test_rows)),
    }

    # (b) Single-shot LLM baseline
    if not offline:
        llm_preds, llm_types = [], []
        for row in test_rows:
            try:
                out = extract_llm_baseline(row["text"])
                llm_preds.append(out["entities"])
                llm_types.append(out.get("scam_type", ""))
            except Exception:
                llm_preds.append(set())
                llm_types.append("")
        p, r_, f1 = score(llm_preds, gold_entities)
        acc = round(sum(a == b for a, b in zip(llm_types, gold_types)) / len(gold_types), 3)
        systems["single_shot_llm"] = {
            "precision": round(p, 3),
            "recall": round(r_, 3),
            "f1": round(f1, 3),
            "scam_type_acc": acc,
            "hallucinations": sum(_count_hallucinations(pr, row["text"]) for pr, row in zip(llm_preds, test_rows)),
        }

    # (c) LangGraph Investigator Agent
    agent_preds, agent_types = [], []
    hallucinations_filtered = 0
    for row in test_rows:
        out = investigate_message(
            text_masked=row["text"],
            conn=None,
            use_llm=not offline,
            allow_network_tools=False,
        )
        ents = {
            (e["type"], e["value"])
            for e in out["entities"]
            if gold_has_domain or e["type"] != "domain"
        }
        agent_preds.append(ents)
        agent_types.append(out["warning"]["scam_type"])
        hallucinations_filtered += len(out["trace"].get("hallucinations_filtered", []))

    p, r_, f1 = score(agent_preds, gold_entities)
    acc = round(sum(a == b for a, b in zip(agent_types, gold_types)) / len(gold_types), 3)
    systems["langgraph_agent"] = {
        "precision": round(p, 3),
        "recall": round(r_, 3),
        "f1": round(f1, 3),
        "scam_type_acc": acc if not offline else None,
        "hallucinations": sum(_count_hallucinations(pr, row["text"]) for pr, row in zip(agent_preds, test_rows)),
        "hallucinations_filtered_by_grounding": hallucinations_filtered,
    }

    return {
        "experiment": "E2_agent_vs_baselines",
        "offline_mode": offline,
        "n_total": len(rows),
        "n_test": len(test_rows),
        "inter_annotator_agreement": compute_iaa(rows),
        "systems": systems,
    }


def format_markdown(res: dict[str, Any]) -> str:
    lines = [
        f"### Kết quả E2 (tập test n = {res['n_test']}, offline = {res['offline_mode']})",
        "",
        "| Hệ thống | Precision | Recall | F1 | Độ chính xác kịch bản | Thực thể bịa |",
        "|---|---|---|---|---|---|",
    ]
    for name, m in res["systems"].items():
        acc = f"{m['scam_type_acc']:.3f}" if m["scam_type_acc"] is not None else "—"
        lines.append(f"| {name} | {m['precision']:.3f} | {m['recall']:.3f} | {m['f1']:.3f} | {acc} | {m['hallucinations']} |")
    iaa = res["inter_annotator_agreement"]
    if iaa.get("n_dual_labeled"):
        lines.append("")
        lines.append(
            f"Đồng thuận 2 người gán nhãn (n = {iaa['n_dual_labeled']}): "
            f"Entity F1 = {iaa['entity_micro_f1']}, Cohen's κ (kịch bản) = {iaa['scam_type_cohen_kappa']}."
        )
    return "\n".join(lines)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Run E2 benchmark on hand-labeled JSONL dataset")
    parser.add_argument("--data", default="experiments/labels_sample.jsonl")
    parser.add_argument("--offline", action="store_true", help="Skip live Mistral LLM calls (regex vs offline agent)")
    parser.add_argument("--markdown", action="store_true", help="Print Markdown table instead of JSON")
    args = parser.parse_args()

    with open(args.data, encoding="utf-8") as f:
        rows = [json.loads(line) for line in f if line.strip()]

    result = evaluate_e2(rows, offline=args.offline)
    if args.markdown:
        print(format_markdown(result))
    else:
        print(json.dumps(result, ensure_ascii=False, indent=2))
