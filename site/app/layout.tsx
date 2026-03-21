import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: "SAM — AI-assisted video editor (public beta)",
  description:
    "SAM is an agentic video editor in public beta — proprietary, not open source. Timeline and storyboard workflows with a local workspace and Remotion preview.",
  openGraph: {
    title: "SAM — AI-assisted video editor (public beta)",
    description:
      "Public beta: agentic editing, local workspace, Remotion preview. Not generally available; not open source.",
    images: [{ url: "/images/sam/hero-editor.png", width: 1200, height: 675, alt: "SAM video editor" }],
  },
  twitter: {
    card: "summary_large_image",
    images: ["/images/sam/hero-editor.png"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full scroll-smooth antialiased`}
    >
      <body className="min-h-full flex flex-col font-sans text-neutral-950">
        {children}
      </body>
    </html>
  );
}
