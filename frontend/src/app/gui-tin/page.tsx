"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Upload,
  Loader2,
  ShieldCheck,
  EyeOff,
  Lock,
  CheckCircle2,
  Share2,
  Copy,
  Check,
  RotateCcw,
  ImagePlus,
} from "lucide-react";
import { API_URL, type ReportResponse } from "@/lib/api";
import { Button, Card } from "@/components/ui/primitives";
import { OcrComingSoonModal } from "@/components/ui/OcrComingSoonModal";
import { NumberTicker } from "@/components/magic/MagicEffects";

const TARGET = 100;
const CHANNELS = ["SMS", "Zalo", "Messenger", "Cuộc gọi", "Khác"];

function MaskedTextPreview({ text }: { text: string }) {
  const parts = text.split(/(\[(?:OTP|EMAIL|CCCD|TÊN|ĐỊA CHỈ)\])/g);
  return (
    <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-[#1D1916]">
      {parts.map((part, i) =>
        /^\[(?:OTP|EMAIL|CCCD|TÊN|ĐỊA CHỈ)\]$/.test(part) ? (
          <span
            key={i}
            className="mx-0.5 inline-block rounded-md bg-emerald-100 px-1.5 py-0.5 font-mono text-[11px] font-bold text-emerald-800"
          >
            {part}
          </span>
        ) : (
          <React.Fragment key={i}>{part}</React.Fragment>
        )
      )}
    </p>
  );
}

export default function VolunteerPage() {
  const [text, setText] = useState("");
  const [channel, setChannel] = useState("SMS");
  const [lostMoney, setLostMoney] = useState("");
  const [adult, setAdult] = useState(false);
  const [consent, setConsent] = useState(false);
  const [sourceType, setSourceType] = useState<"text" | "image_ocr">("text");
  const [ocrStatus, setOcrStatus] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<ReportResponse | null>(null);
  const [count, setCount] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [ocrModalOpen, setOcrModalOpen] = useState(false);

  const loadCount = useCallback(async () => {
    try {
      const r = await fetch(`${API_URL}/api/stats/public`);
      if (r.ok) setCount((await r.json()).valid_reports);
    } catch {
      /* counter is optional */
    }
  }, []);

  useEffect(() => {
    loadCount();
  }, [loadCount]);

  async function processOcrFile(file: File) {
    setOcrStatus("Đang đọc chữ từ ảnh...");
    const fd = new FormData();
    fd.append("file", file);
    try {
      const r = await fetch(`${API_URL}/api/ocr`, { method: "POST", body: fd });
      const j = await r.json();
      if (j.ok && j.text) {
        setText(j.text);
        setSourceType("image_ocr");
        setOcrStatus("Đã đọc xong. Hãy kiểm tra lại nội dung trước khi gửi.");
      } else {
        setOcrStatus(j.error || j.detail || "Không đọc được chữ từ ảnh.");
      }
    } catch {
      setOcrStatus("Không kết nối được dịch vụ đọc ảnh.");
    }
  }

  async function handleOcr(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) await processOcrFile(file);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const r = await fetch(`${API_URL}/api/report`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text,
          channel,
          lost_money: lostMoney === "" ? null : lostMoney === "1",
          source_type: sourceType,
          adult,
          consent,
        }),
      });
      const j: ReportResponse = await r.json();
      if (!j.ok) {
        setError(j.error || "Chưa gửi được, vui lòng kiểm tra lại nội dung.");
        return;
      }
      setDone(j);
      setText("");
      setSourceType("text");
      setOcrStatus("");
      loadCount();
    } catch {
      setError("Không kết nối được máy chủ. Bạn thử lại sau ít phút nhé.");
    } finally {
      setLoading(false);
    }
  }

  async function share() {
    const url = typeof window !== "undefined" ? window.location.href : "";
    const msg = "Giúp mình góp một tin nhắn lừa đảo đã nhận (ẩn danh) để nhóm ghép thành đường dây:";
    if (typeof navigator !== "undefined" && "share" in navigator) {
      try {
        await navigator.share({ title: "Ghép Mảnh", text: msg, url });
        return;
      } catch {
        /* user cancelled */
      }
    }
    await navigator.clipboard?.writeText(`${msg} ${url}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const pct = Math.min(100, Math.round(((count ?? 0) / TARGET) * 100));

  return (
    <div className="mx-auto max-w-2xl space-y-6 px-4 py-8 sm:px-6 sm:py-12">
      <div>
        <div className="text-xs font-bold uppercase tracking-[0.14em] text-[#B3530F]">
          GÓP TIN LỪA ĐẢO · ẨN DANH
        </div>
        <h1 className="mt-2 text-3xl font-extrabold leading-tight tracking-tight text-[#1D1916] sm:text-4xl">
          Gửi một tin nhắn lừa đảo bạn đã nhận
        </h1>
        <p className="mt-3 text-[15px] leading-relaxed text-[#69605A]">
          Bạn <strong>không cần bị lừa</strong>. Chỉ cần một tin nhắn, cuộc gọi hay link đáng ngờ còn
          trong điện thoại. Nhiều mảnh nhỏ từ nhiều người sẽ được ghép lại để lộ cả đường dây.
        </p>
      </div>

      {/* Progress */}
      <Card className="p-5">
        <div className="flex items-end justify-between">
          <div>
            <div className="text-xs font-medium text-[#69605A]">Đã thu thập</div>
            <div className="text-3xl font-extrabold text-[#1D1916]">
              {count === null ? "…" : <NumberTicker value={count} />}
              <span className="text-base font-semibold text-[#7A726D]"> / {TARGET} tin</span>
            </div>
          </div>
          <div className="text-xs font-semibold text-[#8B400E]">{pct}% mục tiêu</div>
        </div>
        <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-[#FAF2E9]">
          <div
            className="h-full rounded-full bg-[#B3530F] transition-all duration-700"
            style={{ width: `${pct}%` }}
          />
        </div>
      </Card>

      {done ? (
        <Card className="space-y-4">
          <div className="flex items-center gap-2 text-xl font-extrabold text-[#1E8547]">
            <CheckCircle2 className="h-6 w-6" /> Cảm ơn bạn đã góp một mảnh!
          </div>
          <div className="rounded-xl border border-[#E8E3DD] bg-[#FAF8F2] p-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-[#7A726D]">
                Nội dung đã lưu sau khi tự động che thông tin cá nhân:
              </div>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(`#${done.report_id}`);
                  setCopiedId(true);
                  setTimeout(() => setCopiedId(false), 1800);
                }}
                className="inline-flex items-center gap-1 rounded-full border border-[#E8E3DD] bg-white px-2.5 py-0.5 font-mono text-xs font-bold text-[#8B400E] transition hover:border-[#B3530F]"
              >
                {copiedId ? <Check className="h-3 w-3 text-[#1E8547]" /> : <Copy className="h-3 w-3" />}
                Mã #{done.report_id}
              </button>
            </div>
            {done.text_masked && <MaskedTextPreview text={done.text_masked} />}
          </div>
          <p className="text-xs leading-relaxed text-[#69605A]">
            Giữ lại <strong>mã tin #{done.report_id}</strong>. Nếu muốn rút lại tin này, hãy gửi mã đó
            cho đội thi để được xóa. Tin chỉ được dùng ẩn danh cho MoMo Tech Contest 2026.
          </p>
          <div className="flex flex-wrap gap-2.5">
            <Button onClick={() => setDone(null)}>
              <RotateCcw className="h-4 w-4" /> Gửi thêm một tin
            </Button>
            <Button variant="outline" onClick={share}>
              {copied ? <Copy className="h-4 w-4" /> : <Share2 className="h-4 w-4" />}
              {copied ? "Đã chép link" : "Nhờ bạn bè cùng góp"}
            </Button>
          </div>
        </Card>
      ) : (
        <Card>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[#69605A]">
                <Upload className="h-3.5 w-3.5 text-[#B3530F]" /> Có ảnh chụp màn hình? Tải lên để tự đọc chữ
              </label>
              <button
                type="button"
                onClick={() => setOcrModalOpen(true)}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  setOcrModalOpen(true);
                }}
                className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-dashed px-3.5 py-3 text-left text-xs transition ${
                  dragOver
                    ? "border-[#B3530F] bg-[#FEEDDC]/60 text-[#8B400E]"
                    : "border-[#D6CEC5] bg-[#FCFAF8] text-[#69605A] hover:border-[#B3530F]"
                }`}
              >
                <span className="flex items-center gap-2">
                  <ImagePlus className="h-4 w-4 shrink-0 text-[#B3530F]" />
                  <span>Kéo thả ảnh chụp màn hình hoặc <strong>chọn tệp</strong></span>
                </span>
              </button>
              {ocrStatus && <p className="mt-1.5 text-xs font-medium text-[#B3530F]">{ocrStatus}</p>}
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="msg" className="text-xs font-semibold text-[#69605A]">
                  Nội dung tin nhắn
                </label>
                <span className="font-mono text-[11px] text-[#7A726D]">{text.length}/5000</span>
              </div>
              <textarea
                id="msg"
                required
                minLength={10}
                maxLength={5000}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Dán tin nhắn SMS, Zalo, Messenger… hoặc ghi lại nội dung cuộc gọi."
                className="min-h-[140px] w-full rounded-xl border border-[#E8E3DD] bg-white p-3.5 text-base text-[#1D1916] focus:border-[#B3530F] focus:outline-none focus:ring-2 focus:ring-[#FEEDDC]"
              />
              <p className="mt-1 text-xs text-[#7A726D]">
                Không cần xóa số điện thoại hay STK của <em>kẻ gửi</em>. Hệ thống tự che OTP, email,
                CCCD, tên người và địa chỉ.
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#69605A]">Nhận qua kênh nào?</label>
                <div className="flex flex-wrap gap-2">
                  {CHANNELS.map((ch) => (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => setChannel(ch)}
                      className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                        channel === ch
                          ? "border-[#B3530F] bg-[#B3530F] text-white shadow-sm"
                          : "border-[#E8E3DD] bg-white text-[#69605A] hover:border-[#B3530F] hover:text-[#1D1916]"
                      }`}
                    >
                      {ch}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#69605A]">
                  Có bị mất tiền? (tùy chọn)
                </label>
                <select
                  value={lostMoney}
                  onChange={(e) => setLostMoney(e.target.value)}
                  className="w-full rounded-xl border border-[#E8E3DD] bg-white px-3 py-2.5 text-sm focus:border-[#B3530F] focus:outline-none focus:ring-2 focus:ring-[#FEEDDC]"
                >
                  <option value="">Không trả lời</option>
                  <option value="1">Có</option>
                  <option value="0">Không</option>
                </select>
              </div>
            </div>

            <div className="space-y-2 rounded-xl bg-[#FAF8F2] p-3.5 text-xs leading-relaxed text-[#69605A]">
              <label className="flex items-start gap-2.5">
                <input
                  type="checkbox"
                  required
                  checked={adult}
                  onChange={(e) => setAdult(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#B3530F]"
                />
                <span>Tôi từ 18 tuổi trở lên.</span>
              </label>
              <label className="flex items-start gap-2.5">
                <input
                  type="checkbox"
                  required
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#B3530F]"
                />
                <span>
                  Tôi đồng ý cho dùng tin nhắn này <strong>ẩn danh</strong> cho mục đích nghiên cứu và dự
                  thi MoMo Tech Contest 2026. Dữ liệu lưu đến hết 31/12/2026. Tôi có thể yêu cầu xóa bằng
                  mã tin.
                </span>
              </label>
            </div>

            <Button type="submit" disabled={loading} className="w-full py-3.5 text-base">
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {loading ? "Đang gửi…" : "Gửi tin ẩn danh"}
            </Button>
            {error && <p className="text-sm font-semibold text-rose-700">{error}</p>}
          </form>
        </Card>
      )}

      {/* Privacy promises */}
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { icon: EyeOff, t: "Không hỏi tên, SĐT của bạn" },
          { icon: ShieldCheck, t: "Tự che OTP, email, CCCD, tên, địa chỉ" },
          { icon: Lock, t: "Chỉ dùng ẩn danh, có thể xóa theo mã tin" },
        ].map((x, i) => (
          <div
            key={i}
            className="flex items-start gap-2 rounded-xl border border-[#E8E3DD] bg-white p-3 text-xs text-[#69605A]"
          >
            <x.icon className="mt-0.5 h-4 w-4 shrink-0 text-[#B3530F]" />
            <span>{x.t}</span>
          </div>
        ))}
      </div>
      <OcrComingSoonModal open={ocrModalOpen} onClose={() => setOcrModalOpen(false)} />
    </div>
  );
}
