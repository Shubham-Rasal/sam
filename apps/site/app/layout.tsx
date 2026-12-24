import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({ variable: "--font-jakarta", subsets: ["latin"] });

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#faf5ee",
  colorScheme: "light",
};

const title = "Sam: say the edit, and Sam makes it";
const description =
  "Sam cuts your take, then adds captions, graphics, b-roll and sound. Use the desktop editor, or ask from Claude Code.";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "https://sam.shubhamrasal.com"),
  title,
  description,
  icons: {
    icon: [{ url: "/sam-logo.png", type: "image/png" }],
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
    <html lang="en" className={jakarta.variable}>
      <body>{children}</body>
    </html>
  );
}
