import Link from "next/link";
import { ShieldCheck, Lock, EyeOff, Network } from "lucide-react";

export function Footer() {
  return (
    <footer className="mt-16 border-t border-[#E8E3DD] bg-[#FAF8F2]">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="grid gap-8 md:grid-cols-12">
          <div className="md:col-span-5">
            <Link href="/" className="inline-flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#FEEDDC] text-[#B3530F] ring-1 ring-[#B3530F]/20">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <span className="text-base font-extrabold tracking-tight text-[#1D1916]">
                GHÉP MẢNH
              </span>
            </Link>
            <p className="mt-3 max-w-sm text-xs leading-relaxed text-[#69605A]">
              Hệ thống điều tra viên AI & đồ thị tri thức cộng đồng giúp phát hiện và liên kết các
              đường dây lừa đảo trực tuyến trước khi bạn thực hiện giao dịch.
            </p>
            <div className="mt-4 flex flex-wrap gap-3 text-[11px] font-medium text-[#7A726D]">
              <span className="inline-flex items-center gap-1">
                <EyeOff className="h-3.5 w-3.5 text-[#B3530F]" /> Ẩn danh PII
              </span>
              <span className="inline-flex items-center gap-1">
                <Network className="h-3.5 w-3.5 text-[#B3530F]" /> Đồ thị NetworkX
              </span>
              <span className="inline-flex items-center gap-1">
                <Lock className="h-3.5 w-3.5 text-[#B3530F]" /> Dữ liệu mẫu tách biệt
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-6 text-xs md:col-span-7 md:grid-cols-3">
            <div>
              <div className="font-bold uppercase tracking-wider text-[#1D1916]">Công cụ</div>
              <ul className="mt-3 space-y-2 text-[#69605A]">
                <li>
                  <Link href="/" className="transition hover:text-[#B3530F]">
                    Kiểm tra tin nhắn
                  </Link>
                </li>
                <li>
                  <Link href="/gui-tin" className="transition hover:text-[#B3530F]">
                    Góp tin ẩn danh
                  </Link>
                </li>
                <li>
                  <Link href="/demo" className="transition hover:text-[#B3530F]">
                    Demo 3 màn hình
                  </Link>
                </li>
              </ul>
            </div>
            <div>
              <div className="font-bold uppercase tracking-wider text-[#1D1916]">Nghiên cứu & Ops</div>
              <ul className="mt-3 space-y-2 text-[#69605A]">
                <li>
                  <Link href="/ops" className="transition hover:text-[#B3530F]">
                    Bảng điều phối (Ops)
                  </Link>
                </li>
                <li>
                  <Link href="/e3" className="transition hover:text-[#B3530F]">
                    Thí nghiệm hành vi E3
                  </Link>
                </li>
              </ul>
            </div>
            <div className="col-span-2 md:col-span-1">
              <div className="font-bold uppercase tracking-wider text-[#1D1916]">Lưu ý pháp lý</div>
              <p className="mt-3 leading-relaxed text-[#7A726D]">
                Cảnh báo mang tính chất tham khảo dựa trên dữ liệu cộng đồng và tra cứu thụ động,
                không phải kết luận pháp lý.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-[#E8E3DD] pt-6 text-[11px] text-[#7A726D]">
          <span>© 2026 Ghép Mảnh — MoMo Tech Contest 2026</span>
          <span>LangGraph · Mistral AI · Presidio · NetworkX · RapidFuzz</span>
        </div>
      </div>
    </footer>
  );
}
