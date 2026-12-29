import Link from "next/link";

export function Logo({ size = "md" }: { size?: "sm" | "md" | "lg" }) {
  const mark =
    size === "lg" ? "h-11 w-11 rounded-2xl text-xl" : size === "sm" ? "h-7 w-7 rounded-lg text-sm" : "h-8 w-8 rounded-xl text-base";
  const text = size === "lg" ? "text-2xl" : size === "sm" ? "text-base" : "text-lg";
  return (
    <Link href="/" className="group inline-flex items-center gap-2.5" aria-label="KreativeSearch home">
      <span
        className={`relative flex ${mark} items-center justify-center bg-accent font-extrabold text-white shadow-[0_6px_18px_-6px_rgba(79,70,229,0.7)] transition-transform duration-200 group-hover:scale-105`}
      >
        K
        <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-white ring-2 ring-accent" />
      </span>
      <span className={`${text} font-semibold tracking-tight text-ink`}>
        Kreative<span className="text-accent">Search</span>
      </span>
    </Link>
  );
}
