"use client";

import React, { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

/** React Bits style: editorial blur-to-sharp entrance for display headlines */
export function BlurText({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  const words = text.split(" ");
  return (
    <span className={cn("inline-flex flex-wrap gap-x-[0.26em]", className)}>
      {words.map((word, idx) => (
        <motion.span
          key={idx}
          initial={{ opacity: 0, filter: "blur(8px)", y: 8 }}
          animate={{ opacity: 1, filter: "blur(0px)", y: 0 }}
          transition={{ duration: 0.45, delay: idx * 0.04, ease: "easeOut" }}
          className="inline-block"
        >
          {word}
        </motion.span>
      ))}
    </span>
  );
}

/** React Bits style: interactive cursor-tracking warm spotlight card */
export function SpotlightCard({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x: 0, y: 0, active: false });

  return (
    <div
      ref={ref}
      onMouseMove={(e) => {
        const rect = ref.current?.getBoundingClientRect();
        if (!rect) return;
        setPos({ x: e.clientX - rect.left, y: e.clientY - rect.top, active: true });
      }}
      onMouseLeave={() => setPos((p) => ({ ...p, active: false }))}
      className={cn("editorial-card relative overflow-hidden rounded-2xl p-6", className)}
    >
      <div
        className="pointer-events-none absolute -inset-px transition-opacity duration-300"
        style={{
          opacity: pos.active ? 1 : 0,
          background: `radial-gradient(360px circle at ${pos.x}px ${pos.y}px, rgba(179, 83, 15, 0.09), transparent 65%)`,
        }}
      />
      <div className="relative z-10">{children}</div>
    </div>
  );
}

/** Magic UI style: animated terracotta border beam accent */
export function BorderBeam({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "pointer-events-none absolute inset-0 rounded-[inherit] border border-[#B3530F]/25",
        className
      )}
    >
      <motion.div
        className="absolute -top-px left-0 h-[2px] w-28 bg-gradient-to-r from-transparent via-[#B3530F] to-transparent"
        animate={{ left: ["-15%", "105%"] }}
        transition={{ duration: 3.4, repeat: Infinity, ease: "linear" }}
      />
    </div>
  );
}

/** Magic UI style: smooth animated number ticker */
export function NumberTicker({
  value,
  suffix = "",
  className,
}: {
  value: number;
  suffix?: string;
  className?: string;
}) {
  const [display, setDisplay] = useState(0);
  useEffect(() => {
    let frame = 0;
    const total = 24;
    const id = setInterval(() => {
      frame += 1;
      const eased = 1 - Math.pow(1 - frame / total, 3);
      setDisplay(Math.round(value * eased));
      if (frame >= total) clearInterval(id);
    }, 18);
    return () => clearInterval(id);
  }, [value]);

  return (
    <span className={cn("tabular-nums", className)}>
      {display}
      {suffix}
    </span>
  );
}

/** Magic UI style: AnimatedBeam SVG connecting 3 separate victims -> Ghép Mảnh AI -> Exposed Ring */
export function AnimatedBeamCollage() {
  return (
    <div className="relative overflow-hidden rounded-3xl border border-[#E8E3DD] bg-[#FAF8F2] p-5 shadow-sm sm:p-6">
      <BorderBeam />
      <div className="mb-4 flex items-center justify-between text-xs font-semibold text-[#69605A]">
        <span>Mỗi mảnh nằm một nơi</span>
        <span className="rounded-full bg-[#FEEDDC] px-2.5 py-0.5 text-[11px] font-bold text-[#8B400E]">
          Animated Beam · Live AI
        </span>
      </div>

      <div className="relative grid items-center gap-4 sm:grid-cols-12">
        {/* Animated SVG beams behind cards */}
        <svg
          className="pointer-events-none absolute inset-0 hidden h-full w-full sm:block"
          viewBox="0 0 500 280"
          preserveAspectRatio="none"
        >
          {[48, 140, 232].map((y, idx) => (
            <g key={idx}>
              <path
                d={`M 235 ${y} C 300 ${y}, 310 140, 355 140`}
                fill="none"
                stroke="#E8E3DD"
                strokeWidth="2"
                strokeDasharray="4 4"
              />
              <motion.path
                d={`M 235 ${y} C 300 ${y}, 310 140, 355 140`}
                fill="none"
                stroke="#B3530F"
                strokeWidth="2.5"
                strokeLinecap="round"
                initial={{ pathLength: 0.25, pathOffset: 0 }}
                animate={{ pathOffset: [0, 1] }}
                transition={{
                  duration: 2.2,
                  delay: idx * 0.45,
                  repeat: Infinity,
                  ease: "linear",
                }}
              />
            </g>
          ))}
        </svg>

        {/* Left 3 separate victim messages */}
        <div className="relative z-10 space-y-2.5 sm:col-span-7">
          {[
            {
              who: "Người #1 · SMS",
              tag: "Phí ship 28k",
              snippet: "STK 190388445566 · Zalo 0912.345.678",
            },
            {
              who: "Người #2 · Zalo",
              tag: "Tuyển CTV",
              snippet: "shopee-ctv-vn.xyz · gọi 0912 345 678",
            },
            {
              who: "Người #3 · Messenger",
              tag: "Hoàn tiền",
              snippet: "shopee-ctv-vn.xyz · STK 190388445566",
            },
          ].map((m, i) => (
            <motion.div
              key={i}
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.12 * i, duration: 0.35 }}
              className="editorial-card rounded-2xl p-3"
            >
              <div className="flex items-center justify-between text-[11px] font-semibold text-[#7A726D]">
                <span>{m.who}</span>
                <span className="text-[#B3530F]">{m.tag}</span>
              </div>
              <div className="mt-1 font-mono text-[11px] font-semibold text-[#1D1916]">
                {m.snippet}
              </div>
            </motion.div>
          ))}
        </div>

        {/* Right exposed ring hub */}
        <div className="relative z-10 sm:col-span-5">
          <motion.div
            initial={{ scale: 0.94, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ delay: 0.35, duration: 0.45 }}
            className="rounded-2xl border-2 border-[#B3530F] bg-white p-4 text-center shadow-lg shadow-[#B3530F]/10"
          >
            <div className="mx-auto inline-flex rounded-full bg-[#FEEDDC] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#8B400E]">
              Ghép Mảnh AI
            </div>
            <div className="mt-2 font-sans text-lg font-semibold text-[#1D1916]">
              1 Đường dây chung
            </div>
            <div className="mt-1 text-xs text-[#69605A]">
              3 thực thể trùng khớp chéo kênh
            </div>
            <div className="mt-3 inline-flex items-center gap-1 rounded-full bg-[#1E8547]/10 px-3 py-1 font-mono text-xs font-bold text-[#1E8547]">
              Độ tin cậy <NumberTicker value={88} suffix="%" />
            </div>
          </motion.div>
        </div>
      </div>
    </div>
  );
}
