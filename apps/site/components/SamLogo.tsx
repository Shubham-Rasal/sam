import Image from "next/image";

/** SAM brand mark — same asset as the app favicon (`apps/electron/public/favicon.png`) */
export function SamLogo({
  className = "",
  priority = false,
}: {
  className?: string;
  /** Set on above-the-fold nav for faster LCP */
  priority?: boolean;
}) {
  return (
    <Image
      src="/sam-logo.png"
      alt="SAM"
      width={1024}
      height={1024}
      priority={priority}
      className={`object-contain ${className}`}
    />
  );
}
