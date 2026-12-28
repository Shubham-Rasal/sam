import type { Metadata } from "next";
import { Closing, Nav } from "@/components/Chrome";
import { SOURCE_URL } from "@/lib/links";

export const metadata: Metadata = {
  title: "About Sam",
  description: "Sam is a video editor you talk to. It runs on your computer, inside your own agent or as a Mac app.",
  alternates: { canonical: "/about" },
};

export default function AboutPage() {
  return (
    <>
      <Nav />
      <main>
        <section className="mist prose">
          <h1>About Sam</h1>
          <p>
            Sam is a video editor you talk to. Ask for a cut, a caption or a graphic, and it runs the real editing
            tools instead of telling you how to do it.
          </p>
          <p>
            It comes in two forms, and each works without the other. One is an MCP server that gives Claude Code, Codex,
            Cursor and other agents editing tools and skills, on Mac, Windows or Linux. The other is a Mac app with a
            timeline and Sam beside it.
          </p>
          <p>
            Sam is free and <a href={SOURCE_URL}>open source</a> under the MIT license. Projects, cuts and renders stay on your
            machine, and there is no login.
          </p>
        </section>
      </main>
      <Closing />
    </>
  );
}
