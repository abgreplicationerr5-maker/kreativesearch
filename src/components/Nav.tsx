"use client";

import { motion } from "framer-motion";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useApp } from "./AppProvider";
import { Logo } from "./Logo";

const NAV_ITEMS = [
  { href: "/", label: "Search" },
  { href: "/settings", label: "Settings" },
  { href: "/account", label: "Account" },
  { href: "/api-portal", label: "API" },
  { href: "/oauth-studio", label: "OAuth" },
] as const;

export function Nav() {
  const pathname = usePathname();
  const { user } = useApp();

  if (pathname.startsWith("/oauth/")) return null;

  return (
    <header className="sticky top-0 z-50 border-b border-zinc-200/80 bg-white/80 backdrop-blur-md">
      <div className="mx-auto flex h-[52px] w-full max-w-6xl items-center gap-6 px-4 sm:px-6">
        <div className="shrink-0">
          <Logo />
        </div>

        <nav
          className="flex h-full min-w-0 flex-1 items-center gap-5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          aria-label="Main navigation"
        >
          {NAV_ITEMS.map((item) => {
            const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`relative flex h-full shrink-0 items-center text-[13px] font-medium transition-colors ${
                  active ? "text-ink" : "text-muted hover:text-ink"
                }`}
              >
                {item.label}
                {active && (
                  <motion.span
                    layoutId="nav-underline"
                    className="absolute inset-x-0 -bottom-px h-px bg-ink"
                    transition={{ type: "spring", stiffness: 520, damping: 40 }}
                  />
                )}
              </Link>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          {user ? (
            <Link
              href="/account"
              className="flex items-center gap-2 text-[13px] font-medium text-ink transition-colors hover:text-accent"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-ink font-mono text-[10px] font-semibold text-white">
                {(user.email ?? "k").charAt(0).toUpperCase()}
              </span>
              <span className="hidden max-w-[160px] truncate sm:inline">{user.email}</span>
            </Link>
          ) : (
            <Link
              href="/account"
              className="inline-flex h-8 items-center rounded-lg border border-ink bg-ink px-3 text-[13px] font-medium text-white transition-colors hover:border-ink-soft hover:bg-ink-soft"
            >
              Log in
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
