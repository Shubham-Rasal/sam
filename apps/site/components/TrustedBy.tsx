const stack = ["Remotion", "Electron", "React", "OpenCode", "FFmpeg", "SQLite"];

export function TrustedBy() {
  const row = [...stack, ...stack];
  return (
    <div className="mt-12 border-t border-black/[0.06] pt-10">
      <p className="text-center text-sm italic text-neutral-500">
        Built with a modern stack for <span className="font-semibold not-italic text-neutral-800">speed</span> and{" "}
        <span className="font-semibold not-italic text-neutral-800">control</span>
      </p>
      <div className="relative mt-6 overflow-hidden">
        <div className="flex w-max gap-16 animate-marquee opacity-70">
          {row.map((name, i) => (
            <span
              key={`${name}-${i}`}
              className="whitespace-nowrap text-lg font-semibold tracking-tight text-neutral-400"
            >
              {name}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
