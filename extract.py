import re

# Baseline (a): regex only. Returns {(type, value)} so it can be scored against hand labels.
PHONE = re.compile(r"(?<![\d.])(?:\+?84|0)(?:[\s.-]?\d){8,9}(?!\d)")
URL = re.compile(r"(?:https?://)?(?:[a-z0-9-]+\.)+(?:com|vn|net|org|xyz|top|info|site|online|link|cc|me|co)\b(?:/\S*)?", re.I)
STK = re.compile(r"(?i)(?:stk|s\.t\.k|số\s*tài\s*khoản|tài\s*khoản|tk:?)\D{0,10}(\d{8,16})")

def norm_phone(p):
    d = re.sub(r"\D", "", p)
    return "0" + d[2:] if d.startswith("84") else d

def extract_regex(text):
    out = {("phone", norm_phone(m.group())) for m in PHONE.finditer(text)}
    out |= {("account", m.group(1)) for m in STK.finditer(text)}
    # a bank account is not also a phone number (normalize before checking collision)
    accts = {v for t, v in out if t == "account"}
    norm_accts = {("0" + a[2:] if a.startswith("84") else a) for a in accts}
    out = {(t, v) for t, v in out if not (t == "phone" and (v in accts or v in norm_accts))}
    out |= {("url", m.group().rstrip(".,)").lower()) for m in URL.finditer(text)
            if "@" not in text[max(0, m.start() - 1):m.start()]}
    return out

def score(pred, gold):
    """Micro precision/recall/F1 over lists of entity sets."""
    tp = sum(len(p & g) for p, g in zip(pred, gold))
    np_, ng = sum(map(len, pred)), sum(map(len, gold))
    pr, rc = tp / np_ if np_ else 0, tp / ng if ng else 0
    return pr, rc, 2 * pr * rc / (pr + rc) if pr + rc else 0
