"use client";

import { useEffect } from "react";
import { ImagePlus, X } from "lucide-react";
import { Button } from "@/components/ui/primitives";

interface OcrComingSoonModalProps {
  open: boolean;
  onClose: () => void;
}

/** Mini modal shown when clicking the OCR upload area while the feature is being finalized. */
export function OcrComingSoonModal({ open, onClose }: OcrComingSoonModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="ocr-coming-soon-title"
    >
      <div
        className="relative w-full max-w-sm rounded-2xl border border-[#E8E3DD] bg-white p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng cửa sổ"
          className="absolute right-3 top-3 rounded-full p-1 text-[#7A726D] transition hover:bg-[#FAF8F2] hover:text-[#1D1916]"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FEEDDC] text-[#B3530F]">
            <ImagePlus className="h-5 w-5" />
          </div>
          <div className="pr-4">
            <h3
              id="ocr-coming-soon-title"
              className="text-sm font-bold text-[#1D1916]"
            >
              Tính năng đang trong quá trình hoàn thiện
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#69605A]">
              Chức năng quét ảnh chụp màn hình (OCR tự động) đang được hoàn thiện.
              Bạn vui lòng dán trực tiếp nội dung tin nhắn vào ô bên dưới để kiểm tra ngay nhé.
            </p>
          </div>
        </div>

        <div className="mt-4 flex justify-end">
          <Button
            type="button"
            onClick={onClose}
            className="whitespace-nowrap rounded-xl px-4 py-1.5 text-xs font-semibold"
          >
            Đã hiểu
          </Button>
        </div>
      </div>
    </div>
  );
}
