import { ChatWidget } from "@/components/ChatWidget";
import { HomeFooter } from "@/components/HomeFooter";

export function SiteChrome({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col overflow-x-hidden bg-[#080c14] text-white">
      <main className="flex-1">{children}</main>
      <HomeFooter />
      <ChatWidget />
    </div>
  );
}
