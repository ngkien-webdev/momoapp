import datetime
import re
import sqlite3
import threading
from collections import defaultdict
from typing import Any, Optional
from urllib.parse import urlparse

import httpx

from db import cache_get, cache_set

_RDAP_LOCK = threading.Lock()
_RDAP_MEM_CACHE: dict[str, dict[str, Any]] = {}
_RDAP_CLIENT: Optional[httpx.Client] = None


def _get_rdap_client() -> httpx.Client:
    global _RDAP_CLIENT
    with _RDAP_LOCK:
        if _RDAP_CLIENT is None or _RDAP_CLIENT.is_closed:
            _RDAP_CLIENT = httpx.Client(
                timeout=2.5,
                follow_redirects=True,
                limits=httpx.Limits(max_connections=16, max_keepalive_connections=8),
            )
        return _RDAP_CLIENT

# Vietnam mobile carrier prefixes (3-digit)
_CARRIERS = {
    "032": "Viettel", "033": "Viettel", "034": "Viettel", "035": "Viettel",
    "036": "Viettel", "037": "Viettel", "038": "Viettel", "039": "Viettel",
    "086": "Viettel", "096": "Viettel", "097": "Viettel", "098": "Viettel",
    "070": "MobiFone", "076": "MobiFone", "077": "MobiFone", "078": "MobiFone",
    "079": "MobiFone", "089": "MobiFone", "090": "MobiFone", "093": "MobiFone",
    "081": "VinaPhone", "082": "VinaPhone", "083": "VinaPhone", "084": "VinaPhone",
    "085": "VinaPhone", "088": "VinaPhone", "091": "VinaPhone", "094": "VinaPhone",
    "056": "Vietnamobile", "058": "Vietnamobile", "092": "Vietnamobile",
    "059": "Gmobile", "099": "Gmobile",
    "087": "I-Telecom", "055": "Wintel",
}

_BANK_ALIASES = {
    "vcb": ("Vietcombank", (10, 13)),
    "vietcombank": ("Vietcombank", (10, 13)),
    "tcb": ("Techcombank", (10, 14)),
    "techcombank": ("Techcombank", (10, 14)),
    "mb": ("MBBank", (9, 14)),
    "mbbank": ("MBBank", (9, 14)),
    "bidv": ("BIDV", (10, 14)),
    "vtb": ("VietinBank", (10, 12)),
    "vietinbank": ("VietinBank", (10, 12)),
    "acb": ("ACB", (8, 12)),
    "vpb": ("VPBank", (9, 14)),
    "vpbank": ("VPBank", (9, 14)),
    "tpb": ("TPBank", (10, 12)),
    "tpbank": ("TPBank", (10, 12)),
    "stb": ("Sacombank", (10, 12)),
    "sacombank": ("Sacombank", (10, 12)),
    "agribank": ("Agribank", (10, 13)),
    "vib": ("VIB", (9, 12)),
    "shb": ("SHB", (10, 12)),
    "hdbank": ("HDBank", (10, 14)),
    "ocb": ("OCB", (10, 16)),
    "msb": ("MSB", (10, 14)),
    "momo": ("Ví MoMo", (10, 10)),
    "zalopay": ("ZaloPay", (10, 10)),
}

_SUSPICIOUS_TLDS = {
    "xyz", "top", "cc", "icu", "vip", "site", "online", "click",
    "loan", "buzz", "club", "info", "me", "shop", "live", "pro",
}

_OFFICIAL_DOMAINS = {
    "momo.vn", "vietcombank.com.vn", "techcombank.com", "bidv.com.vn",
    "vietinbank.vn", "mbbank.com.vn", "acb.com.vn", "vpbank.com.vn",
    "tpb.vn", "sacombank.com.vn", "agribank.com.vn", "dichvucong.gov.vn",
    "bocongan.gov.vn", "vneid.gov.vn", "evn.com.vn", "shopee.vn",
    "viettelpost.com.vn", "ghn.vn", "giaohangtietkiem.vn",
}

_BRAND_KEYWORDS = [
    "momo", "vcb", "vietcombank", "techcombank", "tcb", "bidv", "vietin",
    "mbbank", "vpbank", "tpbank", "sacombank", "agribank", "vneid",
    "dichvucong", "congan", "evn", "dienluc", "shopee", "tiki",
    "lazada", "viettel", "ghn", "ghtk", "zalopay",
]


_URL_SHORTENERS = {
    "bit.ly", "tinyurl.com", "s.id", "is.gd", "t.co",
    "rebrand.ly", "rb.gy", "shorturl.at", "cutt.ly", "goo.gl",
}

_NAPAS_BINS = {
    "970407": "Techcombank",
    "970436": "Vietcombank",
    "970422": "MBBank",
    "970418": "BIDV",
    "970415": "VietinBank",
    "970416": "ACB",
    "970432": "VPBank",
    "970423": "TPBank",
    "970403": "Sacombank",
    "970405": "Agribank",
    "970441": "VIB",
    "970443": "SHB",
    "970437": "HDBank",
    "970448": "OCB",
    "970426": "MSB",
    "970454": "VietCapital (Timo)",
    "546034": "Cake by VPBank",
    "971005": "Viettel Money",
}


def _parse_tlv(data: str) -> dict[str, str]:
    """Parse EMVCo Tag-Length-Value payload."""
    out: dict[str, str] = {}
    i = 0
    while i + 4 <= len(data):
        tag = data[i : i + 2]
        length_str = data[i + 2 : i + 4]
        if not length_str.isdigit():
            break
        length = int(length_str)
        val = data[i + 4 : i + 4 + length]
        if len(val) < length:
            break
        out[tag] = val
        i += 4 + length
    return out


def parse_vietqr_emv(payload: str) -> Optional[dict[str, str]]:
    """Decode EMVCo VietQR string into bank BIN, bank name, and account number."""
    if not payload or not payload.startswith("000201"):
        return None
    top = _parse_tlv(payload.strip())
    merchant = top.get("38") or top.get("26")
    if not merchant:
        return None
    sub = _parse_tlv(merchant)
    beneficiary = sub.get("01")
    if not beneficiary:
        return None
    b_tlv = _parse_tlv(beneficiary)
    bin_code = b_tlv.get("00", "")
    acct = b_tlv.get("01", "")
    if not acct:
        return None
    return {
        "bin": bin_code,
        "bank_name": _NAPAS_BINS.get(bin_code, f"Ngân hàng (BIN {bin_code})" if bin_code else "Chưa rõ"),
        "account": acct,
        "amount": top.get("54", ""),
    }


def resolve_redirect_chain(url: str, allow_network: bool = True) -> dict[str, Any]:
    """Safely resolve shortened URLs via HTTP HEAD without downloading response body."""
    dom = extract_domain(url)
    is_shortener = dom in _URL_SHORTENERS
    if not is_shortener or not allow_network:
        return {"is_shortener": is_shortener, "resolved_url": None, "resolved_domain": None}
    full_url = url if url.startswith(("http://", "https://")) else f"https://{url}"
    try:
        client = _get_rdap_client()
        r = client.head(full_url, timeout=2.0)
        final_url = str(r.url)
        final_dom = extract_domain(final_url)
        if final_dom and final_dom != dom:
            return {
                "is_shortener": True,
                "resolved_url": final_url,
                "resolved_domain": final_dom,
            }
    except Exception:
        pass
    return {"is_shortener": True, "resolved_url": None, "resolved_domain": None}


def check_phone_carrier(phone: str) -> dict[str, Any]:
    """Passive local check of Vietnam phone number format & carrier."""
    digits = re.sub(r"\D", "", phone)
    if digits.startswith("84") and len(digits) in (11, 12):
        digits = "0" + digits[2:]
    valid_mobile = len(digits) == 10 and digits[:3] in _CARRIERS
    valid_landline = len(digits) in (10, 11) and digits.startswith("02")
    carrier = _CARRIERS.get(digits[:3], "Số cố định" if valid_landline else "Không rõ nhà mạng")
    return {
        "tool": "check_phone_carrier",
        "source": "vietnam_prefix_table",
        "phone_norm": digits,
        "valid_vn_format": valid_mobile or valid_landline,
        "carrier": carrier,
    }


def check_bank_account(account: str, bank_hint: Optional[str] = None) -> dict[str, Any]:
    """Passive format validation for Vietnam bank account numbers. Does NOT verify holder identity."""
    digits = re.sub(r"\D", "", account)
    bank_key = re.sub(r"[^a-z]", "", (bank_hint or "").lower())
    bank_info = _BANK_ALIASES.get(bank_key)
    bank_name = bank_info[0] if bank_info else (bank_hint or "Chưa rõ ngân hàng")
    if bank_info:
        lo, hi = bank_info[1]
        format_valid = lo <= len(digits) <= hi
    else:
        format_valid = 6 <= len(digits) <= 19
    return {
        "tool": "check_bank_account",
        "source": "vietnam_bank_format_rules",
        "account_norm": digits,
        "bank_name": bank_name,
        "format_valid": format_valid,
        "cannot_verify_account_holder": True,
        "note": "Chỉ kiểm tra định dạng STK, không có API xác thực tên chủ tài khoản.",
    }


def extract_domain(url_or_domain: str) -> str:
    s = url_or_domain.strip().lower()
    if not s.startswith(("http://", "https://")):
        s = "http://" + s
    host = urlparse(s).hostname or ""
    if host.startswith("www."):
        host = host[4:]
    return host


def check_domain_passive(
    url_or_domain: str,
    conn: Optional[sqlite3.Connection] = None,
    allow_network: bool = True,
) -> dict[str, Any]:
    """Passive domain analysis: TLD check, brand impersonation heuristic, and cached RDAP age lookup."""
    domain = extract_domain(url_or_domain)
    if not domain:
        return {"tool": "check_domain_passive", "source": "local_parser", "domain": "", "error": "invalid_domain"}

    cache_key = f"rdap:{domain}"
    with _RDAP_LOCK:
        mem_hit = _RDAP_MEM_CACHE.get(cache_key)
    if mem_hit is not None:
        return mem_hit

    if conn is not None:
        cached = cache_get(conn, cache_key)
        if cached is not None:
            with _RDAP_LOCK:
                _RDAP_MEM_CACHE[cache_key] = cached
            return cached

    tld = domain.rsplit(".", 1)[-1] if "." in domain else ""
    suspicious_tld = tld in _SUSPICIOUS_TLDS
    is_official = domain in _OFFICIAL_DOMAINS or any(domain.endswith("." + d) for d in _OFFICIAL_DOMAINS)
    impersonated = []
    if not is_official:
        stem = domain.rsplit(".", 1)[0] if "." in domain else domain
        leet_map = str.maketrans({"0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a"})
        norm_stem = stem.translate(leet_map)
        tokens = [t for t in re.split(r"[-._]", norm_stem) if len(t) >= 3]
        for kw in _BRAND_KEYWORDS:
            if kw in stem or kw in norm_stem:
                impersonated.append(kw)
            elif len(kw) >= 4:
                from rapidfuzz import fuzz

                if any(fuzz.ratio(tok, kw) >= 84.0 for tok in tokens):
                    impersonated.append(kw)

    rdap_created = None
    domain_age_days = None
    rdap_status = "skipped"

    if allow_network and not is_official:
        try:
            client = _get_rdap_client()
            r = client.get(f"https://rdap.org/domain/{domain}")
            if r.status_code == 200:
                data = r.json()
                for ev in data.get("events", []):
                    if ev.get("eventAction") == "registration" and ev.get("eventDate"):
                        rdap_created = ev["eventDate"][:10]
                        dt = datetime.date.fromisoformat(rdap_created)
                        domain_age_days = (datetime.date.today() - dt).days
                        break
                rdap_status = "ok"
            else:
                rdap_status = f"http_{r.status_code}"
        except Exception:
            rdap_status = "unavailable"

    result = {
        "tool": "check_domain_passive",
        "source": "rdap.org + local_heuristics",
        "domain": domain,
        "tld": tld,
        "is_official_known": is_official,
        "suspicious_tld": suspicious_tld,
        "impersonation_keywords": impersonated,
        "rdap_created": rdap_created,
        "domain_age_days": domain_age_days,
        "newly_registered": (domain_age_days is not None and domain_age_days < 90),
        "rdap_status": rdap_status,
    }
    with _RDAP_LOCK:
        _RDAP_MEM_CACHE[cache_key] = result
    if conn is not None:
        cache_set(conn, cache_key, result)
    return result


def search_existing_reports(
    conn: sqlite3.Connection,
    entities: list[dict[str, str]],
    exclude_report_id: Optional[int] = None,
    demo_scope: str = "real",
) -> dict[str, Any]:
    """Search existing DB reports for matching entities.

    demo_scope: "real" (default) only counts real volunteer reports so that scripted demo
    data can never be shown to a user as independent evidence; "demo" only demo rows; "all" both.
    """
    matches = []
    matched_report_ids = set()
    channels_seen = set()
    lost_money_count = 0

    scope_sql = {
        "real": " AND r.is_demo = 0",
        "demo": " AND r.is_demo = 1",
    }.get(demo_scope, "")

    dedup_entities = []
    seen_ents = set()
    for ent in entities:
        etype = ent.get("type", "").strip().lower()
        val = ent.get("value", "").strip()
        if etype and val and (etype, val) not in seen_ents:
            seen_ents.add((etype, val))
            dedup_entities.append({"type": etype, "value": val})

    if not dedup_entities:
        return {
            "tool": "search_existing_reports",
            "source": "ghep_manh_db",
            "matched_entities": [],
            "total_linked_reports": 0,
            "linked_channels": [],
            "linked_lost_money_reports": 0,
        }

    # Single batched SQL query across all entity values instead of N roundtrips
    vals = sorted({e["value"] for e in dedup_entities})
    placeholders = ",".join("?" for _ in vals)
    sql = (
        "SELECT e.type AS etype, e.value_norm AS eval, r.id, r.channel, r.lost_money, "
        "r.received_on, r.scam_type, r.reporter_hash "
        "FROM entities e "
        "JOIN report_entities re ON re.entity_id = e.id "
        "JOIN reports r ON r.id = re.report_id "
        f"WHERE e.value_norm IN ({placeholders})" + scope_sql
    )
    params: list[Any] = list(vals)
    if exclude_report_id is not None:
        sql += " AND r.id != ?"
        params.append(exclude_report_id)

    rows_by_key: dict[tuple[str, str], list[Any]] = defaultdict(list)
    for row in conn.execute(sql, tuple(params)).fetchall():
        rows_by_key[(row["etype"], row["eval"])].append(row)

    for ent in dedup_entities:
        etype = ent["type"]
        val = ent["value"]
        rows = rows_by_key.get((etype, val), [])

        if rows:
            r_ids = [r["id"] for r in rows]
            chs = sorted({r["channel"] for r in rows})
            lm = sum(1 for r in rows if r["lost_money"] == 1)
            rep_hashes = {r["reporter_hash"] for r in rows if r["reporter_hash"]}
            distinct_reporters = len(rep_hashes) if rep_hashes else len(rows)
            matched_report_ids.update(r_ids)
            channels_seen.update(chs)
            lost_money_count += lm
            matches.append(
                {
                    "type": etype,
                    "value": val,
                    "other_report_count": len(rows),
                    "distinct_reporters": distinct_reporters,
                    "channels": chs,
                    "lost_money_reports": lm,
                }
            )

    return {
        "tool": "search_existing_reports",
        "source": "ghep_manh_db",
        "matched_entities": matches,
        "total_linked_reports": len(matched_report_ids),
        "linked_channels": sorted(channels_seen),
        "linked_lost_money_reports": lost_money_count,
    }
