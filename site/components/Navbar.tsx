"use client";

import Link from "next/link";
import { useState } from "react";
import { SamLogo } from "./SamLogo";

const navLinks: { label: string; href: string }[] = [
  { label: "Features", href: "/features" },
  { label: "Workflows", href: "/workflows" },
  { label: "Beta", href: "/beta" },
  { label: "Docs", href: "/docs" },
  { label: "FAQ", href: "/faq" },
];

export function Navbar() {
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-50 px-4 pt-4 md:px-6">
      <nav
        className="mx-auto flex max-w-6xl items-center justify-between gap-3 rounded-full border border-black/[0.06] bg-white px-3 py-2 shadow-[0_8px_30px_rgb(0,0,0,0.06)] md:px-5 md:py-2.5"
        aria-label="Primary"
      >
        <Link href="/" className="flex shrink-0 items-center gap-2">
          <SamLogo className="size-8" />
          <span className="text-lg font-semibold tracking-tight">SAM</span>
        </Link>

        <div className="hidden flex-1 items-center justify-center gap-1 lg:flex">
          {navLinks.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="rounded-full px-2.5 py-1.5 text-sm font-medium text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-neutral-900"
            >
              {item.label}
            </Link>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/beta"
            className="hidden rounded-full bg-neutral-100 px-4 py-2 text-sm font-semibold text-neutral-900 transition hover:bg-neutral-200 sm:inline-block"
          >
            Public beta
          </Link>
          <Link
            href="/beta"
            className="rounded-full bg-neutral-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-neutral-800"
          >
            Join beta
          </Link>
          <button
            type="button"
            className="inline-flex rounded-full p-2 text-neutral-700 hover:bg-neutral-100 lg:hidden"
            aria-expanded={open}
            aria-controls="mobile-nav"
            onClick={() => setOpen((v) => !v)}
          >
            <span className="sr-only">Menu</span>
            <svg className="size-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              {open ? (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              ) : (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
              )}
            </svg>
          </button>
        </div>
      </nav>

      {open && (
        <div
          id="mobile-nav"
          className="mx-auto mt-2 max-w-6xl rounded-2xl border border-black/[0.06] bg-white p-4 shadow-lg lg:hidden"
        >
          <div className="flex flex-col gap-1">
            {navLinks.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="rounded-lg px-3 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
                onClick={() => setOpen(false)}
              >
                {item.label}
              </Link>
            ))}
            <Link href="/beta" className="rounded-lg px-3 py-2 text-sm font-semibold hover:bg-neutral-50">
              Join beta
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
