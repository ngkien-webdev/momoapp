import * as React from "react";
import { cn } from "@/lib/utils";

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("editorial-card rounded-2xl p-6", className)}
      {...props}
    />
  );
}

export function Badge({
  className,
  variant = "default",
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & {
  variant?: "default" | "high" | "medium" | "low" | "outline";
}) {
  const styles = {
    default: "bg-[#FAF2E9] text-[#8B400E] border-[#E8E3DD]",
    high: "bg-rose-700 text-white border-rose-700",
    medium: "bg-[#B3530F] text-white border-[#B3530F]",
    low: "bg-[#1E8547] text-white border-[#1E8547]",
    outline: "bg-white text-[#69605A] border-[#E8E3DD]",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-3 py-0.5 text-xs font-semibold",
        styles[variant],
        className
      )}
      {...props}
    />
  );
}

export function Button({
  className,
  variant = "primary",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "outline" | "danger";
}) {
  const styles = {
    primary:
      "rounded-full bg-[#B3530F] text-white hover:bg-[#8B400E] shadow-sm disabled:opacity-50",
    outline:
      "rounded-full border border-[#E8E3DD] bg-white text-[#1D1916] hover:bg-[#FAF8F2] shadow-sm disabled:opacity-50",
    danger:
      "rounded-full bg-rose-700 text-white hover:bg-rose-800 shadow-sm disabled:opacity-50",
  };
  return (
    <button
      className={cn(
        "inline-flex cursor-pointer items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold transition",
        styles[variant],
        className
      )}
      {...props}
    />
  );
}
