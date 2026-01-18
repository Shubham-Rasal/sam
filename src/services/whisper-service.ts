/**
 * Whisper Service
 * Uses Transformers.js to run local audio transcription
 * 
 * Note: In Node.js, we must read audio data directly (no AudioContext available)
 */

import { exec } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import fs from 'node:fs/promises';
import os from 'node:os';

const execAsync = promisify(exec);

// Model configuration - using whisper-tiny for speed
const WHISPER_MODEL = 'Xenova/whisper-tiny';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let whisperPipeline: any = null;
let isInitializing = false;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let initPromise: Promise<any> | null = null;
let initError: Error | null = null;

export interface TranscriptSegment {
  text: string;
  start_time: number;
  end_time: number;
}

/**
 * Initialize the Whisper pipeline (lazy load)
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function initWhisperService(): Promise<any> {
  if (whisperPipeline) {
    return whisperPipeline;
  }

  if (initError) {
    throw initError;
  }

  if (isInitializing && initPromise) {
    return initPromise;
  }

  isInitializing = true;
  console.log('[Whisper Service] Initializing transcription model...');

  initPromise = (async () => {
    try {
      const { pipeline, env } = await import('@xenova/transformers');
      
      env.cacheDir = './.cache/models';
      env.allowLocalModels = true;
      
      whisperPipeline = await pipeline('automatic-speech-recognition', WHISPER_MODEL, {
        quantized: true,
      });
      console.log('[Whisper Service] Model loaded successfully');
      return whisperPipeline;
    } catch (error) {
      console.error('[Whisper Service] Failed to load model:', error);
      initError = error instanceof Error ? error : new Error(String(error));
      throw error;
    } finally {
      isInitializing = false;
    }
  })();

  return initPromise;
}

/**
 * Check if ffmpeg is available
 */
async function checkFFmpeg(): Promise<boolean> {
  try {
    await execAsync('ffmpeg -version');
    return true;
  } catch {
    return false;
  }
}

/**
 * Check if video has audio stream
 */
async function videoHasAudio(videoPath: string): Promise<boolean> {
  try {
    const { stdout } = await execAsync(
      `ffprobe -v error -select_streams a -show_entries stream=codec_type -of csv=p=0 "${videoPath}"`
    );
    return stdout.trim().includes('audio');
  } catch {
    return false;
  }
}

/**
 * Extract audio from video file using ffmpeg and return as Float32Array
 */
async function extractAudioFromVideo(videoPath: string): Promise<Float32Array | null> {
  const hasFFmpeg = await checkFFmpeg();
  if (!hasFFmpeg) {
    console.warn('[Whisper Service] ffmpeg not available, skipping transcription');
    return null;
  }

  // Check if video has audio
  const hasAudio = await videoHasAudio(videoPath);
  if (!hasAudio) {
    console.log('[Whisper Service] Video has no audio stream, skipping transcription');
    return null;
  }

  // Create temp directory for audio
  const tempDir = path.join(os.tmpdir(), 'vlm-whisper');
  await fs.mkdir(tempDir, { recursive: true });

  // Generate output path - raw PCM format
  const audioPath = path.join(tempDir, `audio_${Date.now()}.raw`);

  console.log('[Whisper Service] Extracting audio from:', videoPath);

  // Extract audio as raw 16kHz mono f32le PCM
  const command = `ffmpeg -y -i "${videoPath}" -ar 16000 -ac 1 -f f32le "${audioPath}" 2>/dev/null`;
  
  try {
    await execAsync(command);
    
    // Read the raw audio file
    const audioBuffer = await fs.readFile(audioPath);
    const audioData = new Float32Array(audioBuffer.buffer, audioBuffer.byteOffset, audioBuffer.byteLength / 4);
    
    // Clean up
    await fs.unlink(audioPath).catch(() => {});
    
    // Check if we got any audio data
    if (audioData.length < 1600) { // Less than 0.1 seconds at 16kHz
      console.log('[Whisper Service] Audio too short, skipping transcription');
      return null;
    }
    
    console.log('[Whisper Service] Extracted audio samples:', audioData.length);
    return audioData;
  } catch (error) {
    console.warn('[Whisper Service] Failed to extract audio:', error);
    // Clean up on error
    await fs.unlink(audioPath).catch(() => {});
    return null;
  }
}

/**
 * Transcribe audio data (Float32Array samples at 16kHz)
 */
export async function transcribeAudio(audioData: Float32Array): Promise<{
  text: string;
  segments: TranscriptSegment[];
}> {
  const pipe = await initWhisperService();

  console.log('[Whisper Service] Transcribing audio samples:', audioData.length);

  try {
    // Pass raw audio data directly to the pipeline
    const result = await pipe(audioData, {
      return_timestamps: true,
      chunk_length_s: 30,
      stride_length_s: 5,
    });

    console.log('[Whisper Service] Transcription result:', result);

    // Parse result based on Transformers.js output format
    const output = result as {
      text: string;
      chunks?: Array<{ text: string; timestamp: [number, number] }>;
    };

    const segments: TranscriptSegment[] = [];

    if (output.chunks) {
      for (const chunk of output.chunks) {
        segments.push({
          text: chunk.text.trim(),
          start_time: chunk.timestamp[0] || 0,
          end_time: chunk.timestamp[1] || 0,
        });
      }
    } else if (output.text) {
      segments.push({
        text: output.text.trim(),
        start_time: 0,
        end_time: 0,
      });
    }

    return {
      text: output.text || '',
      segments,
    };
  } catch (error) {
    console.error('[Whisper Service] Transcription failed:', error);
    throw error;
  }
}

/**
 * Transcribe video file (extracts audio first)
 * Returns empty result if no audio or transcription fails
 */
export async function transcribeVideo(videoPath: string): Promise<{
  text: string;
  segments: TranscriptSegment[];
}> {
  try {
    // Extract audio from video as Float32Array
    const audioData = await extractAudioFromVideo(videoPath);

    if (!audioData) {
      // No audio available - return empty result gracefully
      console.log('[Whisper Service] No audio to transcribe for:', videoPath);
      return { text: '', segments: [] };
    }

    // Transcribe the extracted audio
    const result = await transcribeAudio(audioData);
    return result;
  } catch (error) {
    // Handle transcription errors gracefully
    console.warn('[Whisper Service] Transcription failed, continuing without transcript:', error);
    return { text: '', segments: [] };
  }
}

/**
 * Extract keywords/tags from transcript
 */
export function extractTagsFromTranscript(text: string): string[] {
  if (!text || text.trim().length === 0) {
    return [];
  }

  // Common words to filter out
  const stopWords = new Set([
    'a', 'an', 'the', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
    'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could', 'should',
    'may', 'might', 'must', 'shall', 'can', 'need', 'dare', 'ought', 'used',
    'to', 'of', 'in', 'for', 'on', 'with', 'at', 'by', 'from', 'as', 'into',
    'through', 'during', 'before', 'after', 'above', 'below', 'between',
    'and', 'but', 'or', 'nor', 'so', 'yet', 'both', 'either', 'neither',
    'not', 'only', 'same', 'than', 'too', 'very', 'just', 'also',
    'this', 'that', 'these', 'those', 'it', 'its', 'there', 'here',
    'what', 'which', 'who', 'whom', 'whose', 'where', 'when', 'why', 'how',
    'all', 'each', 'every', 'some', 'any', 'no', 'one', 'two', 'other',
    'i', 'me', 'my', 'myself', 'we', 'our', 'ours', 'ourselves',
    'you', 'your', 'yours', 'yourself', 'yourselves',
    'he', 'him', 'his', 'himself', 'she', 'her', 'hers', 'herself',
    'they', 'them', 'their', 'theirs', 'themselves',
    'um', 'uh', 'like', 'yeah', 'okay', 'ok', 'well', 'know', 'think',
    'going', 'gonna', 'got', 'get', 'thing', 'things', 'something', 'nothing',
    'really', 'actually', 'basically', 'literally', 'obviously',
  ]);

  // Extract words, filter stop words, and get unique tags
  const words = text
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .split(/\s+/)
    .filter(word => word.length > 3 && !stopWords.has(word));

  // Count word frequency
  const wordCounts = new Map<string, number>();
  for (const word of words) {
    wordCounts.set(word, (wordCounts.get(word) || 0) + 1);
  }

  // Get most frequent words as tags
  const sortedWords = [...wordCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15)
    .map(([word]) => word);

  return sortedWords;
}

/**
 * Check if the Whisper service is ready
 */
export function isWhisperReady(): boolean {
  return whisperPipeline !== null;
}

/**
 * Get initialization status
 */
export function getWhisperStatus(): { ready: boolean; initializing: boolean; error: string | null } {
  return {
    ready: whisperPipeline !== null,
    initializing: isInitializing,
    error: initError?.message || null,
  };
}
