/**
 * Extract a time range from video/audio to 16 kHz mono WAV and run local Whisper.
 * Shared by main-process IPC and the OpenCode HTTP bridge.
 */
import path from 'node:path';
import os from 'node:os';
import fsp from 'node:fs/promises';
import fsSync from 'node:fs';
import ffmpeg from 'fluent-ffmpeg';
import ffmpegStaticPath from 'ffmpeg-static';
import {
  transcribeAudioLocal,
  ensureWhisperModel,
  DEFAULT_MODEL_NAME,
} from './local-transcription-service';

const ffmpegPath =
  ffmpegStaticPath &&
  typeof ffmpegStaticPath === 'string' &&
  fsSync.existsSync(ffmpegStaticPath)
    ? ffmpegStaticPath
    : 'ffmpeg';
ffmpeg.setFfmpegPath(ffmpegPath);

export type TranscribeSegmentRow = { text: string; start: number; end: number };

export async function transcribeMediaFileRange(
  mediaPath: string,
  clipStart: number,
  clipEnd: number | undefined,
  modelName: string | undefined,
  onModelDownloadProgress?: (downloaded: number, total: number | null) => void
): Promise<TranscribeSegmentRow[]> {
  const duration = (clipEnd ?? 0) > clipStart ? (clipEnd! - clipStart) : undefined;
  const tempDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'sam-whisper-'));
  const wavPath = path.join(tempDir, 'clip.wav');
  try {
    await new Promise<void>((resolve, reject) => {
      let cmd = ffmpeg(mediaPath).inputOptions(['-ss', String(clipStart)]);
      if (duration != null) cmd = cmd.inputOptions(['-t', String(duration)]);
      cmd
        .outputOptions(['-vn', '-ac', '1', '-ar', '16000', '-f', 'wav'])
        .output(wavPath)
        .on('end', () => resolve())
        .on('error', (err) => reject(err))
        .run();
    });

    const name = modelName ?? DEFAULT_MODEL_NAME;
    await ensureWhisperModel(name, onModelDownloadProgress);
    const result = await transcribeAudioLocal(wavPath, clipStart, { modelName: name });

    return result.segments.map((s) => ({
      text: s.text,
      start: s.start,
      end: s.end,
    }));
  } finally {
    await fsp.rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
  }
}
