import { SiteChrome } from "@/components/SiteChrome";
import Link from "next/link";

export default function NotFound() {
  return (
    <SiteChrome>
      <div className="px-4 py-24 text-center md:px-6">
        <p className="text-sm font-medium text-white/45">404</p>
        <h1 className="mt-2 text-2xl font-semibold text-white">Page not found</h1>
        <p className="mx-auto mt-4 max-w-md text-white/55">
          That page doesn&apos;t exist or was moved.
        </p>
        <Link
          href="/"
          className="mt-8 inline-flex rounded-full bg-white px-6 py-3 text-sm font-semibold text-[#080c14] transition hover:bg-white/90"
        >
          Back to home
        </Link>
      </div>
    </SiteChrome>
  );
}
