import Link from "next/link";

export function HomeFooter() {
  const year = new Date().getFullYear();
  return (
    <footer className="border-t border-white/[0.08] bg-[#080c14] px-6 py-10">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 sm:flex-row">
        <p className="text-[13px] text-white/35">© {year} SAM</p>
        <nav className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[13px] text-white/45">
          <Link href="/features" className="transition hover:text-white/80">
            Features
          </Link>
          <Link href="/beta" className="transition hover:text-white/80">
            Beta
          </Link>
          <Link href="/privacy" className="transition hover:text-white/80">
            Privacy
          </Link>
          <Link href="/terms" className="transition hover:text-white/80">
            Terms
          </Link>
        </nav>
      </div>
    </footer>
  );
}
