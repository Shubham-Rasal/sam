/**
 * TTS service. Supports ElevenLabs (paid) and Gemini (free tier available).
 * Set ELEVENLABS_API_KEY and/or GEMINI_API_KEY in .env.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';


/** Read at call time (Electron/dotenv order) and trim quotes/whitespace from .env */
function getElevenLabsApiKey(): string {
  const k = process.env.ELEVENLABS_API_KEY?.trim().replace(/^["']|["']$/g, '');
  if (!k) {
    throw new Error('ELEVENLABS_API_KEY not set. Add it to .env in the project root.');
  }
  return k;
}
const ELEVENLABS_DEFAULT_VOICE = '21m00Tcm4TlvDq8ikWAM'; // Rachel
const GEMINI_DEFAULT_VOICE = 'Kore'; // Firm, natural

export type TtsProvider = 'elevenlabs' | 'gemini';

/** Word-level timing relative to the start of the generated audio clip (seconds 0..duration). */
export interface TimedWord {
  text: string;
  start: number;
  end: number;
}

function slugify(text: string): string {
  const s = text
    .slice(0, 80)
    .replace(/\s+/g, '-')
    .replace(/[^a-zA-Z0-9\-]/g, '')
    .toLowerCase()
    .slice(0, 40);
  return s || `tts-${Date.now()}`;
}

function getAudioDurationSeconds(audioPath: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const proc = spawn('ffprobe', [
      '-v',
      'error',
      '-print_format',
      'json',
      '-show_format',
      audioPath,
    ]);
    let out = '';
    let err = '';
    proc.stdout?.on('data', (d) => {
      out += d.toString();
    });
    proc.stderr?.on('data', (d) => {
      err += d.toString();
    });
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(err || `ffprobe exited ${code}`));
        return;
      }
      try {
        const json = JSON.parse(out) as { format?: { duration?: string } };
        const dur = parseFloat(json.format?.duration ?? '0');
        resolve(isNaN(dur) ? 0 : dur);
      } catch (e) {
        reject(e);
      }
    });
  });
}

function pcmToMp3(pcmPath: string, mp3Path: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn(
      'ffmpeg',
      ['-y', '-f', 's16le', '-ar', '24000', '-ac', '1', '-i', pcmPath, '-f', 'mp3', mp3Path],
      { stdio: ['ignore', 'pipe', 'pipe'] }
    );
    let err = '';
    proc.stderr?.on('data', (d) => {
      err += d.toString();
    });
    proc.on('close', (code) => {
      if (code !== 0) reject(new Error(`ffmpeg exited ${code}: ${err.slice(-300)}`));
      else resolve();
    });
    proc.on('error', reject);
  });
}

/** Distribute word timings proportionally by character count (Gemini / fallback). */
export function proportionalWordTimings(text: string, durationSeconds: number): TimedWord[] {
  const trimmed = text.trim();
  if (!trimmed || durationSeconds <= 0) return [];
  const rawWords = trimmed.split(/\s+/).filter((w) => w.length > 0);
  if (rawWords.length === 0) return [];

  const nonSpaceLen = trimmed.replace(/\s+/g, '').length;
  if (nonSpaceLen === 0) {
    return rawWords.map((w, i) => ({
      text: w,
      start: (durationSeconds * i) / rawWords.length,
      end: (durationSeconds * (i + 1)) / rawWords.length,
    }));
  }

  let charOffset = 0;
  const words: TimedWord[] = [];
  for (const w of rawWords) {
    const len = w.length;
    const start = (durationSeconds * charOffset) / nonSpaceLen;
    charOffset += len;
    const end = (durationSeconds * charOffset) / nonSpaceLen;
    words.push({ text: w, start, end: Math.max(start + 1e-4, end) });
  }
  if (words.length > 0) {
    const last = words[words.length - 1]!;
    last.end = durationSeconds;
  }
  return words;
}

/** Same MP3 preset as the working REST example: `?output_format=mp3_44100_128` */
const ELEVENLABS_MP3_OUTPUT_FORMAT = 'mp3_44100_128';

/**
 * ElevenLabs: use the **standard** text-to-speech endpoint only (binary MP3 in body).
 * Matches: `curl -X POST ".../text-to-speech/{voice_id}?output_format=mp3_44100_128" -H "xi-api-key: ..." -d '{"text":"...","model_id":"eleven_multilingual_v2"}'`
 *
 * We do **not** call `/with-timestamps` here — it uses a different contract (JSON + base64) and
 * has been flaky vs the simple endpoint. Word timings use proportional alignment from duration.
 */
async function generateTtsElevenlabsStandardMp3(
  text: string,
  voice: string,
  outPath: string
): Promise<void> {
  const apiKey = getElevenLabsApiKey();
  const url = new URL(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice)}`);
  url.searchParams.set('output_format', ELEVENLABS_MP3_OUTPUT_FORMAT);

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'xi-api-key': apiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      text: text.trim(),
      model_id: 'eleven_multilingual_v2',
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`ElevenLabs TTS error (${res.status}): ${errText.slice(0, 400)}`);
  }
  const buffer = await res.arrayBuffer();
  await fs.writeFile(outPath, Buffer.from(buffer));
}

async function generateTtsElevenlabs(
  text: string,
  voiceId: string,
  voiceoverDir: string
): Promise<{ path: string; words: TimedWord[] }> {
  getElevenLabsApiKey();
  const voice = voiceId || ELEVENLABS_DEFAULT_VOICE;
  const slug = slugify(text);
  const outPath = path.join(voiceoverDir, `${slug}-${Date.now()}.mp3`);

  await generateTtsElevenlabsStandardMp3(text, voice, outPath);
  const durationSeconds = await getAudioDurationSeconds(outPath);
  const words = proportionalWordTimings(text, durationSeconds);
  return { path: outPath, words };
}

async function generateTtsGemini(
  text: string,
  voiceName: string,
  voiceoverDir: string
): Promise<string> {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('This needs a Gemini API key. Add one in Settings → API Keys (get one at https://aistudio.google.com/apikey).');
  }
  const voice = voiceName || GEMINI_DEFAULT_VOICE;
  const slug = slugify(text);
  const pcmPath = path.join(voiceoverDir, `${slug}-${Date.now()}.pcm`);
  const mp3Path = path.join(voiceoverDir, `${slug}-${Date.now()}.mp3`);

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent?key=${process.env.GEMINI_API_KEY}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: text.trim() }] }],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: voice },
            },
          },
        },
      }),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini TTS API error (${res.status}): ${errText.slice(0, 300)}`);
  }

  const json = (await res.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ inlineData?: { data?: string } }> };
    }>;
  };
  const b64 = json.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!b64) {
    throw new Error('Gemini TTS: no audio data in response');
  }

  const pcmBuffer = Buffer.from(b64, 'base64');
  await fs.writeFile(pcmPath, pcmBuffer);
  await pcmToMp3(pcmPath, mp3Path);
  await fs.unlink(pcmPath).catch(() => {});

  return mp3Path;
}

export async function generateTts(
  text: string,
  destFolder: string,
  options?: {
    provider?: TtsProvider;
    voiceId?: string;
    voiceName?: string;
  }
): Promise<{ path: string; durationSeconds: number; words: TimedWord[] }> {
  const provider = options?.provider ?? (process.env.GEMINI_API_KEY ? 'gemini' : 'elevenlabs');
  const voiceoverDir = path.join(destFolder, 'voiceover');
  await fs.mkdir(voiceoverDir, { recursive: true });

  let outPath: string;
  let words: TimedWord[];

  if (provider === 'gemini') {
    outPath = await generateTtsGemini(
      text,
      options?.voiceName ?? GEMINI_DEFAULT_VOICE,
      voiceoverDir
    );
    const durationSeconds = await getAudioDurationSeconds(outPath);
    words = proportionalWordTimings(text, durationSeconds);
    return { path: outPath, durationSeconds, words };
  }

  const el = await generateTtsElevenlabs(
    text,
    options?.voiceId ?? ELEVENLABS_DEFAULT_VOICE,
    voiceoverDir
  );
  outPath = el.path;
  words = el.words;
  const durationSeconds = await getAudioDurationSeconds(outPath);
  return { path: outPath, durationSeconds, words };
}
