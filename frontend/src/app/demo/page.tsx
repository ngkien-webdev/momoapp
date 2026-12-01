"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  GitMerge,
  Loader2,
  ShieldAlert,
  Wifi,
  Battery,
  Signal,
  Phone,
  Video,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Check,
  Sparkles,
  RotateCcw,
  Presentation,
  AlertTriangle,
} from "lucide-react";
import { API_URL, modeLabel, type AnalysisMode, type GraphEdgeDTO, type GraphNodeDTO } from "@/lib/api";
import { Button } from "@/components/ui/primitives";
import { ScamGraph } from "@/components/ScamGraph";
import { BorderBeam } from "@/components/magic/MagicEffects";

const INITIAL_PHONES = [
  {
    id: 1,
    channel: "SMS" as const,
    sender: "Giao Hàng Nhanh (ẩn danh)",
    sub: "Tin nhắn văn bản · Hôm nay 09:14",
    time: "09:14",
    badge: "Mảnh #1 · SMS",
    scenario: "Phí ship 28.000đ — trông rất vô hại",
    text: "Em giao đơn hàng của anh/chị ở cổng mà gọi không nghe máy. Anh/chị chuyển tạm phí ship 28.000đ vào STK 190388445566 Techcombank rồi nhắn Zalo 0912.345.678 em gửi hàng lại nhé.",
  },
  {
    id: 2,
    channel: "Zalo" as const,
    sender: "Trâm Anh · HR CTV",
    sub: "Vừa mới truy cập",
    time: "14:22",
    badge: "Mảnh #2 · Zalo",
    scenario: "Tuyển CTV làm nhiệm vụ online",
    text: "Chào bạn, bên mình tuyển CTV đánh giá sản phẩm tại nhà thu nhập 300k/ngày. Bạn đăng ký nhận nhiệm vụ tại https://shopee-ctv-vn.xyz/reg hoặc gọi hỗ trợ 0912 345 678.",
  },
  {
    id: 3,
    channel: "Messenger" as const,
    sender: "CSKH Hoàn Tiền 24/7",
    sub: "Đang hoạt động",
    time: "16:05",
    badge: "Mảnh #3 · Messenger",
    scenario: "Thông báo treo tiền hoàn 1,5 triệu",
    text: "Tài khoản của bạn bị tạm giữ khoản hoàn tiền 1.500.000đ. Vui lòng xác minh lại tại shopee-ctv-vn.xyz/xacminh và nộp phí kích hoạt vào tài khoản 190388445566 (TCB).",
  },
];

const STAGES = [
  { step: 1, title: "1. Ba mảnh rời rạc", desc: "Mỗi nạn nhân chỉ thấy một tin nhắn riêng lẻ trên một kênh khác nhau — trông rất dễ tin." },
  { step: 2, title: "2. Ẩn danh & Quét AI", desc: "LangGraph che thông tin cá nhân, chuẩn hóa lách lọc và trích xuất SĐT, STK, tên miền." },
  { step: 3, title: "3. Ghép đồ thị", desc: "NetworkX nối các báo cáo độc lập khi chúng chia sẻ cùng thực thể (hoặc tên miền gần giống)." },
  { step: 4, title: "4. Lộ đường dây", desc: "Cùng 1 SĐT, 1 STK và 1 tên miền đứng sau cả 3 kịch bản tưởng như không liên quan." },
  { step: 5, title: "5. Cảnh báo kèm bằng chứng", desc: "Người thứ 4 sắp chuyển tiền sẽ thấy ngay bằng chứng cụ thể trước khi bấm xác nhận." },
];

interface DemoResult {
  shared_entities: { type: string; value: string; messages: number[] }[];
  graph: { nodes: GraphNodeDTO[]; edges: GraphEdgeDTO[] };
  analysis_mode?: AnalysisMode;
}

function HighlightedBubbleText({ text, highlights }: { text: string; highlights: string[] }) {
  if (!highlights.length) return <>{text}</>;
  const patterns = highlights
    .filter((h) => h.length >= 6)
    .map((h) => (/^\d+$/.test(h) ? h.split("").join("[\\s.\\-]*") : h.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  if (!patterns.length) return <>{text}</>;
  const splitRx = new RegExp(`(${patterns.join("|")})`, "gi");
  const testRx = new RegExp(`^(?:${patterns.join("|")})$`, "i");
  const parts = text.split(splitRx);
  return (
    <>
      {parts.map((part, i) =>
        testRx.test(part) ? (
          <mark
            key={i}
            className="rounded bg-[#B3530F] px-1 py-0.5 font-mono text-[12px] font-bold text-white shadow-sm"
          >
            {part}
          </mark>
        ) : (
          <React.Fragment key={i}>{part}</React.Fragment>
        )
      )}
    </>
  );
}

export default function DemoPage() {
  const [msgs, setMsgs] = useState<string[]>(INITIAL_PHONES.map((p) => p.text));
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [res, setRes] = useState<DemoResult | null>(null);
  const [stage, setStage] = useState<number>(1);
  const graphRef = useRef<HTMLDivElement>(null);
  const comparisonRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!res) return;
    const timer = setTimeout(() => {
      if (stage === 4) {
        graphRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      } else if (stage === 5) {
        comparisonRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }, 120);
    return () => clearTimeout(timer);
  }, [stage, res]);

  const runMerge = useCallback(async (currentMsgs: string[]) => {
    setEditingIdx(null);
    setLoading(true);
    setStage(2);
    try {
      const r = await fetch(`${API_URL}/api/demo/merge`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: currentMsgs }),
      });
      const data: DemoResult = await r.json();
      setRes(data);
      setStage(4);
    } finally {
      setLoading(false);
    }
  }, []);

  const handleReset = () => {
    setMsgs(INITIAL_PHONES.map((p) => p.text));
    setEditingIdx(null);
    setRes(null);
    setStage(1);
  };

  // Presentation keyboard navigation: Left / Right arrows step through the 5-stage story
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (editingIdx !== null) return;
      if (e.key === "ArrowRight") {
        e.preventDefault();
        if (stage === 1 && !res) {
          runMerge(msgs);
        } else {
          setStage((s) => Math.min(5, s + 1));
        }
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setStage((s) => Math.max(1, s - 1));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editingIdx, stage, res, msgs, runMerge]);

  const sharedValues = stage >= 3 ? (res?.shared_entities || []).map((s) => s.value) : [];
  const currentStage = STAGES[stage - 1];

  return (
    <div className="mx-auto max-w-6xl space-y-7 px-4 py-9 sm:px-6">
      {/* Header + Presentation Controls */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-3xl">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[#FEEDDC] px-3 py-1 text-xs font-bold text-[#8B400E]">
            <Presentation className="h-3.5 w-3.5 text-[#B3530F]" />
            KHOẢNH KHẮC DEMO · PHÍM ← / → ĐỂ TRÌNH CHIẾU 5 BƯỚC
          </div>
          <h1 className="mt-2.5 text-3xl font-extrabold tracking-tight text-[#1D1916] sm:text-4xl">
            Ba người khác nhau, ba kênh khác nhau — cùng một đường dây.
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#69605A]">
            Dữ liệu bên dưới là kịch bản minh họa để trình chiếu luồng ghép mảnh. Bấm{" "}
            <strong>Ghép Mảnh bằng AI</strong> hoặc dùng phím mũi tên để đi qua từng bước.
          </p>
        </div>
        <Button variant="outline" onClick={handleReset}>
          <RotateCcw className="h-4 w-4" /> Đặt lại mẫu
        </Button>
      </div>

      {/* 5-step Storyboard Bar */}
      <div className="editorial-card rounded-2xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {STAGES.map((st) => (
              <button
                key={st.step}
                onClick={() => {
                  if (st.step >= 2 && !res && !loading) runMerge(msgs);
                  else setStage(st.step);
                }}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  stage === st.step
                    ? "bg-[#B3530F] text-white"
                    : "bg-[#FAF8F2] text-[#69605A] hover:bg-[#FEEDDC] hover:text-[#8B400E]"
                }`}
              >
                {st.title}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              onClick={() => setStage((s) => Math.max(1, s - 1))}
              disabled={stage <= 1}
              className="px-3 py-1.5 text-xs"
            >
              <ChevronLeft className="h-4 w-4" /> Trước
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                if (stage === 1 && !res) runMerge(msgs);
                else setStage((s) => Math.min(5, s + 1));
              }}
              disabled={stage >= 5}
              className="px-3 py-1.5 text-xs"
            >
              Tiếp <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
        <p className="mt-2.5 text-xs font-medium text-[#69605A]">{currentStage.desc}</p>
        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[#FAF2E9]">
          <div
            className="h-full rounded-full bg-[#B3530F] transition-all duration-300"
            style={{ width: `${(stage / STAGES.length) * 100}%` }}
          />
        </div>
      </div>

      {/* 3 Realistic Smartphone Screenshot Cards */}
      <div className="grid gap-6 md:grid-cols-3">
        {INITIAL_PHONES.map((phone, idx) => {
          const isEditing = editingIdx === idx;
          const isZalo = phone.channel === "Zalo";
          const isMess = phone.channel === "Messenger";

          return (
            <div key={phone.id} className="flex flex-col">
              <div className="mb-2 flex items-center justify-between px-1">
                <span className="rounded-full bg-[#FAF2E9] px-2.5 py-0.5 text-xs font-bold text-[#8B400E]">
                  {phone.badge}
                </span>
                <button
                  type="button"
                  onClick={() => setEditingIdx(isEditing ? null : idx)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#69605A] hover:text-[#B3530F]"
                >
                  {isEditing ? (
                    <>
                      <Check className="h-3.5 w-3.5" /> Xong
                    </>
                  ) : (
                    <>
                      <Pencil className="h-3 w-3" /> Sửa tin
                    </>
                  )}
                </button>
              </div>

              <div className="relative flex flex-1 flex-col overflow-hidden rounded-[28px] border-[6px] border-[#1D1916] bg-white shadow-xl shadow-black/10">
                <AnimatePresence>
                  {(loading || stage === 2) && (
                    <motion.div
                      initial={{ top: "0%" }}
                      animate={{ top: ["0%", "95%", "0%"] }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 1.5, repeat: Infinity, ease: "easeInOut" }}
                      className="pointer-events-none absolute inset-x-0 z-30 h-1 bg-gradient-to-r from-transparent via-[#B3530F] to-transparent shadow-[0_0_16px_4px_rgba(179,83,15,0.6)]"
                    />
                  )}
                </AnimatePresence>

                <div
                  className={`flex items-center justify-between px-4 py-1.5 text-[10px] font-bold ${
                    isZalo ? "bg-[#0068FF] text-white" : "bg-white text-[#1D1916]"
                  }`}
                >
                  <span>{phone.time}</span>
                  <div className="h-3.5 w-16 rounded-full bg-black/90" />
                  <div className="flex items-center gap-1">
                    <Signal className="h-3 w-3" />
                    <Wifi className="h-3 w-3" />
                    <Battery className="h-3.5 w-3.5" />
                  </div>
                </div>

                <div
                  className={`flex items-center justify-between border-b px-3 py-2.5 ${
                    isZalo
                      ? "border-[#0055D4] bg-[#0068FF] text-white"
                      : "border-slate-200 bg-white text-slate-900"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <ChevronLeft className="h-4 w-4 shrink-0 opacity-80" />
                    <div
                      className={`relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                        isZalo
                          ? "bg-white/20 text-white"
                          : isMess
                          ? "bg-gradient-to-br from-blue-500 to-purple-600 text-white"
                          : "bg-slate-200 text-slate-700"
                      }`}
                    >
                      {phone.sender.slice(0, 2).toUpperCase()}
                      {isMess && (
                        <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-emerald-500" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-xs font-bold">{phone.sender}</div>
                      <div
                        className={`truncate text-[10px] ${
                          isZalo ? "text-blue-100" : "text-slate-500"
                        }`}
                      >
                        {phone.sub}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 opacity-80">
                    <Phone className="h-3.5 w-3.5" />
                    {!phone.channel.includes("SMS") && <Video className="h-3.5 w-3.5" />}
                  </div>
                </div>

                <div
                  className={`flex flex-1 flex-col justify-between p-3.5 ${
                    isZalo ? "bg-[#E2E9F1]" : "bg-[#F8F9FA]"
                  }`}
                >
                  <div className="space-y-2.5">
                    <div className="text-center text-[10px] font-medium text-slate-400">
                      Hôm nay {phone.time}
                    </div>
                    {isEditing ? (
                      <textarea
                        value={msgs[idx]}
                        onChange={(e) => {
                          const next = [...msgs];
                          next[idx] = e.target.value;
                          setMsgs(next);
                        }}
                        className="min-h-[145px] w-full rounded-2xl border border-[#B3530F] bg-white p-2.5 text-xs leading-relaxed text-[#1D1916] focus:outline-none"
                      />
                    ) : (
                      <div
                        className={`max-w-[94%] rounded-2xl rounded-tl-sm px-3.5 py-2.5 text-[12.5px] leading-relaxed shadow-sm ${
                          isZalo
                            ? "bg-white text-slate-800"
                            : isMess
                            ? "bg-[#E4E6EB] text-slate-900"
                            : "bg-[#E9E9EB] text-slate-900"
                        }`}
                      >
                        <HighlightedBubbleText text={msgs[idx]} highlights={sharedValues} />
                        <div className="mt-1.5 text-[10px] text-slate-400">{phone.time}</div>
                      </div>
                    )}
                  </div>
                  <div className="mt-4 flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[11px] text-slate-400">
                    <span className="flex-1">Nhắn tin...</span>
                    <span className="font-semibold text-slate-300">Gửi</span>
                  </div>
                </div>
              </div>
              <p className="mt-2 px-1 text-center text-xs text-[#7A726D]">{phone.scenario}</p>
            </div>
          );
        })}
      </div>

      {/* Primary CTA */}
      <div className="flex flex-col items-center gap-2 pt-1">
        <Button onClick={() => runMerge(msgs)} disabled={loading} className="px-10 py-3.5 text-base shadow-lg">
          {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <GitMerge className="h-5 w-5" />}
          {loading ? "AI đang quét 3 màn hình & ghép thực thể..." : "Ghép Mảnh bằng AI"}
        </Button>
        {res?.analysis_mode && (
          <span className="text-xs font-medium text-[#7A726D]">{modeLabel(res.analysis_mode)}</span>
        )}
      </div>

      {/* Stage 3 & 4: Graph & Exposed Ring Banner */}
      <AnimatePresence>
        {res && stage >= 3 && (
          <motion.div
            ref={graphRef}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
            className="space-y-4"
          >
            {stage >= 4 && (
              <div className="relative overflow-hidden rounded-2xl border border-[#B3530F]/35 bg-[#FAF2E9] p-5 shadow-sm">
                <BorderBeam />
                {res.shared_entities.length ? (
                  <>
                    <div className="flex items-center gap-2 text-lg font-extrabold text-[#8B400E]">
                      <ShieldAlert className="h-5 w-5 text-[#B3530F]" />
                      Đã lộ đường dây chung! Phát hiện {res.shared_entities.length} thực thể nối liền cả 3 màn hình:
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {res.shared_entities.map((s, i) => (
                        <span
                          key={i}
                          className="rounded-full bg-[#B3530F] px-3.5 py-1 font-mono text-xs font-bold text-white shadow-sm"
                        >
                          {s.type.toUpperCase()}: {s.value} · Màn hình #{s.messages.join(", #")}
                        </span>
                      ))}
                    </div>
                  </>
                ) : (
                  <div className="text-sm text-[#69605A]">
                    Không tìm thấy thực thể trùng khớp giữa 3 tin nhắn này.
                  </div>
                )}
              </div>
            )}
            <ScamGraph nodesData={res.graph.nodes} edgesData={res.graph.edges} height={410} />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Stage 5: Before vs After Warning Comparison */}
      <AnimatePresence>
        {res && stage >= 5 && (
          <motion.div
            ref={comparisonRef}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            className="grid gap-4 md:grid-cols-2"
          >
            <div className="editorial-card rounded-2xl p-5">
              <div className="text-xs font-bold uppercase tracking-wider text-[#7A726D]">
                TRƯỚC GHÉP MẢNH · CẢNH BÁO CHUNG CHUNG
              </div>
              <div className="mt-3 rounded-xl border-l-4 border-amber-500 bg-amber-50 p-4 text-sm text-amber-950">
                <strong>Cảnh báo:</strong> Giao dịch có thể tiềm ẩn rủi ro. Hãy kiểm tra kỹ trước khi
                chuyển 28.000đ tới STK 190388445566.
              </div>
              <p className="mt-2.5 text-xs text-[#69605A]">
                Người dùng thường bỏ qua cảnh báo chung vì số tiền nhỏ (28.000đ) và không có lý do cụ thể.
              </p>
            </div>
            <div className="editorial-card rounded-2xl border-[#B3530F]/40 p-5">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#B3530F]">
                <Sparkles className="h-3.5 w-3.5" /> SAU GHÉP MẢNH · CẢNH BÁO KÈM BẰNG CHỨNG
              </div>
              <div className="mt-3 rounded-xl border-l-4 border-rose-700 bg-rose-50 p-4 text-sm text-rose-950">
                <div className="flex items-center gap-1.5 font-bold">
                  <AlertTriangle className="h-4 w-4 text-rose-700" />
                  DỪNG LẠI — STK 190388445566 khớp với 3 báo cáo độc lập (SMS, Zalo, Messenger)
                </div>
                <p className="mt-1 text-xs">
                  Cùng đường dây với SĐT 0912345678 và tên miền giả mạo shopee-ctv-vn.xyz.
                </p>
              </div>
              <p className="mt-2.5 text-xs text-[#69605A]">
                Bằng chứng cụ thể giúp người nhận dừng chuyển tiền ngay trước khi mất tài sản (được đo ở thí nghiệm E3).
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
