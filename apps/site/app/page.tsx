import Image from "next/image";
import { AccessButton, Closing, Nav } from "@/components/Chrome";
import { Features } from "@/components/Features";
import { Reel } from "@/components/Reel";
import { SamLogo } from "@/components/SamLogo";

const SKILLS = ["talking-cut", "auto-edit", "explainer-graphics", "broll", "web-references", "sound", "packaging"];

const FAQ = [
  [
    "Does my footage leave my computer?",
    "Transcribing, cutting and rendering all run on your machine. The AI model you connect sees what it needs to make decisions, such as the transcript and still frames. Online extras like ElevenLabs voices are only used if you add a key.",
  ],
  [
    "Can I change the edit afterwards?",
    "Yes. In the editor, every change lands on a normal timeline that you can drag, trim or undo. In Claude Code, just ask for the change.",
  ],
  [
    "What kind of video is it best at?",
    "Someone talking to a camera: explainers, founder videos, podcast clips and reels.",
  ],
  ["How do I get it?", "Sam is in early access. Send a message to @bluequbit on X and we’ll get you set up."],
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
          <p className="lead">Sam cuts your take, then adds captions, b-roll, graphics and sound.</p>
          <AccessButton />
          <p className="note">For your computer, and for Claude Code</p>
          <div className="hero-phone">
            <div className="phone">
              <Reel clip="cut" captions progress label="A finished reel: a barista makes coffee, with captions and a cutaway" />
            </div>
            <ul className="asks">
              <li>Cut the dead air</li>
              <li>Caption every word</li>
              <li>Show the coffee dripping</li>
            </ul>
            <SamLogo className="hero-mark" />
          </div>
        </section>

        <section className="how" id="how">
          <div>
            <h2>How Sam works</h2>
            <p className="lead">Give Sam the raw take. It keeps the good parts, moves in on the action and cuts away when it helps.</p>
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

        <section className="panel steps">
          <h2>Drop it in. Ask. Post.</h2>
          <div className="cards">
            <article>
              <h3>Drop in a take</h3>
              <div className="screen"><Reel clip="film" label="A man filming himself with a ring light" /></div>
            </article>
            <article>
              <h3>Tell Sam what you want</h3>
              <div className="screen chat">
                <p className="me">Make this a short reel. Cut the dead air and add captions.</p>
                <p className="sam"><SamLogo className="chat-mark" />On it. Your take is 16 seconds.</p>
                <ul>
                  <li>Kept the 3 best parts</li>
                  <li>Added captions</li>
                  <li>Found a coffee close-up</li>
                </ul>
                <p className="sam"><SamLogo className="chat-mark" />Done. It’s 8 seconds now.</p>
                <p className="me">Perfect, export it for Reels</p>
              </div>
            </article>
            <article>
              <h3>Post it anywhere</h3>
              <div className="screen exports">
                <Image src="/media/still.webp" alt="The finished video, ready to export" width={720} height={1280} />
                <ul>
                  <li>Reels and Shorts<span>9:16</span></li>
                  <li>YouTube<span>16:9</span></li>
                  <li>LinkedIn and X<span>1:1</span></li>
                </ul>
              </div>
            </article>
          </div>
        </section>

        <section className="mist adds" id="adds">
          <h2>What Sam adds</h2>
          <Features />
        </section>

        <section className="panel use" id="use">
          <h2>Use it where you work</h2>
          <div className="places">
            <article className="glass">
              <h3>The desktop editor</h3>
              <p>A full timeline with Sam beside it. Ask for a change, or make it by hand.</p>
              <Image className="shot" src="/images/editor.webp" alt="The Sam editor, with the chat on the left and the timeline below the preview" width={2000} height={1256} />
            </article>
            <article className="glass">
              <h3>Inside Claude Code</h3>
              <p>Sam plugs into Claude with its own editing skills, and renders while you keep working.</p>
              <div className="claude">
                <p>Cut take-3.mov into a 40 second reel. Open on the best line.</p>
                <ul>{SKILLS.map((s) => <li key={s}>{s}</li>)}</ul>
              </div>
            </article>
          </div>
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
