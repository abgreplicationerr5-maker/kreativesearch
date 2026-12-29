import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#0F172A",
        card: "#F8FAFC",
        line: "#E2E8F0",
        accent: {
          DEFAULT: "#4F46E5",
          soft: "#EEF2FF",
          hover: "#4338CA",
        },
      },
      boxShadow: {
        card: "0 1px 2px rgba(15, 23, 42, 0.04), 0 8px 24px -12px rgba(15, 23, 42, 0.08)",
        "card-hover": "0 2px 4px rgba(15, 23, 42, 0.04), 0 16px 32px -16px rgba(79, 70, 229, 0.22)",
        pop: "0 24px 64px -24px rgba(15, 23, 42, 0.25)",
      },
      fontFamily: {
        sans: [
          "ui-sans-serif",
          "system-ui",
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "Roboto",
          "Helvetica Neue",
          "Arial",
          "Noto Sans",
          "sans-serif",
        ],
        mono: [
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "Monaco",
          "Consolas",
          "Liberation Mono",
          "monospace",
        ],
      },
    },
  },
  plugins: [],
};

export default config;
