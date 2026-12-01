"use client";

import React, { useMemo, useState } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  type Node,
  type Edge,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import type { GraphEdgeDTO, GraphNodeDTO } from "@/lib/api";
import { Info, X } from "lucide-react";

export function ScamGraph({
  nodesData,
  edgesData,
  height = 430,
}: {
  nodesData: GraphNodeDTO[];
  edgesData: GraphEdgeDTO[];
  height?: number;
}) {
  const [selectedNode, setSelectedNode] = useState<GraphNodeDTO | null>(null);

  const { nodes, edges } = useMemo(() => {
    const reports = nodesData.filter((n) => n.group === "report");
    const entities = nodesData.filter((n) => n.group !== "report");

    // Partition entities into shared vs unshared
    const sharedEntities = entities.filter((e) => e.shared);
    const unsharedEntities = entities.filter((e) => !e.shared);

    // Group unshared entities by which report they connect to
    const reportToUnshared: Record<string, GraphNodeDTO[]> = {};
    const entityToReports: Record<string, string[]> = {};
    for (const e of edgesData) {
      if (e.from.startsWith("r_") && e.to.startsWith("e_")) {
        if (!entityToReports[e.to]) entityToReports[e.to] = [];
        entityToReports[e.to].push(e.from);
      }
    }
    for (const u of unsharedEntities) {
      const rep = entityToReports[u.id]?.[0] || "unassigned";
      if (!reportToUnshared[rep]) reportToUnshared[rep] = [];
      reportToUnshared[rep].push(u);
    }

    const rfNodes: Node[] = [];

    // 1. Layout Reports on Top Tier (y = 36)
    reports.forEach((n, idx) => {
      rfNodes.push({
        id: n.id,
        position: { x: 40 + idx * 270, y: 36 },
        data: { label: n.label, raw: n },
        style: {
          background: selectedNode?.id === n.id ? "#FEEDDC" : "#FFFFFF",
          border: selectedNode?.id === n.id ? "2px solid #B3530F" : "1.5px solid #1D1916",
          color: "#1D1916",
          borderRadius: 14,
          fontWeight: 700,
          fontSize: 12,
          padding: "10px 14px",
          width: 210,
          cursor: "pointer",
          boxShadow: selectedNode?.id === n.id ? "0 6px 20px rgba(179, 83, 15, 0.25)" : "0 4px 16px rgba(29, 25, 22, 0.08)",
        },
      });
    });

    // 2. Layout Shared Entities in Center Tier (y = 190)
    sharedEntities.forEach((n, idx) => {
      rfNodes.push({
        id: n.id,
        position: { x: 70 + idx * 260, y: 190 },
        data: { label: n.label, raw: n },
        style: {
          background: "#B3530F",
          border: selectedNode?.id === n.id ? "2.5px solid #FFFFFF" : "2px solid #8B400E",
          color: "#FFFFFF",
          borderRadius: 999,
          fontWeight: 700,
          fontSize: 12,
          padding: "10px 18px",
          width: 230,
          textAlign: "center" as const,
          cursor: "pointer",
          boxShadow: "0 8px 24px rgba(179, 83, 15, 0.35)",
        },
      });
    });

    // 3. Layout Unshared Entities on Bottom Tier (y = 330)
    unsharedEntities.forEach((n, idx) => {
      rfNodes.push({
        id: n.id,
        position: { x: 50 + idx * 230, y: 330 },
        data: { label: n.label, raw: n },
        style: {
          background: selectedNode?.id === n.id ? "#F3EBE1" : "#FAF8F2",
          border: selectedNode?.id === n.id ? "1.5px solid #B3530F" : "1px solid #E8E3DD",
          color: "#69605A",
          borderRadius: 999,
          fontSize: 12,
          padding: "8px 14px",
          width: 205,
          textAlign: "center" as const,
          cursor: "pointer",
        },
      });
    });

    const sharedSet = new Set(sharedEntities.map((e) => e.id));

    // Construct edges with styling for regular mentions, fuzzy matches, and semantic matches
    const rfEdges: Edge[] = edgesData.map((e, i) => {
      const isFuzzy = e.relation === "fuzzy_match";
      const isSemantic = e.relation === "semantic_match";
      const isSharedMention = sharedSet.has(e.to) || sharedSet.has(e.from);

      if (isSemantic) {
        return {
          id: `e_${i}_${e.from}_${e.to}`,
          source: e.from,
          target: e.to,
          animated: true,
          label: e.label || (e.similarity ? `Kịch bản ${e.similarity}%` : "Kịch bản giống nhau"),
          labelStyle: { fill: "#5B21B6", fontWeight: 700, fontSize: 10 },
          labelBgStyle: { fill: "#EDE9FE", rx: 6, ry: 6 },
          style: {
            stroke: "#7C3AED",
            strokeWidth: 2,
            strokeDasharray: "4 4",
          },
        };
      }

      if (isFuzzy) {
        return {
          id: `e_${i}_${e.from}_${e.to}`,
          source: e.from,
          target: e.to,
          animated: true,
          label: e.label || (e.similarity ? `Khớp mờ ${e.similarity}%` : "Khớp mờ"),
          labelStyle: { fill: "#8B400E", fontWeight: 700, fontSize: 11 },
          labelBgStyle: { fill: "#FEEDDC", rx: 6, ry: 6 },
          style: {
            stroke: "#B3530F",
            strokeWidth: 2,
            strokeDasharray: "6 4",
          },
        };
      }

      return {
        id: `e_${i}_${e.from}_${e.to}`,
        source: e.from,
        target: e.to,
        animated: isSharedMention,
        style: {
          stroke: isSharedMention ? "#B3530F" : "#C7BEB4",
          strokeWidth: isSharedMention ? 2.5 : 1.5,
        },
      };
    });

    return { nodes: rfNodes, edges: rfEdges };
  }, [nodesData, edgesData, selectedNode]);

  return (
    <div
      style={{ height }}
      className="relative w-full overflow-hidden rounded-2xl border border-[#E8E3DD] bg-[#FAF8F2]"
    >
      {/* Legend Badge Overlay */}
      <div className="absolute left-3 top-3 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-[#E8E3DD]/80 bg-white/90 px-3 py-1.5 text-[11px] font-medium text-[#69605A] backdrop-blur-sm shadow-sm">
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full border border-[#1D1916] bg-white" />
          Báo cáo
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full bg-[#B3530F]" />
          Dùng chung (Điểm liên kết)
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full border border-[#E8E3DD] bg-[#FAF8F2]" />
          Riêng lẻ
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block w-3 border-b-2 border-dashed border-[#B3530F]" />
          Khớp mờ
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block w-3 border-b-2 border-dashed border-[#7C3AED]" />
          Kịch bản giống nhau
        </span>
      </div>

      {/* Selected Node Details Drawer */}
      {selectedNode && (
        <div className="absolute bottom-3 left-3 right-16 z-10 flex items-center justify-between gap-3 rounded-xl border border-[#B3530F]/30 bg-white/95 px-4 py-2.5 text-xs text-[#1D1916] shadow-lg backdrop-blur-sm">
          <div className="flex items-center gap-2">
            <Info className="h-4 w-4 shrink-0 text-[#B3530F]" />
            <div>
              <span className="font-bold text-[#8B400E]">{selectedNode.label}</span>
              {selectedNode.title && (
                <p className="mt-0.5 max-w-lg truncate text-[11px] text-[#69605A]">
                  {selectedNode.title}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSelectedNode(null)}
            className="rounded-full p-1 text-[#7A726D] hover:bg-stone-100 hover:text-black"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <ReactFlow
        nodes={nodes}
        edges={edges}
        fitView
        onNodeClick={(_, node) => {
          const raw = node.data?.raw as GraphNodeDTO | undefined;
          if (raw) setSelectedNode(raw);
        }}
        onPaneClick={() => setSelectedNode(null)}
      >
        <Background gap={22} color="#E8E3DD" />
        <Controls />
        <MiniMap
          position="top-right"
          zoomable
          pannable
          style={{ width: 96, height: 64 }}
          className="!m-2.5 overflow-hidden rounded-lg border border-[#E8E3DD] opacity-85 shadow-sm transition hover:opacity-100"
          nodeColor={(n) =>
            String(n.style?.background || "") === "#B3530F"
              ? "#B3530F"
              : "#1D1916"
          }
          maskColor="rgba(252, 250, 248, 0.72)"
        />
      </ReactFlow>
    </div>
  );
}
