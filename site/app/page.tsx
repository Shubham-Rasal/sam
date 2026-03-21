import { CTABanner } from "@/components/CTABanner";
import { ChatWidget } from "@/components/ChatWidget";
import { DocsTeaser } from "@/components/DocsTeaser";
import { FAQ } from "@/components/FAQ";
import { Features } from "@/components/Features";
import { Footer } from "@/components/Footer";
import { Hero } from "@/components/Hero";
import { ModeDetails } from "@/components/ModeDetails";
import { ModeTabs } from "@/components/ModeTabs";
import { Navbar } from "@/components/Navbar";
import { Pricing } from "@/components/Pricing";
import { Testimonials } from "@/components/Testimonials";

export default function Home() {
  return (
    <>
      <Navbar />
      <main className="flex-1">
        <Hero />
        <ModeTabs />
        <ModeDetails />
        <Features />
        <DocsTeaser />
        <Testimonials />
        <Pricing />
        <FAQ />
        <CTABanner />
      </main>
      <Footer />
      <ChatWidget />
    </>
  );
}
