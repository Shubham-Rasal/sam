/**
 * Gemini API service for parsing natural language prompts into structured JSON,
 * and for video understanding (File API upload + segment analysis).
 * Set GEMINI_API_KEY in .env (see .env.example). Override with env var for production.
 */

import fs from 'node:fs';
import path from 'node:path';

const GEMINI_API_KEY =
  process.env.GEMINI_API_KEY;

/** Nano Banana / Nano Banana 2 — see https://ai.google.dev/gemini-api/docs/image-generation */
const STUDIO_IMAGE_MODEL =
  process.env.GEMINI_STUDIO_IMAGE_MODEL?.trim() || 'gemini-2.5-flash-image';

const BASE_URL = 'https://generativelanguage.googleapis.com';

export interface ParsedPrompt {
  searchQuery: string;
  action: 'add_clip' | 'search_only' | 'remove_clip';
  /** Short user-facing summary of how the model interpreted the prompt (UI only). */
  explanation?: string;
}

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    searchQuery: {
      type: 'string',
      description: 'The search terms to find matching video clips (e.g. "cats", "sunset beach")',
    },
    action: {
      type: 'string',
      enum: ['add_clip', 'search_only', 'remove_clip'],
      description: 'add_clip = user wants to add a clip to timeline, search_only = just search, remove_clip = remove a clip',
    },
    explanation: {
      type: 'string',
      description:
        'One or two clear sentences for the UI explaining how you interpreted the user request (visible to the user).',
    },
  },
  required: ['searchQuery', 'action'],
};

export async function parsePromptToJson(prompt: string): Promise<ParsedPrompt> {
  if (!GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY not set. Add it to .env (see .env.example)');
  }
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${GEMINI_API_KEY}`;

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            {
              text: `You are a video editor assistant. Parse the user's natural language prompt into structured JSON.

User prompt: "${prompt}"

Extract the search query (keywords to find video clips) and the action. If the user says "add", "insert", "put" a clip, use action "add_clip". Otherwise use "search_only".
Also set "explanation" to a brief human-readable summary of your interpretation (always include it).
Return valid JSON only.`,
            },
          ],
        },
      ],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: RESPONSE_SCHEMA,
        temperature: 0.1,
      },
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Gemini API error ${response.status}: ${errText}`);
  }

  interface GeminiResponse {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  }
  const data = (await response.json()) as GeminiResponse;

  const text =
    data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
  if (!text) {
    throw new Error('No response from Gemini');
  }

  const parsed = JSON.parse(text) as ParsedPrompt;
  if (!parsed.searchQuery || typeof parsed.searchQuery !== 'string') {
    parsed.searchQuery = prompt;
  }
  if (!parsed.action) {
    parsed.action = 'add_clip';
  }
  if (typeof parsed.explanation !== 'string' || !parsed.explanation.trim()) {
    parsed.explanation = `Search: "${parsed.searchQuery}". Action: ${parsed.action}.`;
  }
  return parsed;
}

// --- Video Understanding ---

const VIDEO_MIME_TYPES: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.avi': 'video/x-msvideo',
  '.mkv': 'video/x-matroska',
  '.mpeg': 'video/mpeg',
  '.mpg': 'video/mpeg',
};

function getMimeTypeForPath(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  return VIDEO_MIME_TYPES[ext] ?? 'video/mp4';
}

/**
 * Upload a video file to the Gemini File API using resumable upload.
 * Returns the file URI for use in generateContent.
 */
export async function uploadFileToGemini(
  filePath: string,
  mimeType?: string
): Promise<{ fileUri: string; mimeType: string; resourceName: string }> {
  if (!GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY not set. Add it to .env (see .env.example)');
  }

  const resolvedMime = mimeType ?? getMimeTypeForPath(filePath);
  const fileBuffer = fs.readFileSync(filePath);
  const numBytes = fileBuffer.length;
  const displayName = path.basename(filePath);

  // Step 1: Start resumable upload
  const startUrl = `${BASE_URL}/upload/v1beta/files?key=${GEMINI_API_KEY}`;
  const startResponse = await fetch(startUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Upload-Protocol': 'resumable',
      'X-Goog-Upload-Command': 'start',
      'X-Goog-Upload-Header-Content-Length': String(numBytes),
      'X-Goog-Upload-Header-Content-Type': resolvedMime,
    },
    body: JSON.stringify({ file: { display_name: displayName } }),
  });

  if (!startResponse.ok) {
    const errText = await startResponse.text();
    throw new Error(`Gemini File API start failed ${startResponse.status}: ${errText}`);
  }

  const uploadUrl = startResponse.headers.get('x-goog-upload-url');
  if (!uploadUrl) {
    throw new Error('Gemini File API: missing x-goog-upload-url in response');
  }

  // Step 2: Upload file bytes
  const uploadResponse = await fetch(uploadUrl, {
    method: 'POST',
    headers: {
      'Content-Length': String(numBytes),
      'X-Goog-Upload-Offset': '0',
      'X-Goog-Upload-Command': 'upload, finalize',
    },
    body: fileBuffer,
  });

  if (!uploadResponse.ok) {
    const errText = await uploadResponse.text();
    throw new Error(`Gemini File API upload failed ${uploadResponse.status}: ${errText}`);
  }

  const fileInfo = (await uploadResponse.json()) as {
    file?: { uri?: string; name?: string; mimeType?: string };
  };
  const file = fileInfo.file;
  if (!file) {
    throw new Error('Gemini File API: no file in upload response');
  }

  const resourceName = file.name ?? '';
  const fileUri = file.uri ?? `https://generativelanguage.googleapis.com/v1beta/${resourceName}`;
  const resultMime = file.mimeType ?? resolvedMime;

  return { fileUri, mimeType: resultMime, resourceName };
}

/**
 * Delete an uploaded file from Gemini File API (free quota / privacy).
 */
export async function deleteGeminiFile(resourceName: string): Promise<void> {
  if (!GEMINI_API_KEY || !resourceName) return;
  const name = resourceName.startsWith('files/') ? resourceName : resourceName.replace(/^.*\/v1beta\//, '');
  if (!name) return;
  const url = `${BASE_URL}/v1beta/${name}?key=${GEMINI_API_KEY}`;
  const res = await fetch(url, { method: 'DELETE' });
  if (!res.ok && res.status !== 404) {
    const t = await res.text();
    console.warn('[Gemini] File delete failed:', res.status, t);
  }
}

/**
 * Poll until an uploaded file is in ACTIVE state. Gemini processes files asynchronously;
 * using a file before it's ACTIVE causes FAILED_PRECONDITION.
 */
export async function waitForFileActive(
  fileUri: string,
  options?: { maxWaitMs?: number; pollIntervalMs?: number }
): Promise<void> {
  const maxWaitMs = options?.maxWaitMs ?? 5 * 60 * 1000; // 5 min default
  const pollIntervalMs = options?.pollIntervalMs ?? 3000; // 3 s default

  const name = fileUri.replace(/.*\/v1beta\//, '');
  if (!name) {
    throw new Error('Invalid file URI for polling');
  }

  const getUrl = `${BASE_URL}/v1beta/${name}?key=${GEMINI_API_KEY}`;
  const start = Date.now();

  while (Date.now() - start < maxWaitMs) {
    const res = await fetch(getUrl);
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Gemini File API get failed ${res.status}: ${errText}`);
    }

    const data = (await res.json()) as { state?: string; file?: { state?: string } };
    const state = data.state ?? data.file?.state;

    if (state === 'ACTIVE') return;
    if (state === 'FAILED') {
      throw new Error('Gemini file processing failed');
    }

    await new Promise((r) => setTimeout(r, pollIntervalMs));
  }

  throw new Error('Gemini file did not become ACTIVE within timeout');
}

/** Controlled vocabulary fields for search (stored as JSON on segments). */
export interface VideoSegmentStructuredMetadata {
  shot_type?: 'close_up' | 'medium' | 'wide' | 'aerial' | 'pov' | 'other';
  setting?: 'indoor' | 'outdoor' | 'studio' | 'mixed';
  mood?: 'energetic' | 'calm' | 'tense' | 'emotional' | 'neutral';
  lighting?: 'natural' | 'artificial' | 'golden_hour' | 'low_light' | 'mixed';
  subject?: string[];
  action?: string[];
}

export interface VideoSegmentAnalysis {
  description: string;
  tags: string[];
  key_moments: Array<{ offset: number; description: string }>;
  structured?: VideoSegmentStructuredMetadata;
}

const VIDEO_ANALYSIS_SCHEMA = {
  type: 'object',
  properties: {
    description: {
      type: 'string',
      description: '2-3 sentence description of what happens in this video segment',
    },
    tags: {
      type: 'array',
      items: { type: 'string' },
      description: '5-15 keyword tags: objects, actions, scenes, mood, etc.',
    },
    key_moments: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          offset: { type: 'number', description: 'Seconds from segment start' },
          description: { type: 'string' },
        },
        required: ['offset', 'description'],
      },
      description: 'Notable sub-segment moments with timestamps',
    },
    structured: {
      type: 'object',
      properties: {
        shot_type: {
          type: 'string',
          enum: ['close_up', 'medium', 'wide', 'aerial', 'pov', 'other'],
        },
        setting: { type: 'string', enum: ['indoor', 'outdoor', 'studio', 'mixed'] },
        mood: {
          type: 'string',
          enum: ['energetic', 'calm', 'tense', 'emotional', 'neutral'],
        },
        lighting: {
          type: 'string',
          enum: ['natural', 'artificial', 'golden_hour', 'low_light', 'mixed'],
        },
        subject: { type: 'array', items: { type: 'string' } },
        action: { type: 'array', items: { type: 'string' } },
      },
    },
  },
  required: ['description', 'tags', 'key_moments'],
};

function isFileNotActiveError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('not in an ACTIVE state') ||
    msg.includes('FAILED_PRECONDITION') ||
    msg.includes('usage is not allowed')
  );
}

/**
 * Analyze a video segment using Gemini. Expects an already-uploaded file URI.
 * Retries when file is not yet ACTIVE (with backoff).
 */
export async function analyzeVideoSegment(
  fileUri: string,
  mimeType: string,
  startTimeSeconds: number,
  contextPrompt?: string
): Promise<VideoSegmentAnalysis> {
  if (!GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY not set. Add it to .env (see .env.example)');
  }

  const url = `${BASE_URL}/v1beta/models/gemini-2.0-flash:generateContent?key=${GEMINI_API_KEY}`;

  const contextText = contextPrompt
    ? `\n\nContext about this workspace: ${contextPrompt}`
    : '';

  const prompt = `You are a video editor assistant. Analyze this video segment (which starts at ${startTimeSeconds}s in the source video).

Describe what happens in this segment in 2-3 sentences. Include: visual content, actions, people/objects, setting, mood, and any notable audio or dialogue.

Return JSON with:
- description: 2-3 sentence summary
- tags: 5-15 keyword tags (objects, actions, scenes, mood, etc.) for search
- key_moments: array of {offset, description} for notable sub-segment moments (offset in seconds from segment start)
- structured: always set shot_type, setting, mood, lighting, subject (string array), and action (string array) using only the allowed enum values from the schema (no synonyms).
${contextText}

Return valid JSON only.`;

  const doRequest = async (): Promise<Response> => {
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                file_data: {
                  file_uri: fileUri,
                  mime_type: mimeType,
                },
              },
              { text: prompt },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: VIDEO_ANALYSIS_SCHEMA,
          temperature: 0.2,
        },
      }),
    });
  };

  const delays = [2000, 5000, 10000]; // 2s, 5s, 10s
  let response: Response;

  for (let attempt = 0; attempt <= delays.length; attempt++) {
    response = await doRequest();

    if (response.ok) break;

    const errText = await response.text();
    const err = new Error(`Gemini API error ${response.status}: ${errText}`);

    if (attempt < delays.length && isFileNotActiveError(err)) {
      await new Promise((r) => setTimeout(r, delays[attempt]));
      continue;
    }

    throw err;
  }

  interface GeminiResponse {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  }
  const data = (await response.json()) as GeminiResponse;
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
  if (!text) {
    throw new Error('No response from Gemini');
  }

  const parsed = JSON.parse(text) as VideoSegmentAnalysis;
  if (!parsed.description || typeof parsed.description !== 'string') {
    parsed.description = 'Video segment';
  }
  if (!Array.isArray(parsed.tags)) {
    parsed.tags = [];
  }
  if (!Array.isArray(parsed.key_moments)) {
    parsed.key_moments = [];
  }
  if (!parsed.structured || typeof parsed.structured !== 'object') {
    delete parsed.structured;
  }
  return parsed;
}

const TRANSCRIBE_SCHEMA = {
  type: 'object',
  properties: {
    transcript: {
      type: 'string',
      description: 'Verbatim transcription of all spoken words; empty if no speech',
    },
  },
  required: ['transcript'],
};

/**
 * Transcribe speech in an audio file (WAV/MP3) using Gemini — real STT, not vision paraphrase.
 */
export async function transcribeAudioFileWithGemini(audioFilePath: string): Promise<string> {
  if (!GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY not set. Add it to .env (see .env.example)');
  }
  if (!fs.existsSync(audioFilePath)) {
    throw new Error(`Audio file not found: ${audioFilePath}`);
  }
  const lower = audioFilePath.toLowerCase();
  const mime = lower.endsWith('.wav')
    ? 'audio/wav'
    : lower.endsWith('.mp3')
      ? 'audio/mpeg'
      : lower.endsWith('.m4a') || lower.endsWith('.m4b')
        ? 'audio/mp4'
        : lower.endsWith('.aac')
          ? 'audio/aac'
          : lower.endsWith('.flac')
            ? 'audio/flac'
            : lower.endsWith('.ogg') || lower.endsWith('.opus')
              ? 'audio/ogg'
              : 'audio/wav';
  const { fileUri, mimeType: resolvedMime, resourceName } = await uploadFileToGemini(audioFilePath, mime);
  try {
    await waitForFileActive(fileUri);
    const url = `${BASE_URL}/v1beta/models/gemini-2.0-flash:generateContent?key=${GEMINI_API_KEY}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { file_data: { file_uri: fileUri, mime_type: resolvedMime } },
              {
                text: `Transcribe all spoken words in this audio verbatim. Use the same language as the speech. If there is no speech, return an empty transcript. Return JSON only.`,
              },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: TRANSCRIBE_SCHEMA,
          temperature: 0.1,
        },
      }),
    });
    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`Gemini transcribe error ${response.status}: ${errText}`);
    }
    interface GeminiResponse {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    }
    const data = (await response.json()) as GeminiResponse;
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!text) return '';
    const parsed = JSON.parse(text) as { transcript?: string };
    return typeof parsed.transcript === 'string' ? parsed.transcript.trim() : '';
  } finally {
    await deleteGeminiFile(resourceName);
  }
}

// --- On-demand asset analysis (OpenCode analyse_asset tool) ---

const IMAGE_MIME_TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
};

const TEXT_EXTENSIONS = new Set([
  '.txt',
  '.md',
  '.srt',
  '.vtt',
  '.json',
  '.csv',
]);

const INLINE_IMAGE_MAX_BYTES = 4 * 1024 * 1024;

export interface AssetAnalysis {
  assetType: 'video' | 'image' | 'text';
  description: string;
  tags: string[];
  key_moments: Array<{ offset: number; description: string }>;
  /** Speech/dialogue from video; on-screen text summary for images; omit for plain text files */
  transcript: string | null;
  /** Full text for text-based files (truncated if very long) */
  raw?: string;
}

const ASSET_ANALYSIS_SCHEMA = {
  type: 'object',
  properties: {
    description: {
      type: 'string',
      description: '2-4 sentence summary of the asset',
    },
    tags: {
      type: 'array',
      items: { type: 'string' },
      description: '5-15 keyword tags for search and editing',
    },
    key_moments: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          offset: { type: 'number', description: 'Seconds from start (0 for images/text)' },
          description: { type: 'string' },
        },
        required: ['offset', 'description'],
      },
      description: 'Notable moments; use offset 0 for non-video',
    },
    transcript: {
      type: 'string',
      description:
        'For video: spoken dialogue and notable speech, one block of text. For image: visible text if any. For text files: empty string.',
    },
  },
  required: ['description', 'tags', 'key_moments', 'transcript'],
};

function getImageMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  return IMAGE_MIME_TYPES[ext] ?? 'image/jpeg';
}

function classifyAssetPath(filePath: string): 'video' | 'image' | 'text' {
  const ext = path.extname(filePath).toLowerCase();
  if (TEXT_EXTENSIONS.has(ext)) return 'text';
  if (IMAGE_MIME_TYPES[ext]) return 'image';
  if (VIDEO_MIME_TYPES[ext]) return 'video';
  return 'text';
}

function parseAssetAnalysisJson(text: string): Omit<AssetAnalysis, 'assetType' | 'raw'> {
  const parsed = JSON.parse(text) as {
    description?: string;
    tags?: unknown;
    key_moments?: unknown;
    transcript?: string;
  };
  const description =
    typeof parsed.description === 'string' && parsed.description.trim()
      ? parsed.description.trim()
      : 'Asset';
  const tags = Array.isArray(parsed.tags)
    ? parsed.tags.filter((t): t is string => typeof t === 'string')
    : [];
  const key_moments = Array.isArray(parsed.key_moments)
    ? parsed.key_moments
        .filter(
          (m): m is { offset: number; description: string } =>
            m &&
            typeof m === 'object' &&
            typeof (m as { offset?: unknown }).offset === 'number' &&
            typeof (m as { description?: unknown }).description === 'string'
        )
        .map((m) => ({ offset: m.offset, description: m.description }))
    : [];
  let transcript: string | null = null;
  if (typeof parsed.transcript === 'string' && parsed.transcript.trim()) {
    transcript = parsed.transcript.trim();
  }
  return { description, tags, key_moments, transcript };
}

async function generateAssetAnalysisFromParts(
  parts: Array<{ text?: string; inline_data?: { mime_type: string; data: string } }>,
  systemPrompt: string
): Promise<Omit<AssetAnalysis, 'assetType' | 'raw'>> {
  if (!GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY not set. Add it to .env (see .env.example)');
  }
  const url = `${BASE_URL}/v1beta/models/gemini-2.0-flash:generateContent?key=${GEMINI_API_KEY}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [...parts, { text: systemPrompt }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: ASSET_ANALYSIS_SCHEMA,
        temperature: 0.2,
      },
    }),
  });
  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Gemini API error ${response.status}: ${errText}`);
  }
  interface GeminiResponse {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  }
  const data = (await response.json()) as GeminiResponse;
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
  if (!text) {
    throw new Error('No response from Gemini');
  }
  return parseAssetAnalysisJson(text);
}

/**
 * One-shot Gemini analysis for a file on disk (no DB writes). Used by OpenCode analyse_asset.
 */
export async function analyseAssetDirect(
  filePath: string,
  contextPrompt?: string
): Promise<AssetAnalysis> {
  if (!fs.existsSync(filePath)) {
    throw new Error(`File not found: ${filePath}`);
  }

  const kind = classifyAssetPath(filePath);
  const contextText = contextPrompt?.trim()
    ? `\n\nAdditional instructions from the user: ${contextPrompt.trim()}`
    : '';

  if (kind === 'text') {
    let raw = fs.readFileSync(filePath, 'utf-8');
    if (raw.length > 15000) {
      raw = raw.slice(0, 15000) + '\n…[truncated]';
    }
    const instruction =
      `You are a video editor assistant. Summarize this text file for editing decisions. ` +
      `Return JSON per schema. Set the transcript field to an empty string.` + contextText;
    const partial = await generateAssetAnalysisFromParts([{ text: `---\n${raw}\n---` }], instruction);
    return {
      assetType: 'text',
      description: partial.description,
      tags: partial.tags,
      key_moments: partial.key_moments.length ? partial.key_moments : [{ offset: 0, description: partial.description }],
      transcript: null,
      raw,
    };
  }

  if (kind === 'image') {
    const buf = fs.readFileSync(filePath);
    if (buf.length > INLINE_IMAGE_MAX_BYTES) {
      throw new Error(`Image exceeds ${INLINE_IMAGE_MAX_BYTES} bytes; use a smaller file or convert`);
    }
    const mime = getImageMimeType(filePath);
    const b64 = buf.toString('base64');
    const instruction =
      `Analyze this image for video editing: describe visuals, mood, subjects, composition, and any readable text. ` +
      `Return JSON per schema. For transcript, put visible/on-image text if any, else an empty string.` + contextText;
    const partial = await generateAssetAnalysisFromParts(
      [{ inline_data: { mime_type: mime, data: b64 } }],
      instruction
    );
    return {
      assetType: 'image',
      description: partial.description,
      tags: partial.tags,
      key_moments: partial.key_moments.length ? partial.key_moments : [{ offset: 0, description: partial.description }],
      transcript: partial.transcript,
    };
  }

  // video
  const mimeType = getMimeTypeForPath(filePath);
  const { fileUri, mimeType: resolvedMime, resourceName } = await uploadFileToGemini(filePath, mimeType);
  try {
    await waitForFileActive(fileUri);

    const prompt = `You are a video editor assistant. Analyze the entire video (all visible and audible content).
Describe the narrative, setting, actions, and mood. List searchable tags and key moments with timestamps in seconds from the start of the file.
In transcript, include spoken dialogue and important non-speech audio cues in plain text.${contextText}

Return valid JSON only per schema.`;

    if (!GEMINI_API_KEY) {
      throw new Error('GEMINI_API_KEY not set. Add it to .env (see .env.example)');
    }
    const url = `${BASE_URL}/v1beta/models/gemini-2.0-flash:generateContent?key=${GEMINI_API_KEY}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { file_data: { file_uri: fileUri, mime_type: resolvedMime } },
              { text: prompt },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: ASSET_ANALYSIS_SCHEMA,
          temperature: 0.2,
        },
      }),
    });
    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`Gemini API error ${response.status}: ${errText}`);
    }
    interface GeminiResponse {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    }
    const data = (await response.json()) as GeminiResponse;
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!text) {
      throw new Error('No response from Gemini');
    }
    const partial = parseAssetAnalysisJson(text);
    return {
      assetType: 'video',
      description: partial.description,
      tags: partial.tags,
      key_moments: partial.key_moments,
      transcript: partial.transcript,
    };
  } finally {
    await deleteGeminiFile(resourceName);
  }
}

// --- Studio: story decomposition + Nano Banana (Gemini native image) ---

export interface StorySegmentPayload {
  title: string;
  description: string;
  /** Detailed image-generation prompt; should incorporate character consistency. */
  imagePrompt: string;
}

export interface StoryDecompositionResult {
  /** Shared visual / character bible for all scenes (consistency). */
  characterNotes: string;
  /** Up to 8 segments. */
  segments: StorySegmentPayload[];
}

const STORY_SEGMENTS_SCHEMA = {
  type: 'object',
  properties: {
    characterNotes: {
      type: 'string',
      description:
        'Concise visual bible: recurring characters, outfits, palette, art style, and continuity rules so every scene matches.',
    },
    segments: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Short scene title' },
          description: { type: 'string', description: 'What happens in this scene (narrative)' },
          imagePrompt: {
            type: 'string',
            description:
              'Single detailed image prompt for this shot; must align with characterNotes and prior scenes.',
          },
        },
        required: ['title', 'description', 'imagePrompt'],
      },
      maxItems: 8,
    },
  },
  required: ['characterNotes', 'segments'],
};

/**
 * Decompose a user story into segments with shared character notes for visual consistency.
 */
export async function generateStorySegments(story: string): Promise<StoryDecompositionResult> {
  if (!GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY not set. Add it to .env (see .env.example)');
  }
  const url = `${BASE_URL}/v1beta/models/gemini-2.0-flash:generateContent?key=${GEMINI_API_KEY}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            {
              text: `You are a film storyboard assistant. Given the story below, produce a characterNotes field (visual bible for consistency across all shots) and 3–8 segments. Each segment must have title, description, and a standalone imagePrompt that embeds the same character and style details from characterNotes.

Story:
"""
${story}
"""

Return valid JSON only.`,
            },
          ],
        },
      ],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: STORY_SEGMENTS_SCHEMA,
        temperature: 0.35,
      },
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Gemini API error ${response.status}: ${errText}`);
  }

  interface GeminiResponse {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  }
  const data = (await response.json()) as GeminiResponse;
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
  if (!text) {
    throw new Error('No response from Gemini');
  }
  const parsed = JSON.parse(text) as StoryDecompositionResult;
  if (!parsed.characterNotes || typeof parsed.characterNotes !== 'string') {
    parsed.characterNotes = '';
  }
  if (!Array.isArray(parsed.segments)) {
    parsed.segments = [];
  }
  parsed.segments = parsed.segments.slice(0, 8).map((s) => ({
    title: typeof s.title === 'string' ? s.title : 'Scene',
    description: typeof s.description === 'string' ? s.description : '',
    imagePrompt: typeof s.imagePrompt === 'string' ? s.imagePrompt : '',
  }));
  return parsed;
}

export interface GeneratedImageResult {
  base64: string;
  mimeType: string;
}

function extractInlineImageFromGenerateContentJson(data: unknown): GeneratedImageResult | null {
  type Inline = { mimeType?: string; mime_type?: string; data?: string };
  type Part = { text?: string; inlineData?: Inline; inline_data?: Inline };
  const root = data as {
    candidates?: Array<{ content?: { parts?: Part[] } }>;
  };
  const parts = root.candidates?.[0]?.content?.parts;
  if (!parts?.length) return null;
  for (const part of parts) {
    const inline = part.inlineData ?? part.inline_data;
    const b64 = inline?.data;
    if (b64 && typeof b64 === 'string') {
      const mimeType = inline?.mimeType ?? inline?.mime_type ?? 'image/png';
      return { base64: b64, mimeType };
    }
  }
  return null;
}

/**
 * Text-to-image via Nano Banana (Gemini native image models, e.g. `gemini-2.5-flash-image`).
 * Override model with `GEMINI_STUDIO_IMAGE_MODEL` (e.g. `gemini-3.1-flash-image-preview`).
 * @see https://ai.google.dev/gemini-api/docs/image-generation
 */
export async function generateImageFromPrompt(
  prompt: string,
  styleRef?: string
): Promise<GeneratedImageResult> {
  if (!GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY not set. Add it to .env (see .env.example)');
  }
  const fullPrompt = styleRef?.trim()
    ? `${prompt.trim()}\n\nStyle / continuity reference: ${styleRef.trim()}`
    : prompt.trim();

  const url = `${BASE_URL}/v1beta/models/${encodeURIComponent(STUDIO_IMAGE_MODEL)}:generateContent?key=${GEMINI_API_KEY}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [{ text: fullPrompt }],
        },
      ],
      generationConfig: {
        responseModalities: ['IMAGE'],
      },
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Nano Banana (image) API error ${response.status}: ${errText}`);
  }

  const data = await response.json();
  const extracted = extractInlineImageFromGenerateContentJson(data);
  if (extracted) {
    return extracted;
  }

  // Some models return TEXT + IMAGE; retry modality mix if server ignored IMAGE-only
  const response2 = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [{ text: fullPrompt }],
        },
      ],
      generationConfig: {
        responseModalities: ['TEXT', 'IMAGE'],
      },
    }),
  });

  if (!response2.ok) {
    const errText = await response2.text();
    throw new Error(`Nano Banana (image) API error ${response2.status}: ${errText}`);
  }

  const data2 = await response2.json();
  const extracted2 = extractInlineImageFromGenerateContentJson(data2);
  if (extracted2) {
    return extracted2;
  }

  throw new Error('No image in Nano Banana response (expected inline image data)');
}

