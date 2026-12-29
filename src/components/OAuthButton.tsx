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

export function OAuthButton({ kind, theme, radius, size, onClick, fullWidth }: OAuthButtonProps) {
  const label = buttonLabel(kind);
  const isIndigo = theme === "indigo";
  return (
    <motion.button
      type="button"
      onClick={onClick}
      whileHover={{ scale: 1.02 }}
      whileTap={{ scale: 0.97 }}
      transition={{ type: "spring", stiffness: 480, damping: 26 }}
      aria-label={label}
      className={`inline-flex items-center justify-center gap-2.5 whitespace-nowrap font-semibold leading-none transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 ${
        THEME_CLASSES[theme]
      } ${RADIUS_CLASSES[radius]} ${SIZE_CLASSES[size]} ${fullWidth ? "w-full" : ""}`}
    >
      <span
        aria-hidden="true"
        className={`flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[7px] text-xs font-extrabold ${
          isIndigo ? "bg-white text-accent" : "bg-accent text-white"
        }`}
      >
        K
      </span>
      <span>{label}</span>
    </motion.button>
  );
}
