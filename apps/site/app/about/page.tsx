import type { Metadata } from "next";
import { Closing, Nav } from "@/components/Chrome";

export const metadata: Metadata = {
  title: "About Sam",
  description: "Sam is a video editor you talk to. It runs on your computer, as a desktop app or inside Claude Code.",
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
            It comes in two forms: a desktop editor with a timeline and an agent beside it, and an MCP server that gives
            Claude Code the same kind of editing skills.
          </p>
          <p>Projects, cuts and renders stay on your machine. Sam is in early access.</p>
        </section>
      </main>
      <Closing />
    </>
  );
}
