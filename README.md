# Ghép Mảnh — Điều tra viên AI Chống Lừa Đảo Tài Chính

> **MoMo TechDay 2026 | Imagine The Future Workspace — Human Centered. AI Powered.**

**Ghép Mảnh** là hệ thống AI đa bước giúp phát hiện tin nhắn lừa đảo tài chính tại Việt Nam bằng cách **ẩn danh thông tin cá nhân (PII)**, **chuẩn hóa văn bản lách luật**, **điều tra đa nguồn** và **ghép nối các báo cáo rời rạc thành đồ thị đường dây**.

---

## Link sản phẩm & Tài khoản dùng thử

* **Web App (Vercel):** https://momoapp-omega.vercel.app
* **Demo ghép 3 mảnh đường dây:** https://momoapp-omega.vercel.app/demo
* **Bảng điều phối Vận hành (Ops):** https://momoapp-omega.vercel.app/ops
* **Backend API & Swagger Docs (Render):** https://momoapp-hhky.onrender.com/docs

### Tài khoản dùng thử (Ban Giám Khảo)
Dùng để đăng nhập phân hệ **Bảng vận hành** (`/ops`):
* **Username:** `giamkhao`
* **Password:** `ghepmanh2026`

*(Tài khoản Giám khảo chỉ truy cập tập dữ liệu mô phỏng `[DEMO-RING]`, tách biệt hoàn toàn với dữ liệu tình nguyện viên thực tế).*

---

## Tính năng cốt lõi

1. **Ẩn danh PII & Khử nhiễu lách luật (`mask.py`, `extract.py`)**
   * Tự động che `[OTP]`, `[CCCD]`, `[EMAIL]`, `[TÊN]`, `[ĐỊA CHỈ]` bằng Microsoft Presidio + Regex tiếng Việt trước khi lưu trữ hoặc gửi LLM.
   * Chuẩn hóa ký tự ẩn zero-width, số điện thoại viết tách khoảng trắng (`0 9 1 2 . 3 4 5`), số đọc bằng chữ (`không chín một...`) và tên miền che dấu chấm (`[.]`).
2. **Điều tra viên AI đa bước (`agent/investigator.py`, `agent/tools.py`)**
   * Điều phối bằng **LangGraph** + **Mistral AI** (`ministral-14b/8b/3b`) + **Mistral OCR** (`mistral-ocr-latest`) + **Underthesea**.
   * Cô lập nội dung đầu vào trong `<UNTRUSTED_MESSAGE>` để chống Prompt Injection.
   * Kiểm chứng thụ động song song (đầu số nhà mạng, ngân hàng, RDAP/DNS tên miền, đối chiếu báo cáo cũ) và tự động fallback sang **Rules Engine** khi hết quota/không có API key.
3. **Đồ thị đường dây & Xếp hạng ưu tiên (`graph.py`)**
   * Dựng đồ thị hai phía bằng **NetworkX** nối các báo cáo qua thực thể dùng chung (SĐT, STK, URL).
   * Phát hiện biến thể tên miền giả mạo bằng **RapidFuzz** ($\ge 90\%$ tương đồng).
   * Chấm điểm `priority_score` (Khẩn / Cao / Thấp) cho đội ngũ vận hành tại `/ops`.
4. **5 Phân hệ Web (`frontend/`)**
   * `/` — Kiểm tra tin nhắn & OCR ảnh, AI X-Ray soi inline PII/thực thể, sao chép cảnh báo 1-click, lịch sử tra cứu cục bộ.
   * `/gui-tin` — Tình nguyện viên góp tin lừa đảo kèm xem trước bản tin đã che PII.
   * `/demo` — Storyboard 5 bước biến 3 mảnh tin nhắn rời rạc thành 1 đồ thị đường dây.
   * `/ops` — Bảng điều phối cụm đường dây kèm Mini-Graph và bộ lọc ưu tiên.
   * `/e3` — Thí nghiệm hành vi đo tỷ lệ dừng chuyển tiền giữa các dạng cảnh báo.

---

## Kiến trúc & Công nghệ

* **Frontend:** Next.js 15.5, React 19, TypeScript, Tailwind CSS, Framer Motion, `@xyflow/react` (React Flow), Recharts.
* **Backend:** FastAPI, LangGraph, Mistral AI SDK/HTTPX, NetworkX, RapidFuzz, Microsoft Presidio, Underthesea.
* **Database:** PostgreSQL (Supabase qua `psycopg`) với cơ chế tự động fallback sang SQLite WAL (`data.db` hoặc `/tmp/data.db` trên môi trường serverless).
* **Triển khai:** Frontend trên **Vercel** (`Root Directory: frontend`) + Backend Docker trên **Render** (`Dockerfile`, `render.yaml`).

---

## Cấu trúc thư mục

```text
momoapp/
├── app.py                  # FastAPI entrypoint, auth, rate limit, API endpoints
├── db.py                   # Unified PostgreSQL / SQLite database layer
├── mask.py                 # Ẩn danh PII (Presidio + Regex VN) & normalize_evasion()
├── extract.py              # Trích xuất thực thể Regex & chấm điểm rule-based
├── graph.py                # Đồ thị NetworkX + khớp mờ RapidFuzz + xếp hạng cụm
├── agent/                  # LangGraph Investigator, Mistral client, OCR, passive tools
├── frontend/               # Next.js 15.5 Web App (/, /gui-tin, /demo, /ops, /e3)
├── static/                 # Giao diện HTML tĩnh dự phòng khi chạy trực tiếp FastAPI
├── experiments/            # Bộ thí nghiệm định lượng E1–E4 & tập mẫu labels_sample.jsonl
├── tests/                  # Pytest API & regression tests
├── Dockerfile & render.yaml# Cấu hình deploy Backend trên Render
└── vercel.json             # Cấu hình Vercel
```

---

## Hướng dẫn chạy Local

### 1. Cấu hình biến môi trường
Sao chép `.env.example` thành `.env` ở thư mục gốc và điền các giá trị cần thiết (có thể để trống `MISTRAL_API_KEY` nếu chạy chế độ Rules Engine):

```bash
cp .env.example .env
```

### 2. Chạy Backend (Python 3.11+)
```bash
pip install -r requirements-full.txt
uvicorn app:app --reload --port 8000
```

### 3. Chạy Frontend (Node.js 20+)
Tạo file `frontend/.env.local` với nội dung `NEXT_PUBLIC_API_URL=http://127.0.0.1:8000`, sau đó chạy:
```bash
cd frontend
npm install
npm run dev
```
Truy cập `http://localhost:3000`.

---

## Kiểm thử & Thí nghiệm

```bash
# Chạy unit & API tests (không gọi LLM/mạng ngoài)
SKIP_LLM=1 SKIP_NETWORK_TOOLS=1 python -m pytest -v

# Chạy đánh giá trích xuất E2 & các thí nghiệm E1/E3/E4
python experiments/e2_benchmark.py
python experiments/run_experiments.py
```
