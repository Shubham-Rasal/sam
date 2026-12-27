import Image from "next/image";
import { Closing, DownloadButton, InstallButton, Nav } from "@/components/Chrome";
import { Connect } from "@/components/Connect";
import { Demo } from "@/components/Demo";
import { Headline } from "@/components/Headline";
import { Landscape } from "@/components/Landscape";
import { Playground } from "@/components/Playground";
import { Reel } from "@/components/Reel";
import { Samples } from "@/components/Samples";
import { AGENTS, SETUP_PROMPT } from "@/lib/agents";
import { ALL_SAMPLES } from "@/lib/samples";

const FAQ = [
  [
    "Do I need the Mac app?",
    "No. Sam for your agent is an MCP server with its editing skills built in, and it works on its own. The Mac app is a separate download for people who want to watch the cut, leave notes on it and chat with Sam in one window. You can use one or both.",
  ],
  [
    "Does it work on Windows and Linux?",
    "Sam for your agent supports Mac, Windows and Linux. Windows and Linux are new, and we have tested most on a Mac. The Mac app is only for Macs with Apple silicon.",
  ],
  [
    "Do I need an account?",
    "Sam has no login. In your agent, Sam uses the agent you already have. The Mac app needs Claude Code or Codex on your Mac for its chat.",
  ],
  [
    "Does my footage leave my computer?",
    "Transcribing, cutting and rendering run on your computer. The AI model you use sees what it needs to make decisions, such as the transcript and still frames. Web pages and stock clips come from the internet. If you add a Gemini key to the Mac app, it also sends your video and audio to Google to analyze them.",
  ],
  [
    "What does Sam need to run in my agent?",
    "Node 22.19 or newer, plus free tools for video, speech and graphics. Sam checks for the video, speech and graphics tools and tells your agent what is missing, so you can say yes to each install. On a Mac with Homebrew, one command can install them all. On Linux the same command installs most of them and tells you the rest.",
  ],
  [
    "What can Sam do to a video?",
    "In your agent, Sam can cut pauses and mistakes, add captions, b-roll, graphics and sound, put big words behind the speaker, show web pages with the important line marked, and export for each platform. It can also make motion graphics from scratch, like charts, maps and titles, and thumbnails. The Mac app does cuts, captions, b-roll, titles and sound. Both work best with someone talking to a camera.",
  ],
];

export default function Home() {
  return (
    <>
      <Nav />
      <main className="home-page">
        <section className="hero">
          <div className="hero-copy">
            <Headline />
            <p className="lead">Describe the cut. Sam handles the pacing, captions and cutaways inside the agent you already use.</p>
            <div className="ctas">
              <InstallButton />
              <DownloadButton />
            </div>
            <p className="proof">Free with your agent · No login · Mac app optional</p>
          </div>
          <Demo />
        </section>

        <section className="night" id="try">
          <h2>Try asking.</h2>
          <p className="lead">Pick a request and watch the clip change.</p>
          <Playground />
        </section>

        <section className="wall" id="samples">
          <h2>Any kind of video.</h2>
          <p className="lead">Podcasts, UGC, cooking, gaming. Each one started as a plain clip.</p>
          <Samples ids={ALL_SAMPLES} />
          <p className="note">Edited with Sam from stock footage by Pexels creators. The words are examples, not what the people said.</p>
        </section>

        <section className="agent" id="agent">
          <div>
            <h2>Install it in your agent.</h2>
            <p className="lead">Paste one message and start working. It adds Sam’s MCP server, which brings its own editing skills and runs on your computer.</p>
            <ul className="ticks">
              <li>No Mac app needed</li>
              <li>For Mac, Windows and Linux</li>
              <li>No login</li>
              <li>Free to use with the agent you have</li>
              <li>Finished files land in your folder</li>
            </ul>
          </div>
          <Connect prompt={SETUP_PROMPT} agents={AGENTS} />
        </section>

        <section className="mac" id="mac">
          <h2>Or leave notes in the Mac app.</h2>
          <p className="lead">The chat sits next to your cut. Stop where something looks off, say what should change, and Sam makes the edit. You can undo any of it.</p>
          <div className="tilt">
            <Image src="/images/editor.webp" alt="Sam for Mac. On the left, a chat with three timed notes and the edits Sam made for them. On the right, the finished trailer with a gold title and a caption." width={2000} height={1185} />
          </div>
          <DownloadButton />
          <p className="note">For Apple silicon, macOS 14 or later. The app is optional: <a href="#agent">Sam in your agent</a> works without it.</p>
          <details className="first-open">
            <summary>Opening it the first time</summary>
            <p>
              Drag Sam to Applications and open it. macOS will say it can’t check the app, because it isn’t
              notarized by Apple. Open System Settings, go to Privacy &amp; Security, and click Open Anyway.
            </p>
          </details>
        </section>

        <section className="how" id="how">
          <div>
            <h2>What comes back.</h2>
            <p className="lead">Sam keeps the good parts, moves in on the action and cuts away when it helps.</p>
            <dl className="stat">
              <div><dt>raw take</dt><dd>0:16</dd></div>
              <svg width="26" height="20" viewBox="0 0 26 20" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M2 10h21M15 2l8 8-8 8" /></svg>
              <div><dt>after Sam</dt><dd><em>0:08</em></dd></div>
            </dl>
          </div>
          <figure>
            <figcaption><b>Before</b>Your raw take</figcaption>
            <Reel clip="take" label="The raw take: one long, unedited shot of a barista" />
          </figure>
          <figure className="after">
            <figcaption><b><em>After</em></b>Cut by Sam</figcaption>
            <Reel clip="cut" captions label="The same take after Sam: shorter, captioned, with a cutaway" />
          </figure>
        </section>

        <section className="local">
          <Landscape name="night" />
          <h2>Sam works on your computer.</h2>
          <p>Transcribing, cutting and rendering all run on your machine. The AI model you use sees what it needs to decide, such as the transcript and still frames.</p>
          <a className="btn btn-light" href="#faq">Read the details</a>
        </section>

        <section className="faq" id="faq">
          <h2>Questions</h2>
          {FAQ.map(([q, a]) => (
            <details key={q}>
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </section>
      </main>
      <Closing />
    </>
  );
}
