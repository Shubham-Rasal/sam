import Image from "next/image";

/** The header plays the reveal once. Other placements use the still mark. */
export function SamLogo({
  className = "",
  animated = false,
}: {
  className?: string;
  animated?: boolean;
}) {
  return (
    <Image
      src={animated ? "/sam-transition.svg" : "/thumbs/logo.webp"}
      alt=""
      width={144}
      height={144}
      priority={animated}
      className={`object-contain ${className}`}
    />
  );
}

/** The large duck. It blinks now and then. */
export function Duck({ className }: { className: string }) {
  return <Image src="/sam-duck.svg" alt="" width={144} height={144} loading="eager" className={className} />;
}
