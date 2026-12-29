"use client";

import { motion } from "framer-motion";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { KeyRound, Search, Settings, ShieldCheck, UserRound } from "lucide-react";
import { useApp } from "./AppProvider";
import { Logo } from "./Logo";

const NAV_ITEMS = [
  { href: "/", label: "Search", icon: Search },
  { href: "/settings", label: "Settings", icon: Settings },
  { href: "/account", label: "Account", icon: UserRound },
  { href: "/api-portal", label: "API", icon: KeyRound },
  { href: "/oauth-studio", label: "OAuth Login", icon: ShieldCheck },
] as const;

export function Nav() {
  const pathname = usePathname();
  const { user } = useApp();

  if (pathname.startsWith("/oauth/")) return null;

  const initial = (user?.user_metadata?.full_name as string | undefined)?.trim()?.charAt(0)?.toUpperCase()
    || user?.email?.charAt(0).toUpperCase()
    || null;

  return (
    <header className="sticky top-0 z-50 border-b border-line bg-white/85 backdrop-blur-xl">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-3 px-4 sm:px-6">
        <div className="shrink-0">
          <Logo />
        </div>

        <nav
          className="ml-auto flex min-w-0 flex-1 items-center gap-1 overflow-x-auto px-1 [scrollbar-width:none] sm:ml-6 sm:justify-start [&::-webkit-scrollbar]:hidden"
          aria-label="Main navigation"
        >
          {NAV_ITEMS.map((item) => {
            const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`relative flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-medium transition-colors ${
                  active ? "text-accent" : "text-slate-500 hover:text-ink"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="nav-active-pill"
                    className="absolute inset-0 rounded-full border border-indigo-100 bg-accent-soft"
                    transition={{ type: "spring", stiffness: 420, damping: 34 }}
                  />
                )}
                <Icon className="relative h-4 w-4" />
                <span className="relative">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="shrink-0">
          {user ? (
            <Link
              href="/account"
              className="flex items-center gap-2 rounded-full border border-line bg-white py-1 pl-1 pr-3 text-sm font-medium text-ink transition hover:border-indigo-200 hover:bg-card"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-accent text-xs font-bold text-white">
                {initial ?? "K"}
              </span>
              <span className="hidden max-w-[120px] truncate sm:inline">{user.email}</span>
            </Link>
          ) : (
            <Link href="/account" className="btn-primary !px-3.5 !py-2 text-[13px]">
              Log in
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
