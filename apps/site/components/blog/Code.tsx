"use client";

import { useRef, useState, type ComponentProps } from "react";

export function Code(props: ComponentProps<"pre">) {
  const ref = useRef<HTMLPreElement>(null);
  const [label, setLabel] = useState("Copy");
  return (
    <div className="code b-code">
      <pre ref={ref} tabIndex={0} {...props} />
      <button
        type="button"
        className="copy"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(ref.current?.innerText.trimEnd() ?? "");
            setLabel("Copied");
          } catch {
            setLabel("Select it to copy");
          }
          setTimeout(() => setLabel("Copy"), 2500);
        }}
      >
        <span aria-live="polite">{label}</span>
      </button>
    </div>
  );
}
