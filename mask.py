"""PII Anonymization (Microsoft Presidio + Regex) and E4 Anti-Evasion Normalization."""
import os
import re
import unicodedata

# Custom regex rules (also registered into Microsoft Presidio when available)
MASKS = [
    (re.compile(r"(?i)(mã\s+otp|otp|mã xác thực|mã xác nhận|mã)\D{0,15}(\d{4,8})"), r"\1 [OTP]"),
    (re.compile(r"[\w.+-]+@[\w-]+\.[\w.]+"), "[EMAIL]"),
    (
        re.compile(
            r"(?i)(?<!stk\s)(?<!stk:\s)(?<!tài khoản\s)(?<!tk\s)(?<!\d)\d{12}(?!\d)"
        ),
        "[CCCD]",
    ),
]

_PRESIDIO_READY = None
_PRESIDIO_ANALYZER = None
_PRESIDIO_ANONYMIZER = None


def _init_presidio():
    """Initialize Microsoft Presidio with custom Vietnamese OTP/CCCD/Email recognizers."""
    global _PRESIDIO_READY, _PRESIDIO_ANALYZER, _PRESIDIO_ANONYMIZER
    if _PRESIDIO_READY is not None:
        return _PRESIDIO_READY
    try:
        from presidio_analyzer import Pattern, PatternRecognizer, RecognizerRegistry  # type: ignore
        from presidio_anonymizer import AnonymizerEngine  # type: ignore
        from presidio_anonymizer.entities import OperatorConfig  # type: ignore

        cccd_rec = PatternRecognizer(
            supported_entity="VN_CCCD",
            patterns=[
                Pattern(
                    name="vn_cccd_12",
                    regex=r"(?i)(?<!stk\s)(?<!stk:\s)(?<!tài khoản\s)(?<!tk\s)(?<!\d)\d{12}(?!\d)",
                    score=0.85,
                )
            ],
        )
        email_rec = PatternRecognizer(
            supported_entity="EMAIL_ADDRESS",
            patterns=[Pattern(name="email_basic", regex=r"[\w.+-]+@[\w-]+\.[\w.]+", score=0.9)],
        )
        _PRESIDIO_ANALYZER = (cccd_rec, email_rec, OperatorConfig)
        _PRESIDIO_ANONYMIZER = AnonymizerEngine()
        _PRESIDIO_READY = True
    except Exception:
        _PRESIDIO_READY = False
    return _PRESIDIO_READY


def _mask_basic_pii(text: str) -> str:
    """Mask OTP, email and 12-digit CCCD using Microsoft Presidio + regex fallback."""
    # Step 1: OTP mask (keeps prefix label like 'Mã OTP [OTP]')
    out = MASKS[0][0].sub(MASKS[0][1], text)

    # Step 2: Microsoft Presidio anonymizer for Email & VN CCCD
    if _init_presidio() and _PRESIDIO_ANALYZER and _PRESIDIO_ANONYMIZER:
        cccd_rec, email_rec, OperatorConfig = _PRESIDIO_ANALYZER
        results = []
        results.extend(cccd_rec.analyze(text=out, entities=["VN_CCCD"]))
        results.extend(email_rec.analyze(text=out, entities=["EMAIL_ADDRESS"]))
        if results:
            anonymized = _PRESIDIO_ANONYMIZER.anonymize(
                text=out,
                analyzer_results=results,
                operators={
                    "VN_CCCD": OperatorConfig("replace", {"new_value": "[CCCD]"}),
                    "EMAIL_ADDRESS": OperatorConfig("replace", {"new_value": "[EMAIL]"}),
                },
            )
            return anonymized.text
        return out

    # Deterministic regex fallback
    for rx, rep in MASKS[1:]:
        out = rx.sub(rep, out)
    return out


# --- Person names & street addresses (F-3) ---------------------------------------------
# A capitalised Vietnamese word (title-case or ALL CAPS), including diacritics.
_CAP_WORD = r"[A-ZÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴÈÉẸẺẼÊỀẾỆỂỄÌÍỊỈĨÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠÙÚỤỦŨƯỪỨỰỬỮỲÝỴỶỸĐ][\wÀ-ỹ]*"
_NAME_SEQ = rf"{_CAP_WORD}(?:\s+{_CAP_WORD}){{1,4}}"

# Cue words that introduce a person name ("họ tên: X", "chủ tài khoản X", "chị X Y").
_NAME_CUE_RX = re.compile(
    rf"\b(?i:(họ\s*(?:và\s*)?tên|chủ\s*(?:tài\s*khoản|tk)|người\s*nhận|tên\s*(?:là|người\s*nhận)?|ctk|"
    rf"anh|chị|ông|bà|cô|chú|bạn|em|mr\.?|mrs\.?|ms\.?))\s*[:\-]?\s*({_NAME_SEQ})"
)

_ADDRESS_CUE_RX = re.compile(r"(?i)(địa\s*chỉ|đ/c)\s*[:\-]?\s*[^\n;]{6,90}?(?=\.\s|\.$|;|\n|$)")
_STREET_RX = re.compile(
    r"(?i)\b(?:số\s*)?\d+[A-Za-z]?(?:/\d+)*\s*(?:đường|phố|ngõ|ngách|hẻm|kiệt|tổ|khu\s*phố|ấp|thôn)\s+"
    r"[^.,\n;]{2,40}(?:,\s*(?:phường|xã|quận|huyện|thị\s*xã|tp\.?|thành\s*phố|tỉnh)\s+[^.,\n;]{1,25}){0,3}"
)

# Words that are never part of a person's name (avoid masking brands / bank names).
_NAME_STOPWORDS = {
    "techcombank", "vietcombank", "mbbank", "bidv", "vietinbank", "agribank", "sacombank",
    "tpbank", "vpbank", "acb", "shopee", "lazada", "tiki", "zalo", "messenger", "momo",
    "viettel", "mobifone", "vinaphone", "stk", "otp", "sms", "ghn", "ghtk", "zalopay",
    "telegram", "facebook", "ctv", "cskh", "vn", "tcb", "vcb",
}

_NER_ENABLED = os.environ.get("USE_NER", "1") == "1"
_NER_FN = None


def _load_ner():
    global _NER_FN
    if _NER_FN is not None:
        return _NER_FN or None
    try:
        from underthesea import ner  # type: ignore

        _NER_FN = ner
    except Exception:
        _NER_FN = False
    return _NER_FN or None


def _name_has_stopword(name: str) -> bool:
    return any(w.lower() in _NAME_STOPWORDS for w in re.split(r"\s+", name))


def _mask_names_with_ner(text: str) -> str:
    """Use Underthesea NER (PER only) to catch names that have no cue word in front of them."""
    ner = _load_ner()
    if not ner or not _NER_ENABLED:
        return text
    try:
        tagged = ner(text)
    except Exception:
        return text
    out = text
    for token in tagged:
        word, tag = token[0], token[-1]
        if tag.endswith("PER") and len(word) >= 3 and " " in word and not _name_has_stopword(word):
            out = out.replace(word, "[TÊN]")
    return out


def mask_names_addresses(text: str) -> str:
    """Mask recipient/third-party person names and street addresses; keep scammer entities intact."""

    def _name_sub(m: "re.Match[str]") -> str:
        name = m.group(2)
        if _name_has_stopword(name):
            return m.group(0)
        return m.group(0).replace(name, "[TÊN]")

    out = _NAME_CUE_RX.sub(_name_sub, text)
    out = _ADDRESS_CUE_RX.sub(lambda m: f"{m.group(1)}: [ĐỊA CHỈ]", out)
    out = _STREET_RX.sub("[ĐỊA CHỈ]", out)
    return _mask_names_with_ner(out)


def mask_pii(text: str) -> str:
    """Mask recipient PII: OTP, email, CCCD, person names and street addresses.

    Scammer entities (phone numbers, bank accounts, links, social handles) are kept on purpose.
    Rule-based masking cannot be perfect, so a manual spot-check of a sample is still required.
    """
    return mask_names_addresses(_mask_basic_pii(text))


# Common Cyrillic / Greek homoglyphs used to evade text filters
_HOMOGLYPHS = str.maketrans(
    {
        "а": "a", "А": "A",
        "е": "e", "Е": "E",
        "о": "o", "О": "O",
        "р": "p", "Р": "P",
        "с": "c", "С": "C",
        "х": "x", "Х": "X",
        "у": "y", "У": "Y",
        "і": "i", "І": "I",
        "０": "0", "１": "1", "２": "2", "３": "3", "４": "4",
        "５": "5", "６": "6", "７": "7", "８": "8", "９": "9",
    }
)

_ZERO_WIDTH = re.compile(r"[\u200b\u200c\u200d\u2060\ufeff\u00ad]")

_VN_DIGIT_WORDS = {
    "không": "0", "khong": "0", "ko": "0", "k0": "0",
    "một": "1", "mot": "1",
    "hai": "2",
    "ba": "3",
    "bốn": "4", "bon": "4", "tư": "4", "tu": "4",
    "năm": "5", "nam": "5", "lăm": "5",
    "sáu": "6", "sau": "6",
    "bảy": "7", "bay": "7", "bẩy": "7",
    "tám": "8", "tam": "8",
    "chín": "9", "chin": "9",
}

_OBFUSCATED_DOT = re.compile(r"\s*(?:\[\.\]|\(\.\)|\[dot\]|\(dot\)|\s+chấm\s+)\s*", re.I)
_SPOKEN_SPLIT = re.compile(r"(\s+|[,.\-/]+)")
_SINGLE_DIGIT_RX = re.compile(r"\d")
_SPACED_DIGITS_RX = re.compile(r"(?<!\d)(\d(?:[\s._\-*]\d){7,15})(?!\d)")
_STK_EVASION_RX = re.compile(r"(?i)\bs\s*\.\s*t\s*\.\s*k\b")
_SDT_EVASION_RX = re.compile(r"(?i)\bs\s*\.\s*d\s*\.\s*t\b")


def _collapse_spoken_digits(text: str) -> str:
    """Convert runs of >= 8 Vietnamese number words/digits into a plain digit string."""
    tokens = _SPOKEN_SPLIT.split(text)
    out = []
    i = 0
    while i < len(tokens):
        run_digits = []
        j = i
        while j < len(tokens):
            tok = tokens[j]
            low = tok.strip().lower()
            if not low or _SPOKEN_SPLIT.fullmatch(tok):
                j += 1
                continue
            if low in _VN_DIGIT_WORDS:
                run_digits.append(_VN_DIGIT_WORDS[low])
                j += 1
            elif _SINGLE_DIGIT_RX.fullmatch(low):
                run_digits.append(low)
                j += 1
            else:
                break
        if len(run_digits) >= 8:
            out.append("".join(run_digits))
            if j < len(tokens) and not tokens[j][:1].isspace():
                out.append(" ")
            i = j
        else:
            out.append(tokens[i])
            i += 1
    return "".join(out)


def _collapse_spaced_digits(text: str) -> str:
    """Collapse obfuscated digit sequences like '0 9 1 2 . 3 4 5 . 6 7 8' -> '0912345678'."""
    return _SPACED_DIGITS_RX.sub(lambda m: re.sub(r"\D", "", m.group(1)), text)


def normalize_evasion(text: str) -> str:
    """Normalize common scammer evasion tricks (E4): zero-width, homoglyphs, spaced/word digits, obfuscated URLs."""
    t = unicodedata.normalize("NFKC", text)
    t = _ZERO_WIDTH.sub("", t)
    t = t.translate(_HOMOGLYPHS)
    t = _OBFUSCATED_DOT.sub(".", t)
    t = _collapse_spoken_digits(t)
    t = _collapse_spaced_digits(t)
    t = _STK_EVASION_RX.sub("STK", t)
    t = _SDT_EVASION_RX.sub("SDT", t)
    return t
