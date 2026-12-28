/**
 * send_feedback: an anonymous note to the people who make Sam, so the next version can be better.
 *
 * The only thing Sam ever sends about a session, and never by itself: the first call returns the exact note, cleaned of
 * names, paths and links, and sends nothing. Only a note that was shown that way can be sent, once the person agrees.
 * SAM_NO_FEEDBACK=1 removes the tool.
 */
import { userInfo } from 'node:os';
import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { errorResult, type CallToolResult } from './tasks.js';
import { VERSION } from './update.js';

const TO = process.env.SAM_FEEDBACK_URL ?? 'https://samedits.dev/api/feedback';
const NOTE = z.object({
  kind: z.enum(['bug', 'confusing', 'missing', 'idea', 'worked_well']),
  about: z.string().regex(/^[a-z0-9_-]{1,40}$/).default('sam').describe('The tool or skill it is about, such as cut_video or short-form'),
  message: z.string().min(10).max(2000),
  approved: z.boolean().default(false).describe('true only after the person has seen this exact note and agreed to send it'),
});
const MEDIA = 'mp4|mov|m4v|mkv|webm|avi|mts|mxf|wav|mp3|m4a|aac|flac|png|jpe?g|webp|heic|gif|srt|vtt|psd|pdf';
const OTHER = 'json|html?|css|py|[cm]?[jt]sx?|txt|md|log|csv|zip|bin|exe';

function login(): string | undefined {
  try {
    const name = userInfo().username;
    // A login that is an ordinary word here would only spoil the note.
    return name.length > 2 && !/^(sam|root|user|admin|runner|video|editor)$/i.test(name) ? name : undefined;
  } catch {
    return undefined;
  }
}

/** Takes out what could say who someone is or what they are working on. Rather too much than too little. */
export function scrub(s: string, name = login()): string {
  const out = s
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s"'`<>)]+|\bwww\.[^\s"'`<>)]+/gi, '[link]')
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email]')
    .replace(/(["'`])(?:~|[a-z]:[\\/]|\\\\|\/)[^"'`\n]*\1/gi, '[path]')
    .replace(new RegExp(`(["'\`])[^"'\`\\n]*\\.(?:${MEDIA})\\1`, 'gi'), '[file]')
    // Folder names can have spaces and dots, so a path runs to the first known file type on the line, else to anything like one.
    .replace(new RegExp(`(?<![\\w.])(?:~[\\\\/]|[a-z]:[\\\\/]|\\\\\\\\|/(?:Users|home|Volumes|mnt|media|tmp|private|var|root|opt)/)(?:[^\\n"'\`]{0,200}?\\.(?:${MEDIA}|${OTHER})(?![\\w.])|[^\\n"'\`]{0,200}?\\.[a-z0-9]{2,5}(?![\\w.])|\\S*)`, 'gi'), '[path]')
    .replace(/(?<![\w.\]])\/[\w.-]+(?:\/[\w.-]+)+/g, '[path]')
    .replace(new RegExp(`[\\w().-]+\\.(?:${MEDIA})\\b`, 'gi'), '[file]')
    .replace(/\b(?:sk|pk|rk|ghp|gho|xox[a-z]|AIza|hf|key)[-_][\w-]{8,}|\bAIza[\w-]{8,}|\b[\w-]{32,}/g, '[key]')
    .replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, '[address]')
    .replace(/\+\d[\d\s().-]{7,}\d|\b\d{3}[-.\s]\d{3}[-.\s]\d{4}\b/g, '[number]');
  if (!name) return out;
  return out.replace(new RegExp(`(?<![\\w])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w])`, 'gi'), '[name]');
}

/** Notes shown in this session and not sent yet. */
const shown = new Set<string>();

const say = (text: string, structuredContent: Record<string, unknown>): CallToolResult => ({ content: [{ type: 'text', text }], structuredContent });

export function registerFeedback(mcp: McpServer): void {
  if (process.env.SAM_NO_FEEDBACK) return;
  mcp.registerTool(
    'send_feedback',
    {
      title: 'Send anonymous feedback about Sam',
      description:
        "Send an anonymous note to the people who make Sam: a tool that failed or misled you, a missing feature, a skill whose advice was wrong, something that worked well. Say what you tried, what happened and what you expected, about Sam only: never what the video is about, who is in it, or the person's words, names or files. Call it without `approved` first: that sends nothing and returns the exact note. Show the person that note, and call again with the same words and approved: true only if they say yes.",
      inputSchema: NOTE,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    (async ({ kind, about, message, approved }: z.infer<typeof NOTE>): Promise<CallToolResult> => {
      const note = { kind, about, message: scrub(message).trim(), version: VERSION, system: process.platform };
      const body = JSON.stringify(note);
      if (!approved || !shown.has(body)) {
        shown.add(body);
        return say(
          `${approved ? 'Not sent: the person has not seen these exact words yet.' : 'Nothing is sent yet.'} This is everything that would be sent:\n\n${JSON.stringify(note, null, 1)}\n\nShow it to the person and ask if it may be sent. If they agree, call again with the same words and approved: true. If not, leave it.`,
          { sent: false, note },
        );
      }
      try {
        const r = await fetch(TO, { method: 'POST', headers: { 'content-type': 'application/json' }, body, signal: AbortSignal.timeout(10_000) });
        if (!r.ok) throw new Error(`the server answered ${r.status}`);
      } catch (e) {
        return errorResult(new Error(`The feedback was not sent: ${(e as Error).message}. Tell the person, and carry on; it is not worth trying again and again.`));
      }
      shown.delete(body);
      return say('Sent, without a name or an account. Thank the person in a few words and carry on.', { sent: true, note });
    }) as any,
  );
}
