/** SAM brand mark — timeline / filmstrip motif */
export function SamLogo({ className = "" }: { className?: string }) {
  return (
    <svg
      className={className}
      width="32"
      height="32"
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden
    >
      <rect x="3" y="5" width="26" height="22" rx="6" stroke="#2563EB" strokeWidth="2" />
      <path
        d="M10 11h12M10 16h8M10 21h10"
        stroke="#2563EB"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="24" cy="9" r="2" fill="#2563EB" />
    </svg>
  );
}
