"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShieldCheck, ArrowRight, X, Search } from "lucide-react";
import { motion } from "framer-motion";
import { API_URL } from "@/lib/api";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/", label: "Kiểm tra tin" },
  { href: "/gui-tin", label: "Góp tin" },
  { href: "/demo", label: "Demo" },
  { href: "/ops", label: "Bảng vận hành" },
  { href: "/e3", label: "Thí nghiệm E3" },
];

export function NavBar() {
  const pathname = usePathname();
  const [showBanner, setShowBanner] = useState(true);

  useEffect(() => {
    // Pre-warm Render free-tier backend as soon as any page loads
    fetch(`${API_URL}/api/health`).catch(() => {});
  }, []);

  return (
    <div className="sticky top-0 z-30">
      {/* Charcoal top announcement bar */}
      {showBanner && (
        <div className="relative bg-[#1D1916] px-8 py-2 text-center text-xs text-white/90">
          <span>
            <strong className="font-semibold text-white">MoMo Tech Contest 2026:</strong>{" "}
            Ghép bằng chứng thật từ nhiều người để lộ đường dây lừa đảo trước khi chuyển tiền.{" "}
          </span>
          <Link
            href="/demo"
            className="ml-1 font-semibold underline decoration-white/50 underline-offset-4 transition hover:text-amber-200"
          >
            Xem cách hoạt động
          </Link>
          <button
            type="button"
            onClick={() => setShowBanner(false)}
            aria-label="Đóng thông báo"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-white/60 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Warm cream transparent 64px header */}
      <header className="border-b border-[#E8E3DD]/90 bg-[#FCFAF8]/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/" className="group flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#FEEDDC] text-[#B3530F] ring-1 ring-[#B3530F]/20 transition group-hover:scale-105">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <span className="text-base font-extrabold tracking-tight text-[#1D1916]">
              GHÉP MẢNH
            </span>
          </Link>

          <nav className="hidden items-center gap-1.5 text-sm font-medium md:flex">
            {LINKS.map((l) => {
              const active = pathname === l.href;
              return (
                <Link
                  key={l.href}
                  href={l.href}
                  className={cn(
                    "relative rounded-full px-3.5 py-1.5 transition",
                    active ? "font-semibold text-[#8B400E]" : "text-[#69605A] hover:text-[#1D1916]"
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="nav-pill"
                      transition={{ type: "spring", stiffness: 380, damping: 30 }}
                      className="absolute inset-0 -z-10 rounded-full bg-[#FEEDDC]/85"
                    />
                  )}
                  {l.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event("ghepmanh:open-cmd"))}
              title="Mở bảng điều hướng nhanh (Ctrl + K)"
              className="hidden items-center gap-1.5 rounded-full border border-[#E8E3DD] bg-white px-3 py-1.5 text-xs font-medium text-[#69605A] shadow-sm transition hover:border-[#B3530F] hover:text-[#1D1916] sm:inline-flex"
            >
              <Search className="h-3.5 w-3.5 text-[#B3530F]" />
              <span>Tìm nhanh</span>
              <kbd className="rounded bg-[#FAF8F2] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#7A726D]">
                Ctrl K
              </kbd>
            </button>
            <Link
              href="/gui-tin"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#B3530F] px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-[#8B400E] active:scale-[0.98] sm:text-sm"
            >
              Góp một tin <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {/* Mobile sub-nav */}
        <div className="flex gap-2 overflow-x-auto border-t border-[#E8E3DD]/60 px-4 py-2 text-xs font-medium md:hidden">
          {LINKS.map((l) => {
            const active = pathname === l.href;
            return (
              <Link
                key={l.href}
                href={l.href}
                className={cn(
                  "whitespace-nowrap rounded-full px-3 py-1 transition",
                  active
                    ? "bg-[#FEEDDC] font-semibold text-[#8B400E]"
                    : "text-[#69605A] hover:bg-[#FAF8F2]"
                )}
              >
                {l.label}
              </Link>
            );
          })}
        </div>
      </header>
    </div>
  );
}
