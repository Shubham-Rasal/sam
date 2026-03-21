import { SiteChrome } from "@/components/SiteChrome";
import Link from "next/link";

export default function NotFound() {
  return (
    <SiteChrome>
      <div className="bg-cap-bg px-4 py-24 text-center md:px-6">
        <p className="text-sm font-medium text-neutral-500">404</p>
        <h1 className="mt-2 text-2xl font-semibold text-neutral-950">Page not found</h1>
        <p className="mx-auto mt-4 max-w-md text-neutral-600">
          That page doesn&apos;t exist or was moved.
        </p>
        <Link
          href="/"
          className="mt-8 inline-flex rounded-full bg-neutral-900 px-6 py-3 text-sm font-semibold text-white hover:bg-neutral-800"
        >
          Back to home
        </Link>
      </div>
    </SiteChrome>
  );
}
