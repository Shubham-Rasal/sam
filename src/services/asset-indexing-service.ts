/**
 * Non-video indexing: images (Gemini), audio (Whisper), documents (Gemini text).
 * Used by the analysis queue when job kind is not video.
 */

import path from 'node:path';
import { analyseAssetDirect } from './gemini-service';
import { transcribeAudioLocal, ensureWhisperModel, DEFAULT_MODEL_NAME } from './local-transcription-service';
import { generateEmbedding } from './embedding-service';
import {
  getAssetByPath,
  updateAssetStatus,
  addCaption,
  deleteCaptionsForAsset,
  addTags,
  deleteTagsForAsset,
  deleteTranscriptsForAsset,
  addTranscriptSegments,
  updateFTSIndex,
  storeEmbedding,
  updateAssetDisplayName,
  updateAssetDuration,
} from '../database';
import { getMediaDurationSec } from './video-understanding-service';
import type { ProgressCallback, UnderstandingProgress } from './video-understanding-service';

function truncateDisplayName(text: string, max = 120): string {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1)}…`;
}

export async function runImageIndexing(
  assetPath: string,
  workspaceId: number | null,
  contextPrompt: string | null,
  onProgress?: ProgressCallback
): Promise<void> {
  const send = (p: UnderstandingProgress) => onProgress?.(p);

  const asset = getAssetByPath(assetPath);
  if (!asset) {
    throw new Error(`Asset not in database: ${assetPath}`);
  }
  if (asset.type !== 'image') {
    throw new Error(`Not an image asset: ${asset.type}`);
  }

  send({ assetPath, status: 'segmenting', message: 'Analyzing image…' });
  updateAssetStatus(asset.id, 'processing');

  try {
    deleteCaptionsForAsset(asset.id);
    deleteTagsForAsset(asset.id, 'vlm');
    deleteTranscriptsForAsset(asset.id);

    const analysis = await analyseAssetDirect(assetPath, contextPrompt ?? undefined);

    const cap = addCaption(asset.id, analysis.description, 0);
    for (const tag of analysis.tags) {
      addTags(asset.id, [{ tag, source: 'vlm' }]);
    }
    if (analysis.transcript?.trim()) {
      addTranscriptSegments(
        asset.id,
        [{ text: analysis.transcript.trim(), start_time: 0, end_time: 0 }],
        'gemini'
      );
    }

    updateAssetDisplayName(asset.id, truncateDisplayName(analysis.description));

    send({ assetPath, status: 'embedding', message: 'Indexing for search…' });
    const emb = await generateEmbedding(analysis.description);
    storeEmbedding(asset.id, cap.id, emb, 'combined');

    updateFTSIndex(asset.id);
    updateAssetStatus(asset.id, 'completed');

    send({ assetPath, status: 'completed', message: 'Image indexed' });
  } catch (err) {
    updateAssetStatus(asset.id, 'failed');
    throw err;
  }
}

export async function runAudioIndexing(
  assetPath: string,
  workspaceId: number | null,
  contextPrompt: string | null,
  onProgress?: ProgressCallback
): Promise<void> {
  const send = (p: UnderstandingProgress) => onProgress?.(p);

  const asset = getAssetByPath(assetPath);
  if (!asset) {
    throw new Error(`Asset not in database: ${assetPath}`);
  }
  if (asset.type !== 'audio') {
    throw new Error(`Not an audio asset: ${asset.type}`);
  }

  send({ assetPath, status: 'segmenting', message: 'Preparing transcription…' });
  updateAssetStatus(asset.id, 'processing');

  try {
    await ensureWhisperModel(DEFAULT_MODEL_NAME);

    const dur = await getMediaDurationSec(assetPath);
    if (dur != null && dur > 0) {
      updateAssetDuration(asset.id, dur);
    }

    deleteCaptionsForAsset(asset.id);
    deleteTagsForAsset(asset.id, 'vlm');
    deleteTagsForAsset(asset.id, 'whisper');
    deleteTranscriptsForAsset(asset.id);

    send({ assetPath, status: 'analyzing', message: 'Transcribing audio (Whisper)…' });

    const result = await transcribeAudioLocal(assetPath, 0, { modelName: DEFAULT_MODEL_NAME });
    const segments = result.segments.map((s) => ({
      text: s.text,
      start_time: s.start,
      end_time: s.end,
    }));

    if (segments.length > 0) {
      addTranscriptSegments(asset.id, segments, 'local_whisper');
    }

    const fullText = segments.map((s) => s.text).join(' ').trim();
    if (fullText) {
      addCaption(asset.id, fullText.slice(0, 4000), 0);
      const title = truncateDisplayName(fullText.split(/[.!?]/)[0] ?? fullText, 80);
      updateAssetDisplayName(asset.id, title || path.basename(assetPath));
    } else {
      updateAssetDisplayName(asset.id, path.basename(assetPath));
    }

    send({ assetPath, status: 'embedding', message: 'Indexing for search…' });
    const embText = fullText || path.basename(assetPath);
    const emb = await generateEmbedding(embText);
    storeEmbedding(asset.id, null, emb, 'combined');

    updateFTSIndex(asset.id);
    updateAssetStatus(asset.id, 'completed');

    send({ assetPath, status: 'completed', message: 'Audio indexed' });
  } catch (err) {
    updateAssetStatus(asset.id, 'failed');
    throw err;
  }
}

export async function runDocumentIndexing(
  assetPath: string,
  workspaceId: number | null,
  contextPrompt: string | null,
  onProgress?: ProgressCallback
): Promise<void> {
  const send = (p: UnderstandingProgress) => onProgress?.(p);

  const asset = getAssetByPath(assetPath);
  if (!asset) {
    throw new Error(`Asset not in database: ${assetPath}`);
  }
  if (asset.type !== 'document') {
    throw new Error(`Not a document asset: ${asset.type}`);
  }

  send({ assetPath, status: 'segmenting', message: 'Analyzing document…' });
  updateAssetStatus(asset.id, 'processing');

  try {
    deleteCaptionsForAsset(asset.id);
    deleteTagsForAsset(asset.id, 'vlm');
    deleteTranscriptsForAsset(asset.id);

    const analysis = await analyseAssetDirect(assetPath, contextPrompt ?? undefined);

    addCaption(asset.id, analysis.description, 0);
    if (analysis.raw?.trim()) {
      addTranscriptSegments(
        asset.id,
        [{ text: analysis.raw.trim().slice(0, 50_000), start_time: 0, end_time: 0 }],
        'gemini'
      );
    }
    for (const tag of analysis.tags) {
      addTags(asset.id, [{ tag, source: 'vlm' }]);
    }

    updateAssetDisplayName(asset.id, truncateDisplayName(analysis.description));

    send({ assetPath, status: 'embedding', message: 'Indexing for search…' });
    const emb = await generateEmbedding(analysis.description);
    storeEmbedding(asset.id, null, emb, 'combined');

    updateFTSIndex(asset.id);
    updateAssetStatus(asset.id, 'completed');

    send({ assetPath, status: 'completed', message: 'Document indexed' });
  } catch (err) {
    updateAssetStatus(asset.id, 'failed');
    throw err;
  }
}
