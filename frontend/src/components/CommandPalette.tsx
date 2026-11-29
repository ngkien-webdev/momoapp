"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  Search,
  ShieldCheck,
  Send,
  Presentation,
  Network,
  FlaskConical,
  ArrowRight,
  Command,
} from "lucide-react";

const COMMANDS = [
  {
    href: "/",
    title: "Kiểm tra tin nhắn & Phân tích AI",
    subtitle: "Dán tin nhắn hoặc tải ảnh OCR để AI trích xuất & đối chiếu",
    icon: ShieldCheck,
    group: "Điều hướng",
  },
  {
    href: "/gui-tin",
    title: "Góp tin lừa đảo ẩn danh",
    subtitle: "Đóng góp mảnh dữ liệu cộng đồng (tự động che PII)",
    icon: Send,
    group: "Điều hướng",
  },
  {
    href: "/demo",
    title: "Demo 3 màn hình (SMS, Zalo, Messenger)",
    subtitle: "Trình chiếu 5 bước ghép mảnh đường dây",
    icon: Presentation,
    group: "Trình diễn",
  },
  {
    href: "/ops",
    title: "Bảng điều phối Vận hành & Đồ thị",
    subtitle: "Xem đồ thị NetworkX, cụm đường dây và xuất CSV/JSON",
    icon: Network,
    group: "Quản trị",
  },
  {
    href: "/e3",
    title: "Thí nghiệm hành vi E3",
    subtitle: "Khảo sát 4 tình huống đo hiệu quả cảnh báo kèm bằng chứng",
    icon: FlaskConical,
    group: "Nghiên cứu",
  },
];

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const router = useRouter();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      } else if (e.key === "Escape") {
        setOpen(false);
      }
    };
    const onCustomOpen = () => setOpen(true);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("ghepmanh:open-cmd", onCustomOpen);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("ghepmanh:open-cmd", onCustomOpen);
    };
  }, []);

  const filtered = COMMANDS.filter(
    (c) =>
      c.title.toLowerCase().includes(query.toLowerCase()) ||
      c.subtitle.toLowerCase().includes(query.toLowerCase()) ||
      c.group.toLowerCase().includes(query.toLowerCase())
  );

  function go(href: string) {
    setOpen(false);
    setQuery("");
    router.push(href);
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-50 flex items-start justify-center bg-[#1D1916]/45 px-4 pt-[12vh] backdrop-blur-sm"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -8 }}
            transition={{ duration: 0.16 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg overflow-hidden rounded-2xl border border-[#E8E3DD] bg-white shadow-2xl"
          >
            <div className="flex items-center gap-2.5 border-b border-[#E8E3DD] px-4 py-3">
              <Search className="h-4 w-4 shrink-0 text-[#B3530F]" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm trang hoặc chức năng nhanh..."
                className="w-full bg-transparent text-sm text-[#1D1916] placeholder-[#7A726D] focus:outline-none"
              />
              <kbd className="rounded border border-[#E8E3DD] bg-[#FAF8F2] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#7A726D]">
                ESC
              </kbd>
            </div>

            <div className="max-h-80 overflow-y-auto p-2">
              {filtered.length ? (
                filtered.map((item) => (
                  <button
                    key={item.href}
                    type="button"
                    onClick={() => go(item.href)}
                    className="group flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left transition hover:bg-[#FAF2E9]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FAF8F2] text-[#B3530F] group-hover:bg-white">
                        <item.icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-[#1D1916]">
                          {item.title}
                        </div>
                        <div className="truncate text-xs text-[#69605A]">{item.subtitle}</div>
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-[#7A726D] opacity-0 transition group-hover:translate-x-0.5 group-hover:text-[#B3530F] group-hover:opacity-100" />
                  </button>
                ))
              ) : (
                <div className="py-8 text-center text-xs text-[#7A726D]">
                  Không tìm thấy lệnh phù hợp.
                </div>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-[#E8E3DD] bg-[#FAF8F2] px-4 py-2 text-[11px] text-[#7A726D]">
              <span className="inline-flex items-center gap-1">
                <Command className="h-3 w-3" /> Mở nhanh bằng Ctrl + K
              </span>
              <span>Ghép Mảnh Quick Jump</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
