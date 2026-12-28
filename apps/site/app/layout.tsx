import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";

const allo = localFont({ src: "./fonts/AlloVariable.woff2", variable: "--font-allo", weight: "400 800", display: "swap" });

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#ffffff",
  colorScheme: "light",
};

const title = "Sam: say the edit, and Sam makes it";
const description =
  "Sam is a video editor you talk to. Add it to Claude Code, Codex or Cursor with no login. There is a Mac app too, if you want a timeline.";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "https://samedits.dev"),
  title,
  description,
  icons: {
    icon: [{ url: "/thumbs/logo.webp", type: "image/webp" }],
    apple: [{ url: "/sam-logo.png", type: "image/png" }],
  },
  openGraph: {
    title,
    description,
    images: [{ url: "/images/og.png", width: 1200, height: 630, alt: "Say the edit. Sam makes it." }],
  },
  twitter: { card: "summary_large_image", images: ["/images/og.png"] },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={allo.variable}>
      <body>
        {children}
        <Analytics />
      </body>
    </html>
  );
}
