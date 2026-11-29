"""OCR Service: PaddleOCR (primary, Vietnamese + angle_cls for E4) with Mistral OCR fallback."""
import io
import os
import tempfile
from typing import Optional, Tuple

from agent.mistral_client import ocr_image as mistral_ocr_image
from agent.tools import parse_vietqr_emv


def _decode_vietqr_from_bytes(image_bytes: bytes) -> Optional[str]:
    """Attempt to decode VietQR EMVCo code from screenshot bytes using OpenCV."""
    try:
        import cv2  # type: ignore
        import numpy as np  # type: ignore

        arr = np.frombuffer(image_bytes, dtype=np.uint8)
        img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
        if img is None:
            return None
        detector = cv2.QRCodeDetector()
        data, _, _ = detector.detectAndDecode(img)
        if not data:
            return None
        parsed = parse_vietqr_emv(data)
        if not parsed:
            return None
        return f"[VietQR] STK {parsed['account']} {parsed['bank_name']}"
    except Exception:
        return None

_PADDLE_INSTANCE = None


def _get_paddle():
    global _PADDLE_INSTANCE
    if _PADDLE_INSTANCE is not None:
        return _PADDLE_INSTANCE
    if os.environ.get("USE_PADDLE_OCR", "1") != "1":
        return None
    try:
        from paddleocr import PaddleOCR  # type: ignore

        _PADDLE_INSTANCE = PaddleOCR(use_angle_cls=True, lang="vi", show_log=False)
        return _PADDLE_INSTANCE
    except Exception:
        return None


def extract_text_from_image(image_bytes: bytes, mime_type: str = "image/png") -> Tuple[str, str]:
    """Return (extracted_text, engine_used). Decodes VietQR if present, tries PaddleOCR then Mistral OCR."""
    qr_note = _decode_vietqr_from_bytes(image_bytes)
    ocr = _get_paddle()
    if ocr is not None:
        suffix = ".png" if "png" in mime_type else ".jpg"
        with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
            tmp.write(image_bytes)
            tmp_path = tmp.name
        try:
            result = ocr.ocr(tmp_path, cls=True)
            lines = []
            for block in result or []:
                for item in block or []:
                    if item and len(item) >= 2 and item[1]:
                        lines.append(str(item[1][0]))
            text = "\n".join(lines).strip()
            if text:
                if qr_note and qr_note not in text:
                    text = f"{text}\n{qr_note}"
                return text, "paddleocr+vietqr" if qr_note else "paddleocr"
        finally:
            if os.path.exists(tmp_path):
                os.remove(tmp_path)

    text = mistral_ocr_image(image_bytes, mime_type=mime_type)
    if qr_note and qr_note not in text:
        text = f"{text}\n{qr_note}".strip()
    return text, "mistral_ocr+vietqr" if qr_note else "mistral_ocr"
