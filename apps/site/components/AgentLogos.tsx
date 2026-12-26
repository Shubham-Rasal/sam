import Image from "next/image";

export function AgentLogo({ id, size = 24 }: { id: string; size?: number }) {
  return <Image src={`/agents/${id}.svg`} alt="" width={size} height={size} unoptimized />;
}
