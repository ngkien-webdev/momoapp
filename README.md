# Ghép Mảnh — Điều tra viên AI chống lừa đảo (MoMo Tech Contest 2026)

> **Mỗi người chỉ thấy một mảnh — ghép lại mới thấy đường dây.**

## 1. Kiến trúc & Công nghệ (ghi đúng trạng thái thực tế)

### Đang chạy trong luồng chính
- **AI Agent & LLM:** **LangGraph** (`StateGraph` 5 nút: `normalize_nlp → extract_entities → grounding_filter → passive_tools → synthesize_warning`) kết hợp **Mistral AI** (`ministral-14b-2512`, xoay vòng dự phòng `ministral-8b-2512` / `ministral-3b-2512`, có giới hạn ngân sách LLM/phút và thông báo minh bạch khi chuyển sang chế độ quy tắc).
- **Ẩn danh hóa PII & NLP tiếng Việt:** **Microsoft Presidio** (`PatternRecognizer` + `AnonymizerEngine`) + **Underthesea** (tokenize & NER) + quy tắc che OTP, email, CCCD, tên người và địa chỉ.
- **Ghép thực thể & Đồ thị:** **NetworkX** (connected components, degree centrality) + **RapidFuzz** (khớp mờ ≥ 90% cho tên miền/tài khoản lách lọc).
- **Backend & Cơ sở dữ liệu:** Python 3.11 + **FastAPI** (Swagger `/docs`), adapter kép **Supabase PostgreSQL (`psycopg`)** và SQLite WAL (local/CI). Dữ liệu mẫu (`is_demo = 1`) tách biệt hoàn toàn khỏi dữ liệu thật (`is_demo = 0`).
- **Frontend:** **Next.js 15.5 + React 19 + TypeScript + Tailwind CSS**, **React Flow** (`@xyflow/react`), **Recharts**, **Framer Motion** (hiệu ứng kiểu Magic UI / React Bits / Tremor).
- **Thí nghiệm & Kiểm thử:** **Pandas + NumPy** (`experiments/run_experiments.py`, `experiments/e2_benchmark.py` tính P/R/F1, Cohen's κ, Wilson 95% CI), **Pytest + HTTPX** (`tests/`), **Docker / Render / Vercel / GitHub Actions CI**.

### Mô-đun mở rộng tùy chọn (có fallback sẵn)
- **PaddleOCR** (`requirements-ml.txt`): tự động fallback sang **Mistral OCR** (`mistral-ocr-latest`) nếu chưa cài PaddleOCR.
- **Sentence Transformers & `pgvector`** (`agent/embeddings.py`, `supabase/schema.sql`): đã chuẩn bị schema và module nhúng 384 chiều, có fallback nhẹ khi không cài PyTorch.
- **Sentry:** tự kích hoạt khi cấu hình biến `SENTRY_DSN`.

## 2. Các trang & Tài khoản dùng thử
- `/` — Kiểm tra tin nhắn, tải ảnh OCR, xem hồ sơ phân tích & cảnh báo kèm bằng chứng.
- `/gui-tin` — Form gọn cho tình nguyện viên góp tin ẩn danh (có bộ đếm tiến độ & mã tin để rút lại).
- `/demo` — Khoảnh khắc Demo 3 màn hình điện thoại (SMS, Zalo, Messenger), hỗ trợ trình chiếu 5 bước bằng phím `←` / `→`.
- `/ops` — Bảng điều phối đường dây:
  - **Tài khoản Ban giám khảo (chỉ xem dữ liệu mẫu):** `giamkhao` / `ghepmanh2026`.
  - **Tài khoản Đội vận hành (xem dữ liệu thật):** cấu hình riêng qua biến `OPS_USER` / `OPS_PASS` trên môi trường deploy, không lưu trong mã nguồn.
- `/e3` — Thí nghiệm E3 (gán điều kiện cân bằng phía server, chống làm lặp, đo thời gian & mức tự tin, có màn giải thích sau thí nghiệm).

## 3. Cách chạy cục bộ (Local)

### Backend (FastAPI)
```bash
cd ghep-manh
pip install -r requirements-full.txt   # hoặc requirements.txt (bản gọn cho Vercel)
copy .env.example .env
# Điền MISTRAL_API_KEY (và OPS_USER/OPS_PASS nếu cần xem dữ liệu thật)
uvicorn app:app --host 127.0.0.1 --port 8000 --reload
```

### Frontend (Next.js)
```bash
cd ghep-manh/frontend
npm install
npm run dev
```

### Kiểm thử & Chạy benchmark
```bash
pytest tests/ -v
python experiments/e2_benchmark.py --data experiments/labels_sample.jsonl --offline --markdown
python experiments/run_experiments.py --exp all
```

## 4. Khai báo tài sản, thư viện mở & công cụ AI
- **Thư viện mở:** FastAPI, Uvicorn, Pydantic, LangGraph, NetworkX, RapidFuzz, Underthesea, Microsoft Presidio, Pandas, NumPy, Psycopg, Pytest, Next.js, React, Tailwind CSS, React Flow, Recharts, Framer Motion, Lucide React.
- **API AI:** Mistral AI (`ministral-14b-2512`, `ministral-8b-2512`, `ministral-3b-2512`, `mistral-ocr-latest`).
- **Công cụ AI hỗ trợ phát triển:** Antigravity (Google DeepMind) hỗ trợ thiết kế, lập trình và kiểm thử.
- **Tài sản có sẵn:** Không sử dụng bộ dữ liệu bên thứ ba; dữ liệu demo chỉ là kịch bản minh họa và được gắn cờ `is_demo = 1` tách biệt khỏi số liệu thật.
