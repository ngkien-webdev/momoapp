import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from extract import extract_regex, score


def test_extract_regex():
    t = "Vietcombank: chuyển tiền STK 0123456789 hoặc gọi 0912 345 678 / +84 987.654.321, vào http://vcb-vn.xyz/login."
    e = extract_regex(t)
    assert e == {
        ("account", "0123456789"),
        ("phone", "0912345678"),
        ("phone", "0987654321"),
        ("url", "http://vcb-vn.xyz/login"),
    }, e
    assert score([e], [e]) == (1, 1, 1) and score([set()], [e])[1] == 0
