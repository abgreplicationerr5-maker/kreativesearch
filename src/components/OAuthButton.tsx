"use client";

import { motion } from "framer-motion";
import {
  RADIUS_CLASSES,
  SIZE_CLASSES,
  THEME_CLASSES,
  buttonLabel,
  type OAuthButtonKind,
  type OAuthRadius,
  type OAuthSize,
  type OAuthTheme,
} from "@/lib/oauthWidget";

export interface OAuthButtonProps {
  kind: OAuthButtonKind;
  theme: OAuthTheme;
  radius: OAuthRadius;
  size: OAuthSize;
  onClick: () => void;
  fullWidth?: boolean;
}

/** Compact mark used inside the OAuth button (same geometry as the site mark). */
export function ButtonMark({ inverted = false }: { inverted?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="square"
      strokeLinejoin="miter"
      className={`h-[15px] w-[15px] shrink-0 ${inverted ? "text-white" : "text-ink"}`}
      aria-hidden="true"
    >
      <path d="M5 3.5v17" />
      <path d="M5 12 18.5 3.5" />
      <path d="M5 12l13.5 8.5" />
    </svg>
  );
}

export function OAuthButton({ kind, theme, radius, size, onClick, fullWidth }: OAuthButtonProps) {
  const label = buttonLabel(kind);
  return (
    <motion.button
      type="button"
      onClick={onClick}
      whileHover={{ y: -1 }}
      whileTap={{ scale: 0.985 }}
      transition={{ duration: 0.12 }}
      aria-label={label}
      className={`inline-flex items-center justify-center gap-2.5 whitespace-nowrap font-medium leading-none transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:ring-offset-2 ${
        THEME_CLASSES[theme]
      } ${RADIUS_CLASSES[radius]} ${SIZE_CLASSES[size]} ${fullWidth ? "w-full" : ""}`}
    >
      <ButtonMark inverted={theme === "ink"} />
      <span>{label}</span>
    </motion.button>
  );
}
