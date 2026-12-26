/**
 * Comments pinned to a moment or a stretch of the video.
 *
 * They travel inside the message itself, as plain lines, so every agent understands them and a chat
 * opened again later still shows them, whichever agent kept it.
 */
export interface TimedComment {
  id: string;
  /** Seconds on the timeline. */
  start: number;
  /** Set when the comment is about a stretch instead of one moment. */
  end?: number;
  text: string;
}

export type SentComment = Omit<TimedComment, 'id'>;

const HEADING = 'Comments on the video:';
const LINE = /^- (?:At ([\d:.]+)|From ([\d:.]+) to ([\d:.]+)): (.+)$/;

/** 72.4 → "1:12.40". `decimals` is 0 to 2. */
export function formatClock(seconds: number, decimals = 2): string {
  const unit = 10 ** decimals;
  const total = Math.round(Math.max(0, seconds) * unit);
  const s = total / unit;
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const rest = (s % 60).toFixed(decimals).padStart(decimals ? 3 + decimals : 2, '0');
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}

function parseClock(text: string): number {
  return text.split(':').reduce((total, part) => total * 60 + Number(part), 0);
}

/** "0:12.4", or "0:12.4 – 0:15" for a stretch. */
export function describeWhen({ start, end }: Pick<TimedComment, 'start' | 'end'>): string {
  const short = (t: number) => formatClock(t, 1).replace(/\.0$/, '');
  return end == null ? short(start) : `${short(start)} – ${short(end)}`;
}

/** The message the agent gets: what was typed, then one line for each comment, in time order. */
export function writeMessage(text: string, comments: SentComment[]): string {
  const said = text.trim();
  const lines = [...comments]
    .sort((a, b) => a.start - b.start)
    .map((c) => {
      const when = c.end == null ? `At ${formatClock(c.start)}` : `From ${formatClock(c.start)} to ${formatClock(c.end)}`;
      return `- ${when}: ${c.text.replace(/\s+/g, ' ').trim()}`;
    });
  if (!lines.length) return said;
  return [said, [HEADING, ...lines].join('\n')].filter(Boolean).join('\n\n');
}

/** The reverse of {@link writeMessage}. Anything that does not look exactly like it stays plain text. */
export function readMessage(message: string): { text: string; comments: SentComment[] } {
  const plain = { text: message, comments: [] as SentComment[] };
  const at = message.startsWith(`${HEADING}\n`) ? 0 : message.lastIndexOf(`\n\n${HEADING}\n`);
  if (at < 0) return plain;
  const [, ...lines] = message.slice(at).trim().split('\n');
  const comments: SentComment[] = [];
  for (const line of lines) {
    const m = LINE.exec(line);
    if (!m) return plain;
    comments.push(
      m[1] ? { start: parseClock(m[1]), text: m[4]! } : { start: parseClock(m[2]!), end: parseClock(m[3]!), text: m[4]! }
    );
  }
  return comments.length ? { text: message.slice(0, at).trim(), comments } : plain;
}

/** One line that names a chat, taken from its first message. */
export function messageTitle(message: string): string {
  const { text, comments } = readMessage(message);
  return (text || comments[0]?.text || '').replace(/\s+/g, ' ').trim().slice(0, 80);
}
