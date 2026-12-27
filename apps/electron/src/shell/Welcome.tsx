import React, { useCallback, useEffect, useRef, useState } from 'react';
import drip from '../assets/welcome/drip.mp4';
import take from '../assets/welcome/take.mp4';
import poster from '../assets/welcome/take.webp';
import trim from '../assets/welcome/trim.mp4';
import { AgentSetup } from '../editor/AgentSetup';
import { AGENT_NAMES, useAgentStatuses } from '../editor/useAgentChat';
import { patchGlobalSettings, readGlobalSettings } from '../settings/global-settings';
import { useFileDrop } from './Footage';
import { SamDuck, type DuckMood } from './SamDuck';

const prefersLessMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

type Scene = 'hello' | 'try' | 'agent';

/** The first thing anyone sees: Sam says hello by editing himself, takes a request, and finds his agent. */
export function Welcome({ onDone }: { onDone: (files: string[]) => void }) {
  const [scene, setScene] = useState<Scene>('hello');
  const [talking, setTalking] = useState(false);
  const [mood, setMood] = useState<DuckMood>('awake');
  const [met, setMet] = useState(false);
  const dropping = useFileDrop(onDone);
  // Looked up from the start, so the answer is usually there by the time it is asked for.
  const agents = useAgentStatuses(true);

  const go = (next: Scene) => {
    setTalking(false);
    setMood('awake');
    setMet(true);
    setScene(next);
  };

  return (
    <main className="sam-hello" data-scene={scene}>
      <div className="sam-hello-bar">
        {scene !== 'hello' && (
          <button type="button" onClick={() => go(scene === 'agent' ? 'try' : 'hello')}>
            Back
          </button>
        )}
        <span />
        {scene !== 'agent' && (
          <button type="button" onClick={() => onDone([])}>
            Skip
          </button>
        )}
      </div>
      {!met && (
        <svg className="sam-hello-play" viewBox="0 0 128 128" aria-hidden="true">
          <circle cx="64" cy="64" r="43" fill="none" stroke="currentColor" strokeWidth="6" />
          <path d="M53 45L84 64 53 83Z" fill="currentColor" stroke="currentColor" strokeWidth="6" strokeLinejoin="round" />
        </svg>
      )}
      <SamDuck className="sam-hello-duck" mood={dropping ? 'hungry' : mood} talking={talking} />
      {scene === 'hello' && <Hello met={met} onTalking={setTalking} onNext={() => go('try')} />}
      {scene === 'try' && <TryIt onTalking={setTalking} onMood={setMood} onNext={() => go('agent')} />}
      {scene === 'agent' && <FindAgent agents={agents} onMood={setMood} onDone={() => onDone([])} />}
    </main>
  );
}

/** The main button of a scene has the focus, so Enter goes on. A `quiet` one is not what Sam hopes for. */
function Next({ children, quiet, onClick }: { children: React.ReactNode; quiet?: boolean; onClick: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  // Not autoFocus, which would scroll the headline away in a small window.
  useEffect(() => {
    if (!quiet) button.current?.focus({ preventScroll: true });
  }, [quiet]);
  return (
    <button ref={button} type="button" className={`sam-hello-next${quiet ? ' is-quiet' : ''}`} onClick={onClick}>
      {children}
    </button>
  );
}

// ---- Hello ----

/** What Sam says. The words marked `cut` are the ones he takes out again. */
const GREETING: Array<Array<{ text: string; cut?: boolean; pause?: number }>> = [
  [{ text: 'Um, so', cut: true, pause: 520 }, { text: 'Hi.', pause: 420 }],
  [{ text: 'uh,', cut: true, pause: 420 }, { text: 'I’m', pause: 220 }],
  [{ text: 'like,', cut: true, pause: 420 }, { text: 'Sam.', pause: 700 }],
];
const WORDS = GREETING.flat();
/** The play button turns into Sam first. */
const REVEAL_MS = 1250;
const STRIKE_MS = 1050;
const CLOSE_MS = 520;
/** Steps after the last word: the filler is struck out, then gone, then Sam gets to the point. */
const STRUCK = WORDS.length + 1;
const CLOSED = STRUCK + 1;
const SETTLED = CLOSED + 1;

function Hello({ met, onTalking, onNext }: { met: boolean; onTalking: (talking: boolean) => void; onNext: () => void }) {
  const [step, setStep] = useState(() => (met || prefersLessMotion() ? SETTLED : 0));

  useEffect(() => {
    if (step === SETTLED) return;
    const wait = step === 0 ? REVEAL_MS : step < STRUCK ? WORDS[step - 1].pause ?? 0 : step === STRUCK ? STRIKE_MS : CLOSE_MS;
    const id = setTimeout(() => setStep(step + 1), wait);
    return () => clearTimeout(id);
  }, [step]);

  const speaking = step > 0 && step < STRUCK;
  useEffect(() => onTalking(speaking), [speaking, onTalking]);

  let index = 0;
  return (
    <section className="sam-hello-text" onClick={() => setStep(SETTLED)}>
      <h1 aria-label="Hi. I’m Sam." data-struck={step >= STRUCK || undefined} data-closed={step >= CLOSED || undefined}>
        {GREETING.map((line, l) => (
          <span key={l} className="sam-hello-line">
            {line.map(({ text, cut }) => {
              const said = step > index++;
              return (
                <span key={text} className={cut ? 'sam-hello-word is-cut' : 'sam-hello-word'} data-said={said || undefined}>
                  <span>{text}</span>
                </span>
              );
            })}
          </span>
        ))}
      </h1>
      {/* Takes its place from the start, so the greeting does not move when it appears. */}
      <div key={String(step === SETTLED)} className="sam-hello-rise" data-waiting={step < SETTLED || undefined}>
        <p>That’s the job. You say what you want from your footage, and I make the cut.</p>
        <Next onClick={onNext}>Try me</Next>
      </div>
    </section>
  );
}

// ---- Try it ----

type Ask = 'cut' | 'captions' | 'broll';
const ASKS: Array<{ id: Ask; say: string; done: string }> = [
  { id: 'cut', say: 'Cut the dead air', done: '16 seconds is now 8.' },
  { id: 'captions', say: 'Caption every word', done: 'Each word lands as it’s said.' },
  { id: 'broll', say: 'Show the coffee dripping', done: 'Cut to a shot of it, then back.' },
];
const WORKING_MS = 1100;
/** In seconds, all within the part that stays after the cut. */
const RAW = 15.7;
const CUT = 8.4;
const CLIPS = [3, 2.4, 3];
const BROLL = [3, 5.15] as const;
const CAPTIONS: Array<[from: number, to: number, words: string[]]> = [
  [0, 1.5, ['wet', 'the', 'grounds']],
  [1.5, 3, ['wait', 'thirty', 'seconds']],
  [3, 5.15, ['let', 'it', 'bloom']],
  [5.15, 6.8, ['then', 'pour', 'slowly']],
  [6.8, 8.4, ['in', 'small', 'circles']],
];
const percent = (seconds: number) => `${(seconds / RAW) * 100}%`;

function TryIt({ onTalking, onMood, onNext }: { onTalking: (t: boolean) => void; onMood: (m: DuckMood) => void; onNext: () => void }) {
  const [done, setDone] = useState<Ask[]>([]);
  const [working, setWorking] = useState<Ask | null>(null);
  const [time, setTime] = useState(0);
  const video = useRef<HTMLVideoElement>(null);
  const closeUp = useRef<HTMLVideoElement>(null);
  const isCut = done.includes('cut');
  const onCloseUp = done.includes('broll') && time >= BROLL[0] && time < BROLL[1];
  const line = done.includes('captions') ? CAPTIONS.find(([from, to]) => time >= from && time < to) : undefined;
  const current = line ? Math.floor(((time - line[0]) / (line[1] - line[0])) * line[2].length) : -1;

  useEffect(() => {
    if (!working) return;
    const id = setTimeout(() => {
      setDone((d) => [...d, working]);
      setWorking(null);
    }, WORKING_MS);
    return () => clearTimeout(id);
  }, [working]);

  // Sam says what he did, and is pleased once everything is done.
  useEffect(() => {
    if (!done.length) return;
    // Start where the change can be seen, not somewhere in the long pour.
    if (video.current) video.current.currentTime = done[done.length - 1] === 'broll' ? BROLL[0] - 0.8 : 0;
    onTalking(true);
    if (done.length === ASKS.length) onMood('happy');
    const id = setTimeout(() => onTalking(false), 900);
    return () => clearTimeout(id);
  }, [done, onTalking, onMood]);

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    if (!prefersLessMotion()) el.play()?.catch(() => undefined);
    let frame = requestAnimationFrame(function tick() {
      setTime(el.currentTime);
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [isCut]);

  useEffect(() => {
    const el = closeUp.current;
    if (!el) return;
    if (!onCloseUp) return el.pause();
    el.currentTime = 0.4;
    el.play()?.catch(() => undefined);
  }, [onCloseUp]);

  return (
    <>
      <section className="sam-hello-text">
        <h1>Tell me the edit.</h1>
        <div className="sam-hello-rise">
          <p>Pick one and watch the clip. It’s only for practice.</p>
          <ul className="sam-hello-asks">
            {ASKS.map(({ id, say, done: reply }) => {
              const state = done.includes(id) ? 'done' : working === id ? 'working' : 'open';
              return (
                <li key={id}>
                  <button type="button" data-state={state} aria-disabled={state !== 'open' || working != null} onClick={() => state === 'open' && !working && setWorking(id)}>
                    “{say}”
                  </button>
                  <small role="status">{state === 'done' ? `✓ ${reply}` : state === 'working' ? 'On it…' : ''}</small>
                </li>
              );
            })}
          </ul>
          <Next onClick={onNext}>Next</Next>
        </div>
      </section>
      <section className="sam-hello-film" aria-label="Practice clip">
        <div className="sam-hello-reel" data-working={working ?? undefined}>
          <video key={isCut ? 'trim' : 'take'} ref={video} src={isCut ? trim : take} poster={poster} muted loop playsInline aria-label="A barista pouring coffee" />
          <video ref={closeUp} className="sam-hello-drip" data-on={onCloseUp || undefined} src={drip} muted loop playsInline aria-hidden="true" />
          {line && (
            <p aria-hidden="true">
              {line[2].map((word, i) => (
                <span key={word} data-now={i === current || undefined}>
                  {word}
                </span>
              ))}
            </p>
          )}
          <time>0:{isCut ? '08' : '16'}</time>
        </div>
        <div className="sam-hello-timeline" aria-hidden="true">
          <div>
            {done.includes('captions') &&
              CAPTIONS.map(([from, to, words]) => (
                <i key={from} className="is-caption" style={{ left: percent(from), width: percent(to - from) }}>
                  {words.join(' ')}
                </i>
              ))}
          </div>
          <div>{done.includes('broll') && <i className="is-broll" style={{ left: percent(BROLL[0]), width: percent(BROLL[1] - BROLL[0]) }} />}</div>
          <div>
            {CLIPS.map((length, i) => (
              <i key={i} style={{ left: percent(CLIPS.slice(0, i).reduce((a, b) => a + b, 0)), width: percent(length) }} />
            ))}
            <i className="is-dead" data-cut={working === 'cut' ? 'striking' : isCut ? 'gone' : undefined} style={{ left: percent(CUT), width: percent(RAW - CUT) }} />
          </div>
          <b style={{ left: percent(time) }} />
        </div>
      </section>
    </>
  );
}

// ---- The agent ----

function FindAgent({ agents, onMood, onDone }: { agents: ReturnType<typeof useAgentStatuses>; onMood: (m: DuckMood) => void; onDone: () => void }) {
  const { statuses, checking, check } = agents;
  const [settings, setSettings] = useState(readGlobalSettings);
  const wanted = statuses?.find((s) => s.kind === settings.agentProvider);
  // Until the person picks one, the one that already works is the one to use.
  const status = settings.agentChosen || wanted?.state === 'ready' ? wanted : (statuses?.find((s) => s.state === 'ready') ?? wanted);
  const current = status?.kind ?? settings.agentProvider;
  const ready = status?.state === 'ready';
  const name = AGENT_NAMES[current];

  useEffect(() => onMood(ready ? 'happy' : 'sleepy'), [ready, onMood]);

  const choose = useCallback((kind: typeof current) => setSettings(patchGlobalSettings({ agentProvider: kind, agentChosen: true })), []);

  return (
    <section className="sam-hello-text">
      <h1 aria-live="polite">{!statuses ? 'Looking for my brain…' : ready ? 'Found my brain.' : 'I need a brain.'}</h1>
      <div className="sam-hello-rise">
        <p>
          {ready
            ? `I think with ${name}, on the plan you already have. There’s nothing else to sign up for.`
            : `I think with Claude Code or Codex, on your own plan.${statuses ? ' Set one up and I’ll wake up by myself.' : ''}`}
        </p>
        <AgentSetup statuses={statuses} current={current} checking={checking} onChoose={choose} onCheckAgain={() => void check(true)} />
        <p className="sam-hello-note">Transcribing, cutting and rendering all happen on this Mac.</p>
        <Next quiet={!ready} onClick={onDone}>
          {ready ? 'Make something' : 'Do this later'}
        </Next>
      </div>
    </section>
  );
}
