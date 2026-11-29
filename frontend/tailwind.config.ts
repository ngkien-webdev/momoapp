import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
        serif: ["var(--font-sans)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
      },
      colors: {
        cream: "#FCFAF8",
        sand: "#FAF8F2",
        peach: "#FAF2E9",
        stoneborder: "#E8E3DD",
        ink: {
          DEFAULT: "#1D1916",
          secondary: "#69605A",
          muted: "#7A726D",
        },
        brand: {
          DEFAULT: "#B3530F",
          dark: "#8B400E",
          soft: "#FEEDDC",
        },
      },
    },
  },
  plugins: [],
};
export default config;
