import type { Metadata } from "next";
import { Closing, Nav } from "@/components/Chrome";

export const metadata: Metadata = {
  title: "About Sam",
  description: "Sam is a video editor you talk to. It runs on your computer, as a Mac app or inside your own agent.",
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
            It comes in two forms: a Mac app with a timeline and Sam beside it, and an MCP server that gives Claude Code,
            Codex, Cursor and other agents the same kind of editing skills.
          </p>
          <p>Projects, cuts and renders stay on your machine, and there is no login.</p>
        </section>
      </main>
      <Closing />
    </>
  );
}
