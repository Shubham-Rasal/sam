import type { Metadata } from "next";
import Image from "next/image";
import { Closing, DownloadButton, InstallButton, Nav } from "@/components/Chrome";
import { Connect } from "@/components/Connect";
import { Demo } from "@/components/Demo";
import { Films } from "@/components/Films";
import { Headline } from "@/components/Headline";
import { Landscape } from "@/components/Landscape";
import { Playground } from "@/components/Playground";
import { Reel } from "@/components/Reel";
import { SamLogo } from "@/components/SamLogo";
import { Samples } from "@/components/Samples";
import { Versus } from "@/components/Versus";
import { AGENTS, SETUP_PROMPT } from "@/lib/agents";
import { WHAT_SAM_IS } from "@/lib/agent-docs";
import { DMG_URL, SITE_URL, SOURCE_URL } from "@/lib/links";
import { ALL_SAMPLES } from "@/lib/samples";

export const metadata: Metadata = { alternates: { canonical: "/", types: { "text/markdown": "/llms.txt" } } };

const JEPA_FILMS = [
  { id: "jepa-sam", name: "With Sam", label: "Made with Sam: pixels form a sailboat at sunset, part of it is hidden, and two encoders turn both parts into points that a predictor matches. Ends on the word JEPA" },
  { id: "jepa-plain", name: "Without Sam", label: "Made without Sam: a noisy pixel grid with a sun, planet and moon passes through an encoder and unfolds into a glowing mesh with two loops. Ends on the word JEPA" },
];

const INK_FILMS = [
  { id: "ink-snip", name: "Keep the good bit", label: "A film camera spills two hours of film. Sam the duck snips off the boring frames, and the one good frame grows to fill the screen" },
  { id: "ink-gaps", name: "Dead air", label: "A duck talks in a retro window, with a timeline full of gaps. Sam cuts the gaps and the same words play again without them" },
  { id: "ink-duck", name: "Let the duck edit", label: "Paper stickers read: My first edit took all weekend. So now a duck does it. The picture glitches to a card that says let the duck edit" },
];

const MINIATURE_FILMS = [
  { id: "miniature-shade", name: "Shade", label: "A grandmother kneels and pats soil around a sapling while a child watches. The picture cuts to the same spot forty years later: the child, now grown, rests a hand on a tall tree while another child walks up and looks into its branches. Captions read: She planted it for shade she would never sit in. Someone did" },
];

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
    "What does Sam cost?",
    "Nothing. Sam is free and open source, under the MIT license. You pay only for the agent you use it with.",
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

const LD = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "Sam",
  description: WHAT_SAM_IS,
  url: SITE_URL,
  image: `${SITE_URL}/images/og.png`,
  applicationCategory: "MultimediaApplication",
  operatingSystem: "macOS, Windows, Linux",
  offers: { "@type": "Offer", price: 0, priceCurrency: "USD" },
  license: `${SOURCE_URL}/blob/master/LICENSE`,
  downloadUrl: DMG_URL,
  sameAs: [SOURCE_URL],
};

export default function Home() {
  return (
    <>
      <Nav />
      <main>
        <section className="hero">
          <Landscape name="field" eager />
          <a className="announcement" href="#mac">
            <SamLogo className="announcement-mark" />
            There’s a Mac app too
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 6l6 6-6 6" /></svg>
          </a>
          <Headline />
          <p className="lead">Sam is a free video editor you talk to, inside the agent you already use. <span>Paste one message to set it up.</span></p>
          <div className="ctas">
            <InstallButton />
            <DownloadButton />
          </div>
          <p className="proof"><span><b>Free</b> with the agent you have</span><span><b>No login</b></span><span>No Mac app needed</span></p>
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

        <section className="skill-samples" id="skill-samples">
          <h2>Samples by skill.</h2>
          <p className="lead">Sam comes with skills, one for each kind of video. Name what you want and your agent picks the right one.</p>
          <article>
            <header>
              <h3>Animated explainers</h3>
              <span className="skill">Skill: <code>manim-film</code></span>
              <p>Name an idea and get it explained in one moving 3D shot, drawn with Manim.</p>
            </header>
            <Versus films={JEPA_FILMS} />
            <p className="note">We asked for the same thing twice: “Make a compelling 10-second Manim animation that is very complex. The topic is JEPA.” Same Claude model, one try each. Claude drew both. Sam added its film guides, the score and the checks. We made these before Sam had its Manim skill.</p>
          </article>
          <article>
            <header>
              <h3>Inked comic films</h3>
              <span className="skill">Skill: <code>comic-ink</code></span>
              <p>Bring one idea and get a short vertical film with drawings, stickers and big hand-lettered words.</p>
            </header>
            <Films films={INK_FILMS} />
            <p className="note">Claude drew all three with Sam, from code. Sam also made the music and sound effects. The scripts come with the skill.</p>
          </article>
          <article>
            <header>
              <h3>Animated stories</h3>
              <span className="skill">Skill: <code>miniature-film</code></span>
              <p>Bring a story or a voice-over and get characters acting it out on a miniature 3D set.</p>
            </header>
            <Films films={MINIATURE_FILMS} wide />
            <p className="note">Claude wrote and built all of it with Sam, from code: the people, the grass, the sky, the music. The skill needs Blender, which is free. The script comes with it.</p>
          </article>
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
          <figure>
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
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(LD).replace(/</g, "\\u003c") }} />
    </>
  );
}
