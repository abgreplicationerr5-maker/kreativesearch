import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { AppProvider } from "@/components/AppProvider";
import { Nav } from "@/components/Nav";
import { PageTransition } from "@/components/PageTransition";
import { Toaster } from "@/components/Toaster";

const sans = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const mono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "KreativeSearch — Cache-first web search, API & OAuth",
  description:
    "KreativeSearch is a cache-first web search engine, a developer search API, and an OAuth 2.0 identity provider with Log In with KreativeSearch.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body className="min-h-screen bg-white font-sans text-ink antialiased">
        <AppProvider>
          <Nav />
          <main className="relative mx-auto w-full max-w-6xl px-4 pb-24 pt-8 sm:px-6">
            <PageTransition>{children}</PageTransition>
          </main>
          <Toaster />
        </AppProvider>
      </body>
    </html>
  );
}
