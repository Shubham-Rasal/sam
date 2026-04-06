import Link from "next/link";
import { SamLogo } from "./SamLogo";

const columns = [
  {
    title: "Product",
    links: [
      { label: "Features", href: "/features" },
      { label: "Workflows", href: "/workflows" },
      { label: "Public beta", href: "/beta" },
      { label: "Docs", href: "/docs" },
    ],
  },
  {
    title: "SAM",
    links: [
      { label: "FAQ", href: "/faq" },
      { label: "Privacy", href: "/privacy" },
      { label: "Security", href: "/security" },
      { label: "Contact", href: "/contact" },
      { label: "Terms", href: "/terms" },
    ],
  },
  {
    title: "Use cases",
    links: [
      { label: "YouTube & social cuts", href: "/use-cases/youtube-social" },
      { label: "Course & tutorial videos", href: "/use-cases/courses" },
      { label: "Internal comms", href: "/use-cases/internal-comms" },
      { label: "Rough assembly", href: "/use-cases/rough-assembly" },
      { label: "B-roll assembly", href: "/use-cases/b-roll" },
    ],
  },
] as const;

export function Footer() {
  return (
    <footer className="border-t border-black/[0.06] bg-cap-bg px-4 pb-12 pt-16 md:px-6">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-col gap-10 lg:flex-row lg:justify-between">
          <div>
            <Link href="/" className="flex items-center gap-2">
              <SamLogo className="size-9" />
              <span className="text-lg font-semibold">SAM</span>
            </Link>
            <p className="mt-4 max-w-xs text-sm text-neutral-600">
              AI-assisted video editor in <span className="font-medium text-neutral-800">public beta</span> — agentic
              timeline editing with local files and Remotion preview. Not open source.
            </p>
            <div className="mt-6 flex gap-4 text-sm text-neutral-600">
              <Link href="/beta" className="hover:text-neutral-900">
                Join beta
              </Link>
              <Link href="/docs" className="hover:text-neutral-900">
                Docs
              </Link>
            </div>
          </div>

          <div className="grid flex-1 grid-cols-2 gap-10 sm:grid-cols-3">
            {columns.map((col) => (
              <div key={col.title}>
                <h3 className="text-sm font-semibold text-neutral-900">{col.title}</h3>
                <ul className="mt-4 space-y-2">
                  {col.links.map((item) => (
                    <li key={item.label}>
                      <Link href={item.href} className="text-sm text-neutral-600 hover:text-neutral-900">
                        {item.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-14 flex flex-col gap-4 border-t border-black/[0.06] pt-8 text-sm text-neutral-500 sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} SAM. All rights reserved.</p>
          <div className="flex flex-wrap gap-6">
            <Link href="/terms" className="hover:text-neutral-800">
              Terms
            </Link>
            <Link href="/privacy" className="hover:text-neutral-800">
              Privacy
            </Link>
            <Link href="/beta" className="hover:text-neutral-800">
              Public beta
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
