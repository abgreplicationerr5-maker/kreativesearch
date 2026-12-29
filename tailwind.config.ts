import type { Config } from "tailwindcss";

const zinc = {
  50: "#FAFAFA",
  100: "#F4F4F5",
  200: "#E4E4E7",
  300: "#D4D4D8",
  400: "#A1A1AA",
  500: "#71717A",
  600: "#52525B",
  700: "#3F3F46",
  800: "#27272A",
  900: "#18181B",
  950: "#09090B",
};

const cobalt = {
  50: "#EFF6FF",
  100: "#DBEAFE",
  200: "#BFDBFE",
  300: "#93C5FD",
  400: "#60A5FA",
  500: "#3B82F6",
  600: "#2563EB",
  700: "#1D4ED8",
  800: "#1E40AF",
  900: "#1E3A8A",
};

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: "#09090B", soft: "#18181B" },
        paper: "#FAFAFA",
        card: "#FAFAFA",
        line: "#E5E7EB",
        muted: "#71717A",
        accent: { DEFAULT: "#2563EB", soft: "#EFF6FF", hover: "#1D4ED8" },
        // Map legacy scales onto the monochrome + cobalt system so every screen stays consistent.
        slate: zinc,
        zinc,
        indigo: cobalt,
      },
      borderRadius: {
        xl: "0.5rem",
        "2xl": "0.625rem",
        "3xl": "0.75rem",
      },
      boxShadow: {
        card: "0 1px 2px rgba(9, 9, 11, 0.04)",
        "card-hover": "0 1px 2px rgba(9, 9, 11, 0.05), 0 6px 16px -10px rgba(9, 9, 11, 0.12)",
        pop: "0 10px 30px -14px rgba(9, 9, 11, 0.22)",
      },
      fontFamily: {
        sans: ["var(--font-sans)", "ui-sans-serif", "system-ui", "-apple-system", "Segoe UI", "Arial", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "monospace"],
      },
      letterSpacing: {
        tightest: "-0.03em",
      },
    },
  },
  plugins: [],
};

export default config;
