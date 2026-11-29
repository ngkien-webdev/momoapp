/**
 * Base URL for FastAPI backend calls.
 * - On Vercel Services (production / `vercel dev`): empty string in the browser so requests
 *   use same-origin `/api/...` (routed by root `vercel.json` to the `app` service).
 * - In server-side Next.js functions: reads the Vercel service binding `API_INTERNAL_URL`.
 * - For standalone local dev (`uvicorn` + `npm run dev`): set `NEXT_PUBLIC_API_URL` in `frontend/.env.local`.
 */
export const API_URL =
  typeof window === "undefined"
    ? process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || ""
    : process.env.NEXT_PUBLIC_API_URL || "";

export function apiUrl(path: string): string {
  const clean = path.startsWith("/") ? path : `/${path}`;
  return API_URL ? new URL(clean, API_URL).toString() : clean;
}

export interface EntityItem {
  type: string;
  value: string;
  raw_span?: string;
  source?: string;
  report_count?: number;
}

export interface EvidenceItem {
  kind: string;
  severity: "high" | "medium" | "low" | "info";
  text: string;
  source: string;
}

export interface WarningResult {
  risk_level: "high" | "medium" | "low";
  confidence: number;
  scam_type: string;
  headline: string;
  explanation_vi: string;
  scam_indicators: string[];
  evidence_items: EvidenceItem[];
  linked_report_count: number;
  recommended_action: string;
  disclaimer: string;
}

export interface AnalysisMode {
  mode: "ai" | "rules";
  reason?: string;
}

export interface ReportResponse {
  ok: boolean;
  readonly?: boolean;
  error?: string;
  report_id?: number;
  text_masked?: string;
  entities?: EntityItem[];
  warning?: WarningResult;
  trace?: Record<string, unknown>;
  analysis_mode?: AnalysisMode;
}

export function modeLabel(m?: AnalysisMode): string | null {
  if (!m) return null;
  if (m.mode === "ai") return "Phân tích bằng AI (Mistral + LangGraph)";
  switch (m.reason) {
    case "budget":
      return "Chế độ quy tắc: AI đang quá tải, hệ thống dùng luật trích xuất dự phòng";
    case "llm_error":
      return "Chế độ quy tắc: không gọi được AI, hệ thống dùng luật trích xuất dự phòng";
    default:
      return "Chế độ quy tắc (không dùng AI)";
  }
}

export interface GraphNodeDTO {
  id: string;
  label: string;
  group: string;
  cluster_id?: string;
  title?: string;
  shared?: boolean;
}

export interface GraphEdgeDTO {
  from: string;
  to: string;
  relation?: string;
  similarity?: number;
  label?: string;
}

export interface ClusterDTO {
  cluster_id: string;
  report_count: number;
  is_multi_report: boolean;
  channels: string[];
  lost_money_count: number;
  scam_types: string[];
  priority_score: number;
  confidence: number;
  shared_entities: EntityItem[];
  all_entities: EntityItem[];
  reports: {
    id: number;
    channel: string;
    received_on: string | null;
    lost_money: number | null;
    risk_level: string | null;
    snippet: string;
  }[];
}
