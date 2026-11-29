"use client";

import React, { useState } from "react";
import {
  Download,
  RefreshCw,
  Lock,
  Activity,
  Layers,
  Network,
  Database,
  Sparkles,
  Trash2,
  FlaskConical,
  Target,
  Search,
  LogOut,
  X,
  Copy,
  Check,
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import {
  API_URL,
  type ClusterDTO,
  type GraphEdgeDTO,
  type GraphNodeDTO,
} from "@/lib/api";
import { Button, Card } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/Toast";
import { ScamGraph } from "@/components/ScamGraph";
import { TremorBarList, TremorKpiCard } from "@/components/magic/TremorWidgets";

type Scope = "real" | "demo";

interface OpsData {
  role: "ops" | "judge";
  scope: Scope;
  clusters: ClusterDTO[];
  graph: { nodes: GraphNodeDTO[]; edges: GraphEdgeDTO[] };
  stats: {
    total_reports: number;
    total_entities: number;
    total_clusters: number;
    multi_report_clusters: number;
    pct_multi_report_clusters: number;
  };
}

interface AnalyticsSummary {
  by_channel: { channel: string; count: number }[];
  e3: { condition: string; stop_rate: number; n_trials: number }[];
}

function checkpoint(n: number) {
  if (n >= 100)
    return {
      tone: "text-[#1E8547]",
      title: "Đạt ngưỡng 100 tin",
      todo: "Làm đủ E1 đến E4.",
    };
  if (n >= 50)
    return {
      tone: "text-[#B3530F]",
      title: "Mẫu nhỏ (50 đến 99 tin)",
      todo: "Giữ E2, E3, E4. E1 vẫn báo cáo nhưng ghi rõ là mẫu nhỏ.",
    };
  return {
    tone: "text-rose-700",
    title: "Dưới 50 tin",
    todo: "Nói thẳng trong slide, dồn sức vào E2, E3, E4 và bổ sung bằng thực thể trong cảnh báo chính thống có ghi nguồn.",
  };
}

export default function OpsPage() {
  const { toast } = useToast();
  const [user, setUser] = useState("giamkhao");
  const [pass, setPass] = useState("ghepmanh2026");
  const [auth, setAuth] = useState("");
  const [err, setErr] = useState("");
  const [data, setData] = useState<OpsData | null>(null);
  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
  const [selected, setSelected] = useState<ClusterDTO | null>(null);
  const [busy, setBusy] = useState(false);
  const [scope, setScope] = useState<Scope>("real");
  const [searchQuery, setSearchQuery] = useState("");
  const [onlyMulti, setOnlyMulti] = useState(false);
  const [copiedEnt, setCopiedEnt] = useState<string | null>(null);

  function handleLogout() {
    setAuth("");
    setData(null);
    setSummary(null);
    setSelected(null);
    setSearchQuery("");
  }

  async function deleteReport(reportId: number) {
    setBusy(true);
    try {
      const r = await fetch(`${API_URL}/api/ops/reports/${reportId}`, {
        method: "DELETE",
        headers: { Authorization: auth },
      });
      if (r.ok) {
        toast(`Đã gỡ báo cáo #${reportId} khỏi hệ thống`, "info");
        setSelected(null);
        await fetchAll(auth, scope, false);
      } else {
        toast("Không thể xóa báo cáo này", "error");
      }
    } finally {
      setBusy(false);
    }
  }

  async function fetchAll(authHdr: string, sc: Scope, allowAutoSeed = true) {
    setErr("");
    const r = await fetch(`${API_URL}/api/ops/clusters?scope=${sc}`, {
      headers: { Authorization: authHdr },
    });
    if (r.status === 401) {
      setErr("Sai tài khoản hoặc mật khẩu.");
      return;
    }
    const d: OpsData = await r.json();

    // Judges only see demo data. On a fresh deployment, fill it automatically.
    if (d.role === "judge" && d.stats.total_reports === 0 && allowAutoSeed) {
      await fetch(`${API_URL}/api/ops/seed-ring`, {
        method: "POST",
        headers: { Authorization: authHdr },
      });
      return fetchAll(authHdr, sc, false);
    }

    setData(d);
    setScope(d.scope);
    const s = await fetch(`${API_URL}/api/analytics/summary?scope=${d.scope}`);
    if (s.ok) setSummary(await s.json());
  }

  function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    const hdr = "Basic " + btoa(`${user}:${pass}`);
    setAuth(hdr);
    fetchAll(hdr, "real");
  }

  async function changeScope(sc: Scope) {
    setSelected(null);
    setScope(sc);
    await fetchAll(auth, sc);
  }

  async function seedRing() {
    setBusy(true);
    try {
      await fetch(`${API_URL}/api/ops/seed-ring`, {
        method: "POST",
        headers: { Authorization: auth },
      });
      await fetchAll(auth, scope, false);
    } finally {
      setBusy(false);
    }
  }

  async function clearRing() {
    setBusy(true);
    try {
      await fetch(`${API_URL}/api/ops/clear-ring`, {
        method: "DELETE",
        headers: { Authorization: auth },
      });
      setSelected(null);
      await fetchAll(auth, scope, false);
    } finally {
      setBusy(false);
    }
  }

  async function exportFeed(fmt: "csv" | "json") {
    const r = await fetch(`${API_URL}/api/ops/export?format=${fmt}&scope=${scope}`, {
      headers: { Authorization: auth },
    });
    const blob = await r.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `ghep-manh-entities-${scope}.${fmt}`;
    a.click();
  }

  if (!data) {
    return (
      <div className="mx-auto max-w-md px-4 py-14">
        <Card>
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#FEEDDC] text-[#B3530F]">
            <Lock className="h-5 w-5" />
          </div>
          <h1 className="mt-4 text-2xl font-extrabold text-[#1D1916]">Cổng vận hành</h1>
          <p className="mt-1.5 text-xs leading-relaxed text-[#69605A]">
            Tài khoản ban giám khảo (xem <strong>dữ liệu mẫu</strong>):{" "}
            <code className="rounded bg-[#FAF2E9] px-1.5 py-0.5 font-mono font-bold text-[#8B400E]">
              giamkhao
            </code>{" "}
            /{" "}
            <code className="rounded bg-[#FAF2E9] px-1.5 py-0.5 font-mono font-bold text-[#8B400E]">
              ghepmanh2026
            </code>
            . Dữ liệu thật của tình nguyện viên chỉ dành cho tài khoản đội vận hành.
          </p>
          <form onSubmit={handleLogin} className="mt-5 space-y-3">
            <input
              value={user}
              onChange={(e) => setUser(e.target.value)}
              placeholder="Tài khoản"
              autoComplete="username"
              className="w-full rounded-xl border border-[#E8E3DD] px-3.5 py-2.5 text-sm focus:border-[#B3530F] focus:outline-none"
            />
            <input
              type="password"
              value={pass}
              onChange={(e) => setPass(e.target.value)}
              placeholder="Mật khẩu"
              autoComplete="current-password"
              className="w-full rounded-xl border border-[#E8E3DD] px-3.5 py-2.5 text-sm focus:border-[#B3530F] focus:outline-none"
            />
            <Button type="submit" className="w-full py-3">
              Mở bảng điều phối
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setUser("giamkhao");
                setPass("ghepmanh2026");
                const hdr = "Basic " + btoa("giamkhao:ghepmanh2026");
                setAuth(hdr);
                fetchAll(hdr, "demo");
              }}
              className="w-full py-2.5 text-xs"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#B3530F]" /> Vào nhanh chế độ Ban giám khảo (1 chạm)
            </Button>
            {err && <p className="text-sm font-semibold text-rose-700">{err}</p>}
          </form>
        </Card>
      </div>
    );
  }

  const s = data.stats;
  const isOps = data.role === "ops";
  const cp = checkpoint(s.total_reports);
  const cpPct = Math.min(100, Math.round((s.total_reports / 100) * 100));

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E8E3DD] pb-5">
        <div>
          <div className="text-xs font-bold uppercase tracking-[0.14em] text-[#B3530F]">
            BẢNG ĐIỀU PHỐI · {isOps ? "ĐỘI VẬN HÀNH" : "BAN GIÁM KHẢO"}
          </div>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-[#1D1916]">
            Đồ thị đường dây và feed thực thể
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={seedRing} disabled={busy}>
            <Sparkles className="h-4 w-4" /> Nạp đường dây mẫu
          </Button>
          <Button variant="outline" onClick={clearRing} disabled={busy}>
            <Trash2 className="h-4 w-4" /> Xóa mẫu
          </Button>
          <Button variant="outline" onClick={() => fetchAll(auth, scope, false)}>
            <RefreshCw className="h-4 w-4" /> Làm mới
          </Button>
          <Button variant="outline" onClick={() => exportFeed("csv")}>
            <Download className="h-4 w-4" /> CSV
          </Button>
          <Button variant="outline" onClick={() => exportFeed("json")}>
            <Download className="h-4 w-4" /> JSON
          </Button>
          <Button variant="outline" onClick={handleLogout} title="Đăng xuất / Đổi tài khoản">
            <LogOut className="h-4 w-4" /> Thoát
          </Button>
        </div>
      </div>

      {/* Data scope: real vs demo */}
      <div className="flex flex-wrap items-center gap-3">
        {isOps ? (
          <div className="inline-flex rounded-full border border-[#E8E3DD] bg-white p-1 text-sm font-semibold">
            {(["real", "demo"] as Scope[]).map((sc) => (
              <button
                key={sc}
                onClick={() => changeScope(sc)}
                className={`rounded-full px-4 py-1.5 transition ${
                  scope === sc ? "bg-[#B3530F] text-white" : "text-[#69605A] hover:text-[#1D1916]"
                }`}
              >
                {sc === "real" ? "Dữ liệu thật" : "Dữ liệu mẫu"}
              </button>
            ))}
          </div>
        ) : null}
        <span
          className={`rounded-full px-3 py-1 text-xs font-semibold ${
            data.scope === "demo"
              ? "bg-[#FEEDDC] text-[#8B400E]"
              : "bg-emerald-50 text-[#1E8547]"
          }`}
        >
          {data.scope === "demo"
            ? "Đang xem DỮ LIỆU MẪU do đội dựng để minh họa, không phải báo cáo thật"
            : "Đang xem dữ liệu thật của tình nguyện viên (đã ẩn danh)"}
        </span>
      </div>

      {/* Checkpoint 28/11 (real data, ops only) */}
      {isOps && data.scope === "real" && (
        <Card className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-[#1D1916]">
              <Target className="h-4 w-4 text-[#B3530F]" /> Điểm kiểm tra 28/11
            </div>
            <div className={`text-sm font-bold ${cp.tone}`}>
              {s.total_reports} tin hợp lệ · {cp.title}
            </div>
          </div>
          <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-[#FAF2E9]">
            <div
              className="h-full rounded-full bg-[#B3530F] transition-all duration-700"
              style={{ width: `${cpPct}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-[#69605A]">
            Việc cần làm: {cp.todo} (Ngưỡng: 100 làm đủ, 50 đến 99 giữ E2 đến E4, dưới 50 đổi phương án.)
          </p>
        </Card>
      )}

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <TremorKpiCard
          label="Tổng tin hợp lệ"
          value={s.total_reports}
          icon={<Database className="h-4 w-4" />}
        />
        <TremorKpiCard
          label="Tổng số cụm"
          value={s.total_clusters}
          icon={<Layers className="h-4 w-4" />}
        />
        <TremorKpiCard
          label="Cụm ≥ 2 người (E1)"
          value={s.multi_report_clusters}
          delta={`${s.pct_multi_report_clusters}%`}
          icon={<Network className="h-4 w-4" />}
        />
        <TremorKpiCard
          label="Thực thể duy nhất"
          value={s.total_entities}
          icon={<Activity className="h-4 w-4" />}
        />
      </div>

      {s.total_reports === 0 ? (
        <Card className="py-12 text-center">
          <FlaskConical className="mx-auto h-8 w-8 text-[#B3530F]" />
          <p className="mt-3 text-lg font-bold text-[#1D1916]">Chưa có dữ liệu trong phạm vi này</p>
          <p className="mt-1 text-sm text-[#69605A]">
            {data.scope === "real"
              ? "Chia sẻ trang Góp tin cho tình nguyện viên để bắt đầu thu thập."
              : "Bấm “Nạp đường dây mẫu” để dựng ngay một đường dây 8 nạn nhân."}
          </p>
        </Card>
      ) : (
        <>
          <Card>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-bold text-[#1D1916]">
                Đồ thị ghép mảnh tương tác (NetworkX + RapidFuzz)
              </h2>
              <span className="rounded-full bg-[#FAF2E9] px-3 py-0.5 text-xs font-medium text-[#8B400E]">
                Nút cam đất = thực thể nối ≥ 2 báo cáo
              </span>
            </div>
            <ScamGraph nodesData={data.graph.nodes} edgesData={data.graph.edges} height={410} />
          </Card>

          <Card>
            <h2 className="mb-3 text-xl font-bold text-[#1D1916]">Thực thể lặp lại nhiều nhất</h2>
            <TremorBarList
              items={data.clusters
                .flatMap((c) => c.all_entities)
                .sort((a, b) => (b.report_count || 0) - (a.report_count || 0))
                .slice(0, 6)
                .map((e) => ({
                  name: `${e.type.toUpperCase()}: ${e.value}`,
                  value: e.report_count || 1,
                }))}
            />
          </Card>

          {summary && (
            <div className="grid gap-5 md:grid-cols-2">
              <Card>
                <h3 className="mb-3 text-lg font-bold text-[#1D1916]">Báo cáo theo kênh</h3>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={summary.by_channel}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E8E3DD" />
                      <XAxis dataKey="channel" fontSize={12} />
                      <YAxis allowDecimals={false} fontSize={12} />
                      <Tooltip />
                      <Bar dataKey="count" fill="#B3530F" radius={[8, 8, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>
              <Card>
                <h3 className="mb-3 text-lg font-bold text-[#1D1916]">
                  Thí nghiệm E3: tỷ lệ dừng chuyển tiền (%)
                </h3>
                {summary.e3.length ? (
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={summary.e3}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E8E3DD" />
                        <XAxis dataKey="condition" fontSize={12} />
                        <YAxis domain={[0, 100]} fontSize={12} />
                        <Tooltip />
                        <Bar dataKey="stop_rate" fill="#1E8547" radius={[8, 8, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <p className="py-16 text-center text-sm text-[#69605A]">
                    Chưa có lượt tham gia E3 nào.
                  </p>
                )}
              </Card>
            </div>
          )}

          <Card>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-bold text-[#1D1916]">Danh sách cụm theo độ ưu tiên</h2>
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#7A726D]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Tìm mã cụm, SĐT, STK, domain..."
                    className="w-56 rounded-full border border-[#E8E3DD] bg-[#FCFAF8] py-1.5 pl-8 pr-3 text-xs text-[#1D1916] focus:border-[#B3530F] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#FEEDDC]"
                  />
                </div>
                <label className="flex cursor-pointer items-center gap-1.5 rounded-full border border-[#E8E3DD] bg-[#FAF8F2] px-3 py-1.5 text-xs font-medium text-[#69605A]">
                  <input
                    type="checkbox"
                    checked={onlyMulti}
                    onChange={(e) => setOnlyMulti(e.target.checked)}
                    className="accent-[#B3530F]"
                  />
                  Chỉ cụm ≥ 2 tin
                </label>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E8E3DD] text-xs uppercase text-[#7A726D]">
                    <th className="py-2.5 pr-3">Cụm</th>
                    <th className="py-2.5 pr-3">Số tin</th>
                    <th className="py-2.5 pr-3">Kênh</th>
                    <th className="py-2.5 pr-3">Mất tiền</th>
                    <th className="py-2.5 pr-3">Ưu tiên</th>
                    <th className="py-2.5">Thực thể nổi bật</th>
                  </tr>
                </thead>
                <tbody>
                  {data.clusters
                    .filter((c) => {
                      if (onlyMulti && !c.is_multi_report) return false;
                      if (!searchQuery.trim()) return true;
                      const q = searchQuery.trim().toLowerCase();
                      return (
                        c.cluster_id.toLowerCase().includes(q) ||
                        c.channels.some((ch) => ch.toLowerCase().includes(q)) ||
                        c.all_entities.some((e) => e.value.toLowerCase().includes(q))
                      );
                    })
                    .map((c) => (
                    <tr
                      key={c.cluster_id}
                      onClick={() => setSelected(c)}
                      className={`cursor-pointer border-b border-[#E8E3DD]/60 transition hover:bg-[#FAF8F2] ${
                        selected?.cluster_id === c.cluster_id ? "bg-[#FEEDDC]/45" : ""
                      }`}
                    >
                      <td className="py-3 pr-3 font-mono font-bold text-[#1D1916]">{c.cluster_id}</td>
                      <td className="py-3 pr-3 font-semibold">{c.report_count}</td>
                      <td className="py-3 pr-3 text-[#69605A]">{c.channels.join(", ")}</td>
                      <td className="py-3 pr-3">{c.lost_money_count}</td>
                      <td className="py-3 pr-3">
                        <span className="inline-flex items-center gap-1.5 font-bold text-[#B3530F]">
                          {c.priority_score}
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                              c.priority_score >= 15
                                ? "bg-rose-100 text-rose-800"
                                : c.priority_score >= 8
                                ? "bg-amber-100 text-amber-800"
                                : "bg-stone-100 text-stone-600"
                            }`}
                          >
                            {c.priority_score >= 15 ? "Khẩn" : c.priority_score >= 8 ? "Cao" : "Thấp"}
                          </span>
                        </span>
                      </td>
                      <td className="py-3">
                        {(c.shared_entities.length ? c.shared_entities : c.all_entities.slice(0, 3)).map(
                          (e, i) => (
                            <span
                              key={i}
                              className={`mr-1.5 inline-block rounded-full px-2.5 py-0.5 font-mono text-xs ${
                                (e.report_count || 0) >= 2
                                  ? "bg-[#FEEDDC] font-bold text-[#8B400E]"
                                  : "bg-[#FAF8F2] text-[#69605A]"
                              }`}
                            >
                              {e.type}: {e.value} ({e.report_count})
                            </span>
                          )
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}

      {selected && (
        <Card className="border-[#B3530F]/40 bg-[#FAF8F2] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-[#B3530F]">
                HỒ SƠ ĐƯỜNG DÂY CHI TIẾT
              </span>
              <h3 className="text-xl font-extrabold text-[#1D1916]">
                Cụm {selected.cluster_id} ({selected.report_count} báo cáo · {selected.lost_money_count} mất tiền)
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="inline-flex items-center gap-1 rounded-full border border-[#E8E3DD] bg-white px-3 py-1 text-xs font-semibold text-[#69605A] hover:text-[#1D1916]"
            >
              <X className="h-3.5 w-3.5" /> Đóng
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {selected.all_entities.map((e, i) => {
              const key = `${e.type}:${e.value}`;
              const isCopied = copiedEnt === key;
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(e.value);
                    setCopiedEnt(key);
                    toast(`Đã sao chép "${e.value}"`, "success");
                    setTimeout(() => setCopiedEnt(null), 1500);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-xs transition ${
                    (e.report_count || 0) >= 2
                      ? "border-[#B3530F]/40 bg-[#FEEDDC] font-bold text-[#8B400E]"
                      : "border-[#E8E3DD] bg-white text-[#69605A]"
                  }`}
                >
                  {e.type}: {e.value} ({e.report_count})
                  {isCopied ? <Check className="h-3 w-3 text-[#1E8547]" /> : <Copy className="h-3 w-3 opacity-60" />}
                </button>
              );
            })}
          </div>

          {(() => {
            const cNodes = data.graph.nodes.filter((n) => n.cluster_id === selected.cluster_id);
            const cNodeIds = new Set(cNodes.map((n) => n.id));
            const cEdges = data.graph.edges.filter((e) => cNodeIds.has(e.from) && cNodeIds.has(e.to));
            return cNodes.length > 0 ? (
              <ScamGraph nodesData={cNodes} edgesData={cEdges} height={320} />
            ) : null;
          })()}

          <div className="space-y-2.5">
            {selected.reports.map((r) => (
              <div
                key={r.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-[#E8E3DD] bg-white p-3.5 text-sm"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-xs text-[#7A726D]">
                    Tin #{r.id} · <strong>{r.channel}</strong> · Rủi ro:{" "}
                    <strong className="uppercase text-[#B3530F]">{r.risk_level || "n/a"}</strong>
                  </div>
                  <div className="mt-1 text-[#1D1916]">{r.snippet}</div>
                </div>
                {isOps && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => deleteReport(r.id)}
                    title="Gỡ báo cáo spam / sai lệch"
                    className="shrink-0 rounded-lg border border-rose-200 bg-rose-50 p-1.5 text-rose-700 transition hover:bg-rose-100 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
