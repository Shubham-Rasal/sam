import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-[100svh] min-h-dvh flex-col items-center justify-center bg-[#080c14] px-6 py-12 font-[var(--font-geist-sans)] text-white supports-[min-height:100dvh]:min-h-[100dvh] pl-[max(1.5rem,env(safe-area-inset-left))] pr-[max(1.5rem,env(safe-area-inset-right))] pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))]">
      <p className="text-sm font-medium text-white/45">404</p>
      <h1 className="mt-2 text-center text-xl font-semibold sm:text-2xl">Page not found</h1>
      <p className="mx-auto mt-4 max-w-md text-center text-[15px] text-white/55 sm:text-base">
        That page doesn&apos;t exist or was moved.
      </p>
      <Link
        href="/"
        className="mt-8 inline-flex min-h-[48px] min-w-[160px] touch-manipulation items-center justify-center rounded-xl border border-white/20 px-6 py-3 text-sm font-medium text-white/80 transition hover:border-white/40 hover:text-white"
      >
        Back to home
      </Link>
    </div>
  );
}
