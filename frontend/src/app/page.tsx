"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Upload,
  ShieldCheck,
  AlertTriangle,
  Loader2,
  Sparkles,
  CheckCircle2,
  Play,
  Lock,
  Network,
  FileSearch,
  EyeOff,
  Smartphone,
  Copy,
  Check,
  ChevronDown,
  ChevronUp,
  ImagePlus,
  History,
  Trash2,
  Download,
} from "lucide-react";
import { API_URL, modeLabel, type EntityItem, type ReportResponse } from "@/lib/api";
import { Badge, Button } from "@/components/ui/primitives";
import { OcrComingSoonModal } from "@/components/ui/OcrComingSoonModal";
import { useToast } from "@/components/ui/Toast";
import {
  AnimatedBeamCollage,
  BlurText,
  BorderBeam,
  NumberTicker,
  SpotlightCard,
} from "@/components/magic/MagicEffects";

const SAMPLE_MESSAGES = [
  {
    label: "Mẫu 1: Phí ship giả",
    channel: "SMS",
    text: "Em giao đơn hàng Shopee ở cổng mà gọi không nghe máy. Anh/chị chuyển tạm 28.000đ phí ship vào STK 190388445566 Techcombank rồi nhắn Zalo 0912.345.678 em gửi hàng lại nhé.",
  },
  {
    label: "Mẫu 2: Tuyển CTV (trùng SĐT)",
    channel: "Zalo",
    text: "Chào bạn, bên mình tuyển CTV đánh giá sản phẩm tại nhà 300k/ngày. Đăng ký tại https://shopee-ctv-vn.xyz/reg hoặc liên hệ Zalo 0912 345 678 để nhận đơn đầu tiên.",
  },
  {
    label: "Mẫu 3: Giả mạo ngân hàng",
    channel: "SMS",
    text: "Vietcombank thong bao tai khoan cua quy khach bi tam khoa do giao dich bat thuong. Vui long xac minh ngay tai http://vcb-xacminh-vn.xyz/login va nhap ma OTP 482910.",
  },
  {
    label: "Mẫu 4: Lách lọc E4",
    channel: "Messenger",
    text: "Đơn hoàn tiền 1.500.000đ đang treo. Anh vào vcb-xacminh-vn [.] xyz xác nhận rồi chuyển phí kích hoạt vào s.t.k 190388445566 hoặc gọi 0 9 1 2 . 3 4 5 . 6 7 8.",
  },
];

function RiskGauge({ score, level }: { score: number; level: string }) {
  const pct = Math.round(score * 100);
  const r = 34;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - score);
  const stroke =
    level === "high" ? "#BE123C" : level === "medium" ? "#B3530F" : "#1E8547";
  return (
    <div className="relative flex h-24 w-24 shrink-0 items-center justify-center">
      <svg className="h-24 w-24 -rotate-90" viewBox="0 0 84 84">
        <circle cx="42" cy="42" r={r} fill="none" stroke="#E8E3DD" strokeWidth="7" />
        <circle
          cx="42"
          cy="42"
          r={r}
          fill="none"
          stroke={stroke}
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={offset}
        />
      </svg>
      <div className="absolute text-center">
        <div className="text-lg font-extrabold leading-none text-[#1D1916]">
          <NumberTicker value={pct} suffix="%" />
        </div>
        <div className="mt-0.5 text-[10px] font-semibold uppercase text-[#7A726D]">Rủi ro</div>
      </div>
    </div>
  );
}

const HISTORY_KEY = "ghepmanh_history_v1";

const LANGGRAPH_STEPS = [
  "Làm sạch & che thông tin cá nhân",
  "Đọc SĐT, STK & đường link",
  "Kiểm chứng độ chính xác",
  "Tra cứu & đối chiếu dữ liệu",
  "Tổng hợp cảnh báo rủi ro",
];

const NODE_LABELS_VI: Record<string, string> = {
  normalize_nlp: "Làm sạch & che thông tin cá nhân",
  extract_entities: "Đọc SĐT, STK & đường link",
  grounding_filter: "Kiểm chứng độ chính xác",
  passive_tools: "Tra cứu & đối chiếu dữ liệu",
  synthesize_warning: "Tổng hợp cảnh báo rủi ro",
};

const SCAM_TYPE_VI: Record<string, string> = {
  gia_mao_ngan_hang_vi: "Giả mạo ngân hàng / Ví",
  gia_mao_co_quan_nha_nuoc: "Giả mạo cơ quan nhà nước",
  tuyen_dung_ctv_nhiem_vu: "Tuyển CTV / Nhiệm vụ",
  dau_tu_tai_chinh_chung_khoan: "Đầu tư tài chính",
  gia_mao_nguoi_quen_shipper: "Giả mạo người quen / Shipper",
  trung_thuong_qua_tang: "Trúng thưởng / Quà tặng",
  khac_nghi_ngo: "Nghi ngờ lừa đảo",
  khong_ro_hoac_binh_thuong: "Chưa rõ / Bình thường",
};

function XRayMessagePreview({
  text,
  entities,
}: {
  text: string;
  entities: EntityItem[];
}) {
  const entityVals = entities
    .filter((e) => e.type !== "domain" && e.value.length >= 4)
    .map((e) => e.raw_span || e.value);

  const escaped = entityVals.map((v) =>
    /^\d+$/.test(v)
      ? v.split("").join("[\\s.\\-]*")
      : v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  );
  const allPatterns = ["\\[(?:OTP|EMAIL|CCCD|TÊN|ĐỊA CHỈ)\\]", ...escaped];
  const splitRx = new RegExp(`(${allPatterns.join("|")})`, "gi");
  const testPii = /^\[(?:OTP|EMAIL|CCCD|TÊN|ĐỊA CHỈ)\]$/;
  const testEnt = escaped.length ? new RegExp(`^(?:${escaped.join("|")})$`, "i") : null;

  const parts = text.split(splitRx);
  return (
    <div className="whitespace-pre-wrap break-words text-xs leading-relaxed text-[#1D1916]">
      {parts.map((part, i) => {
        if (!part) return null;
        if (testPii.test(part)) {
          return (
            <span
              key={i}
              title="Dữ liệu cá nhân đã được tự động che"
              className="mx-0.5 inline-block rounded bg-emerald-100 px-1.5 py-0.5 font-mono text-[11px] font-bold text-emerald-800"
            >
              {part}
            </span>
          );
        }
        if (testEnt && testEnt.test(part)) {
          return (
            <mark
              key={i}
              title="Thực thể nghi vấn do AI trích xuất"
              className="mx-0.5 inline-block rounded bg-[#FEEDDC] px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#8B400E] ring-1 ring-[#B3530F]/30"
            >
              {part}
            </mark>
          );
        }
        return <React.Fragment key={i}>{part}</React.Fragment>;
      })}
    </div>
  );
}

export default function HomePage() {
  const { toast } = useToast();
  const [text, setText] = useState("");
  const [channel, setChannel] = useState("SMS");
  const [receivedOn, setReceivedOn] = useState("");
  const [lostMoney, setLostMoney] = useState<string>("");
  const [adult, setAdult] = useState(false);
  const [consent, setConsent] = useState(false);
  const [sourceType, setSourceType] = useState<"text" | "image_ocr">("text");
  const [ocrStatus, setOcrStatus] = useState("");
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [isError, setIsError] = useState(false);
  const [copiedWarning, setCopiedWarning] = useState(false);
  const [copiedEntityKey, setCopiedEntityKey] = useState<string | null>(null);
  const [showMasked, setShowMasked] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [ocrModalOpen, setOcrModalOpen] = useState(false);
  const [checkMode, setCheckMode] = useState<"quick" | "report">("quick");
  const [result, setResult] = useState<ReportResponse | null>(null);
  const [activeStep, setActiveStep] = useState(0);
  const [history, setHistory] = useState<ReportResponse[]>([]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      if (raw) setHistory(JSON.parse(raw));
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (!loading || checkMode === "quick") {
      if (!loading) setActiveStep(0);
      return;
    }
    const id = setInterval(() => {
      setActiveStep((s) => (s < LANGGRAPH_STEPS.length - 1 ? s + 1 : s));
    }, 550);
    return () => clearInterval(id);
  }, [loading, checkMode]);

  function copyEntity(key: string, value: string) {
    navigator.clipboard?.writeText(value);
    setCopiedEntityKey(key);
    toast(`Đã sao chép "${value}"`, "success");
    setTimeout(() => setCopiedEntityKey(null), 1600);
  }

  function copyWarningText() {
    if (!w) return;
    const lines = [
      `🚨 CẢNH BÁO TỪ HỆ THỐNG GHÉP MẢNH:`,
      `• Mức độ: ${w.risk_level === "high" ? "RỦI RO CAO" : w.risk_level === "medium" ? "NGHI NGỜ" : "THẤP"} (${Math.round(w.confidence * 100)}%)`,
      `• Phân loại: ${w.scam_type}`,
      `• Tiêu đề: ${w.headline}`,
      `• Giải thích: ${w.explanation_vi}`,
    ];
    if (w.evidence_items.length) {
      lines.push(`• Bằng chứng đối chiếu:`);
      w.evidence_items.forEach((ev) => lines.push(`  - [${ev.source}] ${ev.text}`));
    }
    lines.push(`• Khuyến nghị: ${w.recommended_action}`);
    lines.push(`\n(Tra cứu từ hệ thống AI Ghép Mảnh)`);
    navigator.clipboard?.writeText(lines.join("\n"));
    setCopiedWarning(true);
    toast("Đã sao chép nội dung cảnh báo để gửi người thân!", "success");
    setTimeout(() => setCopiedWarning(false), 2500);
  }

  function downloadWarningCard() {
    if (!w) return;
    const canvas = document.createElement("canvas");
    canvas.width = 960;
    canvas.height = 540;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Warm cream background
    ctx.fillStyle = "#FCFAF8";
    ctx.fillRect(0, 0, 960, 540);
    ctx.strokeStyle = "#E8E3DD";
    ctx.lineWidth = 4;
    ctx.strokeRect(20, 20, 920, 500);

    // Top accent bar
    const isHigh = w.risk_level === "high";
    const isMed = w.risk_level === "medium";
    ctx.fillStyle = isHigh ? "#BE123C" : isMed ? "#B3530F" : "#1E8547";
    ctx.fillRect(20, 20, 920, 14);

    // Brand & Badge
    ctx.fillStyle = "#1D1916";
    ctx.font = "bold 24px sans-serif";
    ctx.fillText("GHÉP MẢNH · CẢNH BÁO AN TOÀN GIAO DỊCH", 56, 82);

    const riskText = `${isHigh ? "RỦI RO CAO" : isMed ? "NGHI NGỜ" : "THẤP"} (${Math.round(w.confidence * 100)}%)`;
    ctx.fillStyle = isHigh ? "#BE123C" : isMed ? "#B3530F" : "#1E8547";
    ctx.font = "bold 20px sans-serif";
    ctx.fillText(riskText, 56, 124);

    // Wrap text helper
    const drawWrapped = (txt: string, x: number, y: number, maxW: number, lineH: number, color: string, font: string) => {
      ctx.fillStyle = color;
      ctx.font = font;
      const words = txt.split(" ");
      let line = "";
      let curY = y;
      for (const word of words) {
        const test = line ? `${line} ${word}` : word;
        if (ctx.measureText(test).width > maxW) {
          ctx.fillText(line, x, curY);
          line = word;
          curY += lineH;
        } else {
          line = test;
        }
      }
      if (line) {
        ctx.fillText(line, x, curY);
        curY += lineH;
      }
      return curY;
    };

    let nextY = drawWrapped(w.headline, 56, 178, 840, 36, "#1D1916", "bold 28px sans-serif");
    nextY = drawWrapped(w.explanation_vi, 56, nextY + 14, 840, 28, "#69605A", "19px sans-serif");

    if (acct) {
      nextY = drawWrapped(`Thực thể liên quan: ${acct.value}`, 56, nextY + 14, 840, 28, "#8B400E", "bold 20px monospace");
    }

    drawWrapped(`Khuyến nghị: ${w.recommended_action}`, 56, Math.max(nextY + 18, 410), 840, 26, "#1D1916", "bold 18px sans-serif");

    ctx.fillStyle = "#7A726D";
    ctx.font = "14px sans-serif";
    ctx.fillText("Cảnh báo tham khảo từ dữ liệu cộng đồng Ghép Mảnh — MoMo Tech Contest 2026", 56, 495);

    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = `canh-bao-ghep-manh${result?.report_id ? `-${result.report_id}` : ""}.png`;
    a.click();
    toast("Đã tải thẻ ảnh cảnh báo PNG!", "success");
  }

  async function processOcrFile(file: File) {
    setOcrStatus("Đang đọc chữ từ ảnh (PaddleOCR / Mistral OCR)...");
    const fd = new FormData();
    fd.append("file", file);
    try {
      const r = await fetch(`${API_URL}/api/ocr`, { method: "POST", body: fd });
      const j = await r.json();
      if (j.ok && j.text) {
        setText(j.text);
        setSourceType("image_ocr");
        setOcrStatus(`Đã đọc xong (${j.engine || "OCR"}) và che PII cơ bản.`);
      } else {
        setOcrStatus(j.error || j.detail || "Không đọc được chữ từ ảnh.");
      }
    } catch {
      setOcrStatus("Lỗi kết nối dịch vụ OCR.");
    }
  }

  async function handleOcr(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) await processOcrFile(file);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setIsError(false);
    setActiveStep(0);

    if (checkMode === "quick") {
      setStatusMsg("Đang quét nhanh bằng AI & đối chiếu đồ thị (không lưu vào hệ thống)...");
      try {
        const r = await fetch(`${API_URL}/api/check/stream`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text, channel }),
        });
        if (!r.ok || !r.body) {
          throw new Error("stream_failed");
        }
        const reader = r.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let finalRes: ReportResponse | null = null;
        const nodeIdxMap: Record<string, number> = {
          normalize_nlp: 0,
          extract_entities: 1,
          grounding_filter: 2,
          passive_tools: 3,
          synthesize_warning: 4,
        };

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n\n");
          buffer = lines.pop() || "";
          for (const chunk of lines) {
            const line = chunk.trim();
            if (!line.startsWith("data:")) continue;
            const evt = JSON.parse(line.slice(5).trim());
            if (evt.type === "node" && evt.node in nodeIdxMap) {
              setActiveStep(Math.min(LANGGRAPH_STEPS.length - 1, nodeIdxMap[evt.node] + 1));
            } else if (evt.type === "result") {
              finalRes = evt.data as ReportResponse;
            }
          }
        }
        if (finalRes && finalRes.ok) {
          setResult(finalRes);
          setStatusMsg("Đã hoàn tất kiểm tra nhanh (chế độ chỉ đọc, không lưu DB).");
          setOcrStatus("");
          toast("Đã hoàn tất kiểm tra nhanh", "success");
        } else {
          setIsError(true);
          setStatusMsg("Không nhận được kết quả phân tích.");
        }
      } catch {
        setIsError(true);
        setStatusMsg("Không thể kết nối Backend FastAPI. Vui lòng kiểm tra lại máy chủ.");
        toast("Lỗi kết nối máy chủ Backend", "error");
      } finally {
        setLoading(false);
      }
      return;
    }

    setStatusMsg("Đang phân tích & lưu báo cáo ẩn danh vào kho Ghép Mảnh...");
    try {
      const r = await fetch(`${API_URL}/api/report`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text,
          channel,
          received_on: receivedOn || null,
          lost_money: lostMoney === "" ? null : lostMoney === "1",
          source_type: sourceType,
          adult,
          consent,
        }),
      });
      const j: ReportResponse = await r.json();
      if (!j.ok) {
        setIsError(true);
        setStatusMsg(j.error || "Lỗi, vui lòng kiểm tra lại nội dung.");
        toast(j.error || "Không thể phân tích tin nhắn", "error");
        return;
      }
      setResult(j);
      setStatusMsg(`Đã phân tích và lưu báo cáo ẩn danh #${j.report_id}.`);
      setOcrStatus("");
      toast(`Đã hoàn tất phân tích Case #${j.report_id}`, "success");
      setHistory((prev) => {
        const next = [j, ...prev.filter((item) => item.report_id !== j.report_id)].slice(0, 5);
        try {
          localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
        } catch {
          /* ignore */
        }
        return next;
      });
    } catch {
      setIsError(true);
      setStatusMsg("Không thể kết nối Backend FastAPI. Vui lòng kiểm tra lại máy chủ.");
      toast("Lỗi kết nối máy chủ Backend", "error");
    } finally {
      setLoading(false);
    }
  }

  const w = result?.warning;
  const acct = result?.entities?.find((e) => e.type === "account" || e.type === "phone");
  const nodesExec = (result?.trace?.nodes_executed as string[] | undefined) || [];

  return (
    <div>
      {/* Warm Cream Editorial Hero (MIMI Wallet aesthetic) */}
      <section className="hero-warm border-b border-[#E8E3DD]">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-12 sm:px-6 lg:grid-cols-12 lg:py-16">
          {/* Left editorial copy */}
          <div className="lg:col-span-6">
            <p className="text-xs font-medium text-[#69605A] sm:text-sm">
              Điều tra viên AI & bằng chứng cộng đồng chống lừa đảo
            </p>
            <h1 className="mt-3 font-sans text-4xl font-semibold leading-[1.12] tracking-tight text-[#1D1916] sm:text-5xl">
              <BlurText text="Mỗi người thấy một mảnh, ghép lại mới thấy đường dây." />
            </h1>
            <p className="mt-5 text-[15px] leading-relaxed text-[#69605A]">
              Dành cho người nhận tin nhắn đáng ngờ và đội ngũ phòng chống gian lận.{" "}
              <strong className="font-semibold text-[#1D1916]">Ghép Mảnh</strong> ẩn danh
              thông tin cá nhân, trích xuất thực thể bằng AI, tra cứu thụ động có nguồn, rồi nối
              các báo cáo rời rạc thành bằng chứng rõ ràng trước khi bạn chuyển tiền.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <a
                href="#kiem-tra"
                className="inline-flex items-center justify-center rounded-full bg-[#B3530F] px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#8B400E]"
              >
                Kiểm tra tin ngay
              </a>
              <Link
                href="/demo"
                className="inline-flex items-center justify-center gap-2 rounded-full border border-[#E8E3DD] bg-white px-6 py-3 text-sm font-semibold text-[#1D1916] shadow-sm transition hover:bg-[#FAF8F2]"
              >
                <Play className="h-3.5 w-3.5 fill-current" /> Xem Demo 3 màn hình
              </Link>
            </div>

            <div className="mt-8 grid grid-cols-2 gap-x-6 gap-y-3 text-xs text-[#69605A]">
              <div className="flex items-center gap-2">
                <EyeOff className="h-4 w-4 shrink-0 text-[#B3530F]" />
                <span>Ẩn danh PII bằng Presidio</span>
              </div>
              <div className="flex items-center gap-2">
                <FileSearch className="h-4 w-4 shrink-0 text-[#B3530F]" />
                <span>Tra cứu thụ động có nguồn</span>
              </div>
              <div className="flex items-center gap-2">
                <Network className="h-4 w-4 shrink-0 text-[#B3530F]" />
                <span>Ghép cụm NetworkX + RapidFuzz</span>
              </div>
              <div className="flex items-center gap-2">
                <Lock className="h-4 w-4 shrink-0 text-[#B3530F]" />
                <span>Không lưu tên hay SĐT của bạn</span>
              </div>
            </div>
          </div>

          {/* Right Magic UI AnimatedBeam collage */}
          <div className="relative lg:col-span-6">
            <AnimatedBeamCollage />
          </div>
        </div>
      </section>

      {/* Interactive Investigation Section */}
      <section id="kiem-tra" className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="mb-8 max-w-2xl">
          <div className="text-xs font-bold uppercase tracking-[0.14em] text-[#7A726D]">
            CÔNG CỤ ĐIỀU TRA TRỰC TIẾP
          </div>
          <h2 className="mt-2 font-sans text-3xl font-semibold text-[#1D1916]">
            Dán một tin nhắn, nhận hồ sơ bằng chứng trong vài giây
          </h2>
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left input SpotlightCard (React Bits) */}
          <SpotlightCard className="lg:col-span-6">
            <div className="mb-4 flex rounded-full border border-[#E8E3DD] bg-[#FAF8F2] p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setCheckMode("quick")}
                className={`flex-1 rounded-full py-1.5 transition ${
                  checkMode === "quick"
                    ? "bg-[#1D1916] text-white shadow-sm"
                    : "text-[#69605A] hover:text-[#1D1916]"
                }`}
              >
                Tra cứu nhanh (Không lưu)
              </button>
              <button
                type="button"
                onClick={() => setCheckMode("report")}
                className={`flex-1 rounded-full py-1.5 transition ${
                  checkMode === "report"
                    ? "bg-[#B3530F] text-white shadow-sm"
                    : "text-[#69605A] hover:text-[#1D1916]"
                }`}
              >
                Phân tích & Góp tin ẩn danh
              </button>
            </div>

            <div className="rounded-xl border border-[#E8E3DD] bg-[#FAF8F2] p-3.5">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[#8B400E]">
                <Sparkles className="h-3.5 w-3.5 text-[#B3530F]" />
                Điền nhanh tin mẫu dùng thử (bấm 1 lần):
              </div>
              <div className="flex flex-wrap gap-1.5">
                {SAMPLE_MESSAGES.map((s, i) => (
                  <button
                    key={i}
                    type="button"
                    disabled={loading}
                    onClick={() => {
                      setText(s.text);
                      setChannel(s.channel);
                      setAdult(true);
                      setConsent(true);
                      setSourceType("text");
                      setStatusMsg("");
                    }}
                    className="rounded-full border border-[#E8E3DD] bg-white px-3 py-1 text-xs font-medium text-[#1D1916] transition hover:border-[#B3530F] hover:bg-[#FEEDDC]/60 hover:text-[#8B400E] disabled:opacity-50"
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div>
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[#69605A]">
                  <Upload className="h-3.5 w-3.5 text-[#B3530F]" /> Tải ảnh chụp màn hình (OCR tự động)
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
                  className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-dashed px-3.5 py-2.5 text-left text-xs transition ${
                    dragOver
                      ? "border-[#B3530F] bg-[#FEEDDC]/60 text-[#8B400E]"
                      : "border-[#D6CEC5] bg-[#FCFAF8] text-[#69605A] hover:border-[#B3530F]"
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <ImagePlus className="h-4 w-4 shrink-0 text-[#B3530F]" />
                    <span>Kéo thả ảnh vào đây hoặc <strong>chọn tệp</strong> (PNG, JPG, WEBP)</span>
                  </span>
                </button>
                {ocrStatus && <p className="mt-1.5 text-xs font-medium text-[#B3530F]">{ocrStatus}</p>}
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-xs font-semibold text-[#69605A]">
                    Nội dung tin nhắn
                  </label>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-[11px] text-[#7A726D]">
                      {text.length}/5000
                    </span>
                    {text && (
                      <button
                        type="button"
                        onClick={() => setText("")}
                        className="text-[11px] font-medium text-[#7A726D] transition hover:text-[#B3530F]"
                      >
                        Xóa nội dung
                      </button>
                    )}
                  </div>
                </div>
                <textarea
                  required
                  minLength={checkMode === "quick" ? 6 : 10}
                  maxLength={5000}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder={
                    checkMode === "quick"
                      ? "Dán tin nhắn hoặc gõ nhanh SĐT, STK, tên miền cần tra cứu (từ 6 ký tự)..."
                      : "Dán tin nhắn SMS, Zalo, Messenger hoặc chọn 1 tin mẫu ở trên..."
                  }
                  className="min-h-[135px] w-full rounded-xl border border-[#E8E3DD] bg-white p-3.5 text-sm text-[#1D1916] focus:border-[#B3530F] focus:outline-none focus:ring-2 focus:ring-[#FEEDDC]"
                />
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#69605A]">Kênh nhận</label>
                  <select
                    value={channel}
                    onChange={(e) => setChannel(e.target.value)}
                    className="w-full rounded-xl border border-[#E8E3DD] bg-white px-2.5 py-2 text-xs font-medium text-[#1D1916]"
                  >
                    <option>SMS</option>
                    <option>Zalo</option>
                    <option>Messenger</option>
                    <option>Cuộc gọi</option>
                    <option>Khác</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#69605A]">Ngày nhận</label>
                  <input
                    type="date"
                    value={receivedOn}
                    onChange={(e) => setReceivedOn(e.target.value)}
                    className="w-full rounded-xl border border-[#E8E3DD] bg-white px-2.5 py-2 text-xs text-[#1D1916]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#69605A]">Mất tiền?</label>
                  <select
                    value={lostMoney}
                    onChange={(e) => setLostMoney(e.target.value)}
                    className="w-full rounded-xl border border-[#E8E3DD] bg-white px-2.5 py-2 text-xs font-medium text-[#1D1916]"
                  >
                    <option value="">Không rõ</option>
                    <option value="1">Có</option>
                    <option value="0">Không</option>
                  </select>
                </div>
              </div>

              {checkMode === "report" && (
                <div className="space-y-1.5 rounded-xl bg-[#FAF8F2] p-3 text-xs text-[#69605A]">
                  <label className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      required
                      checked={adult}
                      onChange={(e) => setAdult(e.target.checked)}
                      className="mt-0.5 accent-[#B3530F]"
                    />
                    <span>Tôi xác nhận từ 18 tuổi trở lên.</span>
                  </label>
                  <label className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      required
                      checked={consent}
                      onChange={(e) => setConsent(e.target.checked)}
                      className="mt-0.5 accent-[#B3530F]"
                    />
                    <span>
                      Đồng ý dùng tin nhắn ẩn danh cho MoMo Tech Contest 2026 (lưu đến 31/12/2026).
                    </span>
                  </label>
                </div>
              )}

              <Button type="submit" disabled={loading} className="w-full py-3">
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                {checkMode === "quick" ? "Kiểm tra nhanh (Không lưu)" : "Phân tích & Góp tin ẩn danh"}
              </Button>
              {statusMsg && (
                <div
                  className={`rounded-xl p-3 text-center text-xs font-medium ${
                    isError
                      ? "border border-rose-200 bg-rose-50 text-rose-800"
                      : "border border-amber-200 bg-[#FAF2E9] text-[#8B400E]"
                  }`}
                >
                  {statusMsg}
                </div>
              )}
            </form>
          </SpotlightCard>

          {/* Right result SpotlightCard + BorderBeam */}
          <SpotlightCard className="lg:col-span-6">
            {w && <BorderBeam />}
            <div className="flex items-center justify-between border-b border-[#E8E3DD] pb-3.5">
              <h3 className="flex items-center gap-2 font-sans text-xl font-semibold text-[#1D1916]">
                <ShieldCheck className="h-5 w-5 text-[#B3530F]" /> Hồ sơ phân tích
              </h3>
              {result?.report_id ? (
                <span className="rounded-full bg-[#FAF2E9] px-3 py-0.5 font-mono text-xs font-bold text-[#8B400E]">
                  CASE #{result.report_id}
                </span>
              ) : result?.readonly ? (
                <span className="rounded-full bg-stone-100 px-3 py-0.5 text-[11px] font-semibold text-[#69605A]">
                  Chỉ đọc · Chưa lưu
                </span>
              ) : null}
            </div>

            {history.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-1.5 border-b border-[#E8E3DD] pb-3">
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#7A726D]">
                  <History className="h-3 w-3" /> Gần đây:
                </span>
                {history.map((h) => {
                  const active = result?.report_id === h.report_id;
                  return (
                    <button
                      key={h.report_id}
                      type="button"
                      onClick={() => setResult(h)}
                      className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold transition ${
                        active
                          ? "border-[#B3530F] bg-[#FEEDDC] text-[#8B400E]"
                          : "border-[#E8E3DD] bg-[#FAF8F2] text-[#69605A] hover:border-[#B3530F]"
                      }`}
                    >
                      #{h.report_id}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    setHistory([]);
                    localStorage.removeItem(HISTORY_KEY);
                    toast("Đã xóa lịch sử tra cứu cục bộ", "info");
                  }}
                  title="Xóa lịch sử cục bộ"
                  className="ml-auto rounded-full p-1 text-[#7A726D] transition hover:bg-stone-100 hover:text-rose-700"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {loading ? (
              <div className="mt-5 space-y-4">
                <div className="rounded-2xl border border-[#B3530F]/25 bg-[#FAF8F2] p-4">
                  <div className="mb-3 flex items-center justify-between text-xs font-bold text-[#8B400E]">
                    <span>AI Investigator đang chạy 5 bước LangGraph...</span>
                    <Loader2 className="h-4 w-4 animate-spin text-[#B3530F]" />
                  </div>
                  <div className="space-y-2">
                    {LANGGRAPH_STEPS.map((label, idx) => {
                      const done = idx < activeStep;
                      const current = idx === activeStep;
                      return (
                        <div
                          key={label}
                          className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs transition ${
                            current
                              ? "bg-[#FEEDDC] font-semibold text-[#8B400E]"
                              : done
                              ? "bg-emerald-50/80 text-emerald-800"
                              : "bg-white/60 text-[#7A726D]"
                          }`}
                        >
                          {done ? (
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#1E8547]" />
                          ) : current ? (
                            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#B3530F]" />
                          ) : (
                            <span className="h-2 w-2 shrink-0 rounded-full bg-[#D6CEC5] ml-1 mr-1" />
                          )}
                          <span>{label}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : !w ? (
              <div className="flex flex-col items-center justify-center py-14 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FAF2E9] text-[#B3530F]">
                  <FileSearch className="h-7 w-7" />
                </div>
                <p className="mt-4 font-sans text-lg font-semibold text-[#1D1916]">
                  Chưa có hồ sơ nào được mở
                </p>
                <p className="mt-1.5 max-w-sm text-sm text-[#69605A]">
                  Chọn một tin mẫu bên trái rồi bấm <strong>Phân tích & Ghép Mảnh</strong> để xem
                  bằng chứng đối chiếu, tra cứu thụ động và cảnh báo tiếng Việt.
                </p>
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                <div className="flex items-center gap-4 rounded-2xl border border-[#E8E3DD] bg-[#FAF8F2] p-4">
                  <RiskGauge score={w.confidence} level={w.risk_level} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={w.risk_level}>
                        {w.risk_level === "high"
                          ? "RỦI RO CAO"
                          : w.risk_level === "medium"
                          ? "NGHI NGỜ"
                          : "THẤP"}
                      </Badge>
                      <span className="rounded-md border border-[#E8E3DD] bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#69605A]">
                        {SCAM_TYPE_VI[w.scam_type] || w.scam_type}
                      </span>
                    </div>
                    <h4 className="mt-1.5 text-sm font-bold text-[#1D1916] sm:text-base">
                      {w.headline}
                    </h4>
                    <p className="mt-1 text-xs leading-relaxed text-[#69605A]">
                      {w.explanation_vi}
                    </p>
                  </div>
                </div>

                {result?.analysis_mode && (
                  <div
                    className={`rounded-xl border px-3 py-2 text-xs font-medium ${
                      result.analysis_mode.mode === "ai"
                        ? "border-[#1E8547]/30 bg-emerald-50/60 text-emerald-900"
                        : "border-[#B3530F]/30 bg-[#FAF2E9] text-[#8B400E]"
                    }`}
                  >
                    {modeLabel(result.analysis_mode)}
                  </div>
                )}

                {nodesExec.length > 0 && (
                  <div className="rounded-xl border border-[#E8E3DD] bg-[#FCFAF8] p-3">
                    <div className="mb-2 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#7A726D]">
                      <span>5 bước đã kiểm tra tự động</span>
                      {typeof result?.trace?.elapsed_ms === "number" && (
                        <span className="font-mono text-[10px] font-semibold text-[#1E8547]">
                          {(Number(result.trace.elapsed_ms) / 1000).toFixed(2)}s
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {nodesExec.map((n, i) => (
                        <span
                          key={i}
                          className="inline-flex items-center gap-1 rounded-full border border-[#E8E3DD] bg-white px-2.5 py-1 text-xs font-medium text-[#1E8547]"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          {NODE_LABELS_VI[n] || n}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <div className="mb-1.5 flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-[#7A726D]">
                    <span>Thực thể trích xuất (đã lọc bịa đặt)</span>
                    <span className="text-[10px] font-normal normal-case text-[#7A726D]">
                      Bấm để sao chép
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {result?.entities?.length ? (
                      result.entities.map((e, i) => {
                        const k = `${e.type}:${e.value}:${i}`;
                        const isCopied = copiedEntityKey === k;
                        return (
                          <button
                            key={k}
                            type="button"
                            onClick={() => copyEntity(k, e.value)}
                            title="Bấm để sao chép giá trị"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E8E3DD] bg-[#FAF8F2] px-2.5 py-1 font-mono text-xs font-semibold text-[#1D1916] transition hover:border-[#B3530F] hover:bg-[#FEEDDC]/60"
                          >
                            <span className="text-[#B3530F]">{e.type}</span>: {e.value}
                            {isCopied ? (
                              <Check className="h-3 w-3 text-[#1E8547]" />
                            ) : (
                              <Copy className="h-3 w-3 text-[#7A726D]" />
                            )}
                          </button>
                        );
                      })
                    ) : (
                      <span className="text-xs text-[#7A726D]">Không tìm thấy SĐT/STK/link.</span>
                    )}
                  </div>
                </div>

                {result?.text_masked && (
                  <div className="rounded-xl border border-[#E8E3DD] bg-[#FCFAF8]">
                    <button
                      type="button"
                      onClick={() => setShowMasked((v) => !v)}
                      className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-semibold text-[#69605A] transition hover:text-[#1D1916]"
                    >
                      <span className="flex items-center gap-1.5">
                        <EyeOff className="h-3.5 w-3.5 text-[#1E8547]" />
                        AI X-Ray: Soi thực thể & PII đã ẩn danh
                      </span>
                      {showMasked ? (
                        <ChevronUp className="h-4 w-4" />
                      ) : (
                        <ChevronDown className="h-4 w-4" />
                      )}
                    </button>
                    {showMasked && (
                      <div className="border-t border-[#E8E3DD] px-3.5 py-3">
                        <XRayMessagePreview
                          text={result.text_masked}
                          entities={result.entities || []}
                        />
                      </div>
                    )}
                  </div>
                )}

                <div className="space-y-2">
                  <div className="text-xs font-semibold uppercase tracking-wide text-[#7A726D]">
                    Bằng chứng & Tra cứu thụ động
                  </div>
                  {w.evidence_items.length ? (
                    w.evidence_items.map((ev, i) => (
                      <div
                        key={i}
                        className={`rounded-xl border-l-4 p-3 text-xs leading-relaxed sm:text-sm ${
                          ev.severity === "high"
                            ? "border-rose-700 bg-rose-50/80 text-rose-950"
                            : ev.severity === "info"
                            ? "border-[#1E8547] bg-emerald-50/60 text-emerald-950"
                            : "border-[#B3530F] bg-[#FAF2E9] text-[#1D1916]"
                        }`}
                      >
                        <span className="mr-1.5 rounded bg-black/5 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase">
                          {ev.source}
                        </span>
                        {ev.text}
                      </div>
                    ))
                  ) : (
                    <div className="rounded-xl border border-[#E8E3DD] bg-[#FAF8F2] p-3 text-xs text-[#69605A]">
                      Chưa có thực thể trùng khớp trong kho báo cáo hiện tại.
                    </div>
                  )}
                </div>

                <div className="rounded-2xl border border-[#E8E3DD] bg-[#FAF8F2] p-4">
                  <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wide text-[#7A726D]">
                    <span className="flex items-center gap-1.5">
                      <Smartphone className="h-3.5 w-3.5" />
                      Mô phỏng cảnh báo chuyển tiền trung tính
                    </span>
                    <AlertTriangle className="h-4 w-4 text-rose-700" />
                  </div>
                  <div className="mt-2 rounded-xl border border-rose-200 bg-white p-3">
                    <div className="text-sm font-bold text-rose-800">{w.headline}</div>
                    <p className="mt-1 text-xs text-[#69605A]">
                      {acct ? `Tài khoản/SĐT nhận: ${acct.value}. ` : ""}
                      {w.recommended_action}
                    </p>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={copyWarningText}
                      className="min-w-fit flex-1 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-semibold"
                    >
                      {copiedWarning ? (
                        <>
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#1E8547]" /> Đã sao chép cảnh báo!
                        </>
                      ) : (
                        <>
                          <Copy className="h-4 w-4 shrink-0 text-[#B3530F]" /> Sao chép cảnh báo
                        </>
                      )}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={downloadWarningCard}
                      className="whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-semibold"
                    >
                      <Download className="h-4 w-4 shrink-0 text-[#B3530F]" /> Tải thẻ ảnh
                    </Button>
                    {result?.readonly && (
                      <Button
                        type="button"
                        onClick={() => {
                          setCheckMode("report");
                          toast("Đã chuyển sang chế độ Góp tin — tích xác nhận và bấm gửi!", "info");
                        }}
                        className="whitespace-nowrap rounded-xl px-4 py-2 text-xs font-semibold"
                      >
                        Góp tin này vào kho cảnh báo
                      </Button>
                    )}
                  </div>
                </div>

                <p className="border-t border-[#E8E3DD] pt-2.5 text-[11px] text-[#7A726D]">
                  {w.disclaimer}
                </p>
              </div>
            )}
          </SpotlightCard>
        </div>
      </section>

      {/* 3-Step Workflow Strip */}
      <section className="border-t border-[#E8E3DD] bg-[#FAF8F2]/60 py-12">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mb-8 text-center">
            <div className="text-xs font-bold uppercase tracking-[0.14em] text-[#B3530F]">
              CÁCH GHÉP MẢNH HOẠT ĐỘNG
            </div>
            <h2 className="mt-1.5 text-2xl font-bold text-[#1D1916] sm:text-3xl">
              Từ tin nhắn rời rạc đến bằng chứng đường dây
            </h2>
          </div>
          <div className="grid gap-5 md:grid-cols-3">
            {[
              {
                step: "01",
                icon: EyeOff,
                title: "Ẩn danh & Chuẩn hóa",
                desc: "Microsoft Presidio & Underthesea tự động che OTP, CCCD, tên người, địa chỉ nạn nhân và chuẩn hóa chữ lách lọc.",
              },
              {
                step: "02",
                icon: FileSearch,
                title: "Trích xuất & Kiểm chứng",
                desc: "LangGraph + Mistral AI trích xuất SĐT, STK, tên miền, lọc bỏ thực thể bịa đặt và tra cứu thụ động RDAP/nhà mạng.",
              },
              {
                step: "03",
                icon: Network,
                title: "Liên kết Đồ thị Đường dây",
                desc: "NetworkX + RapidFuzz nối các báo cáo từ nhiều kênh (SMS, Zalo, Messenger) khi dùng chung hoặc gần giống thực thể.",
              },
            ].map((item) => (
              <div
                key={item.step}
                className="editorial-card rounded-2xl p-6 transition hover:-translate-y-0.5"
              >
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FEEDDC] text-[#B3530F]">
                    <item.icon className="h-5 w-5" />
                  </div>
                  <span className="font-mono text-2xl font-extrabold text-[#E8E3DD]">
                    {item.step}
                  </span>
                </div>
                <h3 className="mt-4 text-base font-bold text-[#1D1916]">{item.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#69605A]">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
      <OcrComingSoonModal open={ocrModalOpen} onClose={() => setOcrModalOpen(false)} />
    </div>
  );
}
