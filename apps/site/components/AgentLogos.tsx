import Image from "next/image";
import { AGENTS } from "@/lib/agents";

export function AgentLogo({ id, size = 24 }: { id: string; size?: number }) {
  return <Image src={`/agents/${id}.svg`} alt="" width={size} height={size} unoptimized />;
}

export function AgentLogos() {
  return (
    <ul className="logos" aria-label="Works with">
      {AGENTS.map((a) => (
        <li key={a.id}>
          <i><AgentLogo id={a.id} size={40} /></i>
          {a.name}
        </li>
      ))}
    </ul>
  );
}
