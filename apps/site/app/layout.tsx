import type { Metadata, Viewport } from "next";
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

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#080c14",
};

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: "Sam — The AI-native video editor",
  description:
    "Desktop video editor with an AI that runs real timeline tools. DM on X for early access.",
  icons: {
    icon: [{ url: "/sam-logo.png", type: "image/png" }],
    apple: [{ url: "/sam-logo.png", type: "image/png" }],
  },
  openGraph: {
    title: "Sam — The AI-native video editor",
    description: "Desktop AI-native video editor. DM on X for early access.",
    images: [{ url: "/images/editor.png", width: 1920, height: 1080, alt: "Sam video editor" }],
  },
  twitter: {
    card: "summary_large_image",
    images: ["/images/editor.png"],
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
      <body className="min-h-full flex flex-col font-sans text-white">
        {children}
      </body>
    </html>
  );
}
