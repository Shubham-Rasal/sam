import Image from "next/image";
import { AgentLogos } from "@/components/AgentLogos";
import { Closing, DownloadButton, InstallButton, Nav } from "@/components/Chrome";
import { Connect } from "@/components/Connect";
import { Demo } from "@/components/Demo";
import { Playground } from "@/components/Playground";
import { Reel } from "@/components/Reel";
import { Samples } from "@/components/Samples";
import { AGENTS, SETUP_PROMPT } from "@/lib/agents";
import { ALL_SAMPLES } from "@/lib/samples";

const FAQ = [
  [
    "Which one should I get?",
    "If you already use an agent like Claude Code or Codex, add Sam to it. If you want to see a timeline and move things by hand, get the Mac app. You can use both.",
  ],
  [
    "Do I need an account?",
    "Sam has no login. In your agent, Sam uses the agent you already have. The Mac app needs Claude Code, Codex or OpenCode on your Mac for its chat.",
  ],
  [
    "Does my footage leave my computer?",
    "Transcribing, cutting and rendering run on your computer. The AI model you use sees what it needs to make decisions, such as the transcript and still frames. Web pages and stock clips come from the internet. If you add a Gemini key to the Mac app, it also sends your video and audio to Google to analyze them.",
  ],
  [
    "What does Sam need to run in my agent?",
    "Node 22.19 or newer, plus free tools for video, speech and graphics. Sam checks for the video, speech and graphics tools and tells your agent what is missing, so you can say yes to each install.",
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
      <main>
        <section className="mist hero">
          <h1>
            Say the edit. <em>Sam makes it.</em>
          </h1>
          <p className="lead">Install Sam in the agent you already use and start editing. Paste one message and it sets itself up. No login.</p>
          <div className="ctas">
            <InstallButton />
            <DownloadButton />
          </div>
          <AgentLogos />
          <Demo />
        </section>

        <section className="ember" id="try">
          <h2>Try asking</h2>
          <p className="lead">Pick a request and watch the clip change.</p>
          <Playground />
        </section>

        <section className="wall" id="samples">
          <h2>Any kind of video</h2>
          <p className="lead">Podcasts, UGC, cooking, gaming. Each one started as a plain clip.</p>
          <Samples ids={ALL_SAMPLES} />
          <p className="note">Edited with Sam from stock footage by Pexels creators. The words are examples, not what the people said.</p>
        </section>

        <section className="ways" id="get">
          <h2>Two ways to use Sam</h2>
          <article className="panel way" id="agent">
            <div>
              <h3>Install it in your agent</h3>
              <p>Paste one message and start working. Sam brings its own editing skills and runs on your computer.</p>
              <ul className="ticks">
                <li>No login</li>
                <li>Free to use with the agent you have</li>
                <li>Finished files land in your folder</li>
              </ul>
            </div>
            <Connect prompt={SETUP_PROMPT} agents={AGENTS} />
          </article>
          <article className="panel way" id="mac">
            <div>
              <h3>On your Mac</h3>
              <p>The same idea with a full timeline. Ask Sam for a change, or make it yourself.</p>
              <ul className="ticks">
                <li>Every edit shows up on the timeline</li>
                <li>Drag, trim or undo anything</li>
                <li>Exports on your Mac</li>
              </ul>
              <DownloadButton />
              <p className="note">For Apple silicon, macOS 14 or later</p>
              <details className="glass first-open">
                <summary>Opening it the first time</summary>
                <p>
                  Drag Sam to Applications and open it. macOS will say it can’t check the app, because it isn’t
                  notarized by Apple. Open System Settings, go to Privacy &amp; Security, and click Open Anyway.
                </p>
              </details>
            </div>
            <Image className="shot" src="/images/editor.webp" alt="Sam for Mac, with the chat on the left and the timeline under the preview" width={2000} height={1256} />
          </article>
        </section>

        <section className="how" id="how">
          <div>
            <h2>What comes back</h2>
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

        <section className="panel faq" id="faq">
          <h2>Got a question?</h2>
          {FAQ.map(([q, a]) => (
            <details key={q} className="glass">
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
