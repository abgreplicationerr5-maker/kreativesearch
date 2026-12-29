import Link from "next/link";

/** Minimal geometric aperture mark: a vertical stem with two rays meeting at its midpoint. */
export function BrandMark({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="square"
      strokeLinejoin="miter"
      className={className}
      aria-hidden="true"
    >
      <path d="M5 3.5v17" />
      <path d="M5 12 18.5 3.5" />
      <path d="M5 12l13.5 8.5" />
    </svg>
  );
}

export function Logo({ size = "md" }: { size?: "sm" | "md" | "lg" }) {
  const mark = size === "lg" ? "h-7 w-7" : size === "sm" ? "h-4 w-4" : "h-[18px] w-[18px]";
  const text = size === "lg" ? "text-xl" : size === "sm" ? "text-[15px]" : "text-[17px]";
  return (
    <Link href="/" className="group inline-flex items-center gap-2" aria-label="KreativeSearch home">
      <BrandMark className={`${mark} shrink-0 text-ink transition-transform duration-200 group-hover:-rotate-6`} />
      <span className={`${text} font-semibold leading-none tracking-tightest text-ink`}>KreativeSearch</span>
    </Link>
  );
}
