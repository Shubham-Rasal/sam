/**
 * TTS tool for the SAM video editor. Generates voiceover via ElevenLabs or Gemini.
 * Use provider="gemini" for free TTS (requires GEMINI_API_KEY). Use "elevenlabs" for paid (requires ELEVENLABS_API_KEY).
 * ALWAYS get user permission first — ElevenLabs costs money. Show the exact text before calling.
 */
import { tool } from '@opencode-ai/plugin';

const BRIDGE = process.env.SAM_BRIDGE_URL ?? 'http://127.0.0.1:7824';

async function bridgeFetch(path: string, init?: RequestInit): Promise<string> {
  const res = await fetch(`${BRIDGE}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Bridge ${res.status}: ${text}`);
  return text;
}

export const generate_tts = tool({
  description:
    'Generate voiceover audio. Use provider="gemini" (free, needs GEMINI_API_KEY) or "elevenlabs" (paid). ALWAYS get user permission first for ElevenLabs — it costs money. Show the exact text before calling.',
  args: {
    text: tool.schema
      .string()
      .describe('Exact text to convert to speech — shown to user for approval'),
    provider: tool.schema
      .enum(['elevenlabs', 'gemini'])
      .optional()
      .describe('TTS provider: gemini (free) or elevenlabs (paid). Default: gemini if GEMINI_API_KEY set, else elevenlabs'),
    voiceId: tool.schema
      .string()
      .optional()
      .describe('For ElevenLabs: voice ID (default: Rachel). Ignored when provider=gemini'),
    voiceName: tool.schema
      .string()
      .optional()
      .describe('For Gemini: voice name (Kore, Puck, Zephyr, Fenrir, etc.). See https://ai.google.dev/gemini-api/docs/speech-generation'),
  },
  async execute(args) {
    return bridgeFetch('/api/generate-tts', {
      method: 'POST',
      body: JSON.stringify(args),
    });
  },
});

export const generate_voiceover = tool({
  description:
    'Generate voiceover audio and place it on the timeline with word-synced captions in one step. Uses ElevenLabs (paid, high-quality word timings) or Gemini (free, proportional word timings). Prefer this over generate_tts + separate caption/audio placement for sync. ALWAYS get user permission first for ElevenLabs.',
  args: {
    text: tool.schema
      .string()
      .describe('Exact script line to speak — shown to user for approval'),
    timelineStart: tool.schema
      .number()
      .optional()
      .describe('Timeline time in seconds where this line begins (default: current playhead from bridge)'),
    provider: tool.schema
      .enum(['elevenlabs', 'gemini'])
      .optional()
      .describe('TTS provider: gemini (free) or elevenlabs (paid)'),
    voiceId: tool.schema
      .string()
      .optional()
      .describe('ElevenLabs voice ID (default: Rachel). Ignored when provider=gemini'),
    voiceName: tool.schema
      .string()
      .optional()
      .describe('Gemini voice name (Kore, Puck, etc.). Ignored when provider=elevenlabs'),
    captionTrackId: tool.schema
      .string()
      .optional()
      .describe('Text track id for captions (default: Captions track track_captions_0)'),
    trackId: tool.schema
      .string()
      .optional()
      .describe('Audio track id (default: first audio track)'),
  },
  async execute(args) {
    return bridgeFetch('/api/generate-voiceover', {
      method: 'POST',
      body: JSON.stringify(args),
    });
  },
});
