"use client";

import React from "react";
import { NumberTicker } from "@/components/magic/MagicEffects";

/** Tremor-style KPI metric card */
export function TremorKpiCard({
  label,
  value,
  suffix = "",
  delta,
  icon,
}: {
  label: string;
  value: number;
  suffix?: string;
  delta?: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="editorial-card rounded-2xl p-5 transition hover:-translate-y-0.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-[#69605A]">{label}</span>
        <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#FAF2E9] text-[#B3530F]">
          {icon}
        </div>
      </div>
      <div className="mt-3 flex items-baseline gap-2">
        <div className="font-sans text-3xl font-semibold text-[#1D1916]">
          <NumberTicker value={value} suffix={suffix} />
        </div>
        {delta && (
          <span className="rounded-full bg-[#1E8547]/10 px-2 py-0.5 text-[11px] font-semibold text-[#1E8547]">
            {delta}
          </span>
        )}
      </div>
    </div>
  );
}

/** Tremor-style BarList for proportional entity/channel breakdown */
export function TremorBarList({
  items,
}: {
  items: { name: string; value: number; tag?: string }[];
}) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="space-y-2.5">
      {items.map((item, idx) => (
        <div key={idx} className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="truncate font-mono font-semibold text-[#1D1916]">
              {item.name}
            </span>
            <span className="ml-2 shrink-0 font-semibold text-[#69605A]">
              {item.value} {item.tag || "báo cáo"}
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-[#FAF2E9]">
            <div
              className="h-full rounded-full bg-[#B3530F] transition-all duration-500"
              style={{ width: `${Math.max(8, (item.value / max) * 100)}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
