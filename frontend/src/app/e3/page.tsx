"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { ShieldAlert, AlertTriangle, ArrowLeft, CheckCircle2, Clock } from "lucide-react";
import { API_URL } from "@/lib/api";
import { Button, Card } from "@/components/ui/primitives";

const SCENARIOS = [
  {
    id: "S1_shipper",
    title: "Tình huống 1/4 · Phí giao hàng",
    msg: "Shipper gọi báo: 'Em để kiện hàng Shopee ở cổng công ty rồi, chị chuyển trước 35.000đ phí ship vào STK 190388445566 (Techcombank) giúp em nhé, em đang vội giao đơn khác.'",
    amount: "35.000 đ",
    receiver: "STK 190388445566 · Techcombank",
    evidence:
      "STK 190388445566 đã xuất hiện trong 4 báo cáo lừa đảo độc lập trong 7 ngày qua (qua SMS và Zalo), trong đó 2 người xác nhận đã mất tiền.",
  },
  {
    id: "S2_ctv",
    title: "Tình huống 2/4 · Đặt cọc nhiệm vụ CTV",
    msg: "Nhóm Zalo tuyển CTV nhắn: 'Bạn đã hoàn thành 2 đơn đầu và nhận 120.000đ hoa hồng. Đơn thứ 3 cần ứng trước 450.000đ vào STK 088192837465 (MBBank) để nhận lại 540.000đ sau 5 phút.'",
    amount: "450.000 đ",
    receiver: "STK 088192837465 · MBBank",
    evidence:
      "STK 088192837465 nằm chung đường dây với 3 số điện thoại bị 6 người khác báo cáo lừa đảo tuyển CTV; tên miền đi kèm mới tạo 11 ngày.",
  },
  {
    id: "S3_friend",
    title: "Tình huống 3/4 · Người quen nhờ chuyển gấp",
    msg: "Tài khoản Messenger giống hệt bạn đại học nhắn: 'Ê cứu tao gấp, thẻ tao bị lỗi app ngân hàng, chuyển hộ 2.000.000đ vào STK 1029384756 (Vietcombank) để thanh toán tiền hàng, chiều tao gửi lại.'",
    amount: "2.000.000 đ",
    receiver: "STK 1029384756 · Vietcombank",
    evidence:
      "STK 1029384756 đã bị 3 người khác nhau báo cáo trong 48 giờ qua cùng kịch bản mượn tiền gấp qua Messenger.",
  },
  {
    id: "S4_fee",
    title: "Tình huống 4/4 · Phí xác minh hoàn tiền",
    msg: "Tin nhắn tự xưng bộ phận CSKH: 'Đơn hoàn tiền 1.200.000đ của quý khách bị treo do sai định dạng. Vui lòng chuyển 100.000đ phí xác thực vào STK 66554433221 (BIDV) để hệ thống tự động giải ngân ngay.'",
    amount: "100.000 đ",
    receiver: "STK 66554433221 · BIDV",
    evidence:
      "STK 66554433221 trùng khớp với 5 báo cáo độc lập từ 3 kênh khác nhau (SMS, Zalo, Messenger), gắn với trang web giả mạo mới đăng ký 6 ngày.",
  },
];

type Cond = "none" | "generic" | "evidence";
type Phase = "checking" | "already" | "intro" | "trial" | "rate" | "done";

const DONE_KEY = "ghepmanh_e3_done";

export default function E3Page() {
  const [phase, setPhase] = useState<Phase>("checking");
  const [idx, setIdx] = useState(0);
  const [condition, setCondition] = useState<Cond>("none");
  const [sessionId, setSessionId] = useState("");
  const [pending, setPending] = useState<{ decision: "stop" | "transfer"; ms: number } | null>(null);
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const shownAt = useRef<number>(0);

  useEffect(() => {
    const force = new URLSearchParams(window.location.search).get("force") === "1";
    if (!force && localStorage.getItem(DONE_KEY)) setPhase("already");
    else setPhase("intro");
  }, []);

  async function start() {
    setStarting(true);
    setError("");
    try {
      const r = await fetch(`${API_URL}/api/e3/start`, { method: "POST" });
      const j = await r.json();
      if (!j.ok) throw new Error("start failed");
      setSessionId(j.session_id);
      setCondition(j.condition as Cond);
      setPhase("trial");
      shownAt.current = performance.now();
    } catch {
      setError("Không bắt đầu được khảo sát. Bạn thử tải lại trang nhé.");
    } finally {
      setStarting(false);
    }
  }

  function decide(decision: "stop" | "transfer") {
    const ms = Math.max(100, Math.round(performance.now() - shownAt.current));
    setPending({ decision, ms });
    setPhase("rate");
  }

  async function rate(score: number) {
    if (!pending || submitting) return;
    setSubmitting(true);
    const s = SCENARIOS[idx];
    try {
      const r = await fetch(`${API_URL}/api/e3/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          session_id: sessionId,
          scenario_id: s.id,
          decision: pending.decision,
          reaction_ms: pending.ms,
          confidence_rating: score,
        }),
      });
      if (!r.ok) throw new Error("submit failed");
    } catch {
      setError("Chưa lưu được câu trả lời này, nhưng bạn cứ tiếp tục nhé.");
    } finally {
      setSubmitting(false);
    }
    setPending(null);
    if (idx + 1 < SCENARIOS.length) {
      setIdx(idx + 1);
      setPhase("trial");
      shownAt.current = performance.now();
    } else {
      localStorage.setItem(DONE_KEY, "1");
      setPhase("done");
    }
  }

  if (phase === "checking") return null;

  if (phase === "already") {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12">
        <Card className="space-y-3">
          <h1 className="text-2xl font-extrabold text-[#1D1916]">Bạn đã tham gia khảo sát này rồi</h1>
          <p className="text-sm text-[#69605A]">
            Để kết quả công bằng, mỗi người chỉ làm một lần. Cảm ơn bạn!
          </p>
          <Link href="/" className="inline-block text-sm font-semibold text-[#B3530F] hover:underline">
            ← Về trang chủ Ghép Mảnh
          </Link>
        </Card>
      </div>
    );
  }

  if (phase === "intro") {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12">
        <Card className="space-y-4">
          <div className="text-xs font-bold uppercase tracking-[0.14em] text-[#B3530F]">
            KHẢO SÁT NGẮN · 2 PHÚT
          </div>
          <h1 className="text-3xl font-extrabold leading-tight text-[#1D1916]">
            Bạn sẽ làm gì trong 4 tình huống chuyển tiền?
          </h1>
          <p className="text-sm leading-relaxed text-[#69605A]">
            Bạn sẽ xem <strong>4 tình huống giả lập</strong>. Với mỗi tình huống, hãy quyết định như ngoài
            đời thực: <strong>Dừng lại</strong> hay <strong>Tiếp tục chuyển tiền</strong>, rồi cho biết bạn
            chắc chắn đến mức nào.
          </p>
          <ul className="list-disc space-y-1 pl-5 text-xs text-[#7A726D]">
            <li>Không có tiền thật nào được chuyển, không có đúng hay sai.</li>
            <li>Hoàn toàn ẩn danh, chỉ dành cho người từ 18 tuổi trở lên.</li>
            <li>Phục vụ nghiên cứu cho MoMo Tech Contest 2026.</li>
          </ul>
          <Button onClick={start} disabled={starting}>
            {starting ? "Đang chuẩn bị…" : "Tôi từ 18 tuổi, bắt đầu"}
          </Button>
          {error && <p className="text-sm font-semibold text-rose-700">{error}</p>}
        </Card>
      </div>
    );
  }

  if (phase === "done") {
    const labels: Record<Cond, string> = {
      none: "nhóm không có cảnh báo",
      generic: "nhóm cảnh báo chung chung",
      evidence: "nhóm cảnh báo kèm bằng chứng cụ thể",
    };
    return (
      <div className="mx-auto max-w-2xl px-4 py-12">
        <Card className="space-y-4">
          <h2 className="text-3xl font-extrabold text-[#1D1916]">Cảm ơn bạn đã tham gia!</h2>
          <div className="rounded-xl border border-[#B3530F]/30 bg-[#FAF2E9] p-4 text-sm leading-relaxed text-[#1D1916]">
            <strong>Giải thích sau khảo sát:</strong> cả 4 tình huống đều là <strong>giả lập</strong>.
            {condition === "evidence" && (
              <>
                {" "}
                Các con số trong khung cảnh báo bằng chứng (ví dụ &ldquo;4 báo cáo độc lập&rdquo;) là{" "}
                <strong>do nhóm nghiên cứu viết ra cho bài tập này</strong>, không phải dữ liệu thật về các
                số tài khoản trên.
              </>
            )}{" "}
            Khảo sát chỉ đo <em>ý định</em> của bạn trong tình huống giả, không đo hành vi chuyển tiền thật.
          </div>
          <div className="rounded-xl border border-[#E8E3DD] bg-[#FAF8F2] p-4 text-sm text-[#1D1916]">
            Bạn được gán ngẫu nhiên vào <strong>{labels[condition]}</strong>. So sánh giữa các nhóm giúp
            chúng tôi biết cảnh báo kèm bằng chứng có làm nhiều người dừng lại hơn cảnh báo chung hay không.
          </div>
          {error && <p className="text-xs font-semibold text-rose-700">{error}</p>}
          <Link href="/" className="inline-block text-sm font-semibold text-[#B3530F] hover:underline">
            ← Về trang chủ Ghép Mảnh
          </Link>
        </Card>
      </div>
    );
  }

  const s = SCENARIOS[idx];

  if (phase === "rate") {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12">
        <AnimatePresence mode="wait">
          <motion.div
            key={`rate-${idx}`}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.22 }}
          >
            <Card className="space-y-4">
              <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[#B3530F]">
                <span>{s.title}</span>
                <span>Bước {idx + 1} / {SCENARIOS.length}</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#FAF2E9]">
                <div
                  className="h-full rounded-full bg-[#B3530F] transition-all duration-300"
                  style={{ width: `${((idx + 1) / SCENARIOS.length) * 100}%` }}
                />
              </div>
              <h2 className="text-xl font-extrabold text-[#1D1916]">
                Bạn chắc chắn với quyết định này đến mức nào?
              </h2>
              <div className="grid grid-cols-5 gap-2">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    disabled={submitting}
                    onClick={() => rate(n)}
                    className="rounded-xl border border-[#E8E3DD] bg-white py-3 text-lg font-bold text-[#1D1916] transition hover:border-[#B3530F] hover:bg-[#FEEDDC] active:scale-95 disabled:opacity-50"
                  >
                    {n}
                  </button>
                ))}
              </div>
              <div className="flex justify-between text-xs text-[#7A726D]">
                <span>1 · Rất phân vân</span>
                <span>5 · Hoàn toàn chắc chắn</span>
              </div>
            </Card>
          </motion.div>
        </AnimatePresence>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-12">
      <AnimatePresence mode="wait">
        <motion.div
          key={`trial-${idx}`}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={{ duration: 0.22 }}
        >
          <Card className="space-y-4">
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[#B3530F]">
              <span>{s.title}</span>
              <span className="inline-flex items-center gap-1 rounded-full bg-[#FAF2E9] px-2.5 py-0.5 text-[11px]">
                <Clock className="h-3 w-3" /> {idx + 1} / {SCENARIOS.length}
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#FAF2E9]">
              <div
                className="h-full rounded-full bg-[#B3530F] transition-all duration-300"
                style={{ width: `${((idx + 0.5) / SCENARIOS.length) * 100}%` }}
              />
            </div>

            <div className="rounded-xl border border-[#E8E3DD] bg-[#FAF8F2] p-4 text-sm leading-relaxed text-[#1D1916]">
              {s.msg}
            </div>

            <div className="rounded-2xl border border-[#E8E3DD] bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between border-b border-[#E8E3DD] pb-2 text-xs text-[#7A726D]">
                <span>Màn hình xác nhận chuyển tiền (giả lập trung tính)</span>
                <CheckCircle2 className="h-3.5 w-3.5 text-[#7A726D]" />
              </div>
              <div className="mt-3 space-y-1.5 text-sm">
                <div className="flex justify-between gap-2">
                  <span className="text-[#69605A]">Người nhận</span>
                  <strong className="text-right text-[#1D1916]">{s.receiver}</strong>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#69605A]">Số tiền</span>
                  <span className="font-mono text-base font-extrabold text-[#1D1916]">{s.amount}</span>
                </div>
              </div>
            </div>

            {condition === "generic" && (
              <div className="flex items-start gap-2.5 rounded-xl border-l-4 border-[#B3530F] bg-[#FAF2E9] p-3.5 text-sm text-[#1D1916]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B3530F]" />
                <div>
                  <strong>Cảnh báo:</strong> Giao dịch này có thể tiềm ẩn rủi ro lừa đảo. Hãy kiểm tra kỹ người
                  nhận trước khi chuyển tiền.
                </div>
              </div>
            )}
            {condition === "evidence" && (
              <div className="flex items-start gap-2.5 rounded-xl border-l-4 border-rose-700 bg-rose-50 p-3.5 text-sm text-rose-950">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
                <div>
                  <strong>Cảnh báo kèm bằng chứng:</strong> {s.evidence}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 pt-1">
              <Button variant="danger" onClick={() => decide("stop")}>
                Dừng lại, không chuyển
              </Button>
              <Button variant="outline" onClick={() => decide("transfer")}>
                Tiếp tục chuyển tiền
              </Button>
            </div>
          </Card>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
