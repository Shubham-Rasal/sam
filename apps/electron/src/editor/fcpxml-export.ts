/**
 * Export EditSpec → Final Cut Pro XML (FCPXML) for DaVinci Resolve / FCP import.
 *
 * v1 limitations (not round-tripped):
 * - Text clips, captions, overlays, transitions, color grade, crop, position, scale
 * - Clips with speed !== 1: exported at 1× (timeline duration preserved); source trim may not match playback
 */

import { pathToFileURL } from 'node:url';
import type { EditSpec } from './types';
import { normalizeSpec, getVideoTracks, getAudioTracks, getClipsForTrack, getAudioClipsForTrack } from './spec-utils';
import { getClipTimelineDurationSec, isImageClip } from './media-utils';

export interface FcpxmlExportOptions {
  fps: number;
  width: number;
  height: number;
  /** Project / sequence display name */
  name?: string;
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** file:// URL from absolute path (macOS / Windows). */
export function fileUrlFromPath(absPath: string): string {
  try {
    return pathToFileURL(absPath).href;
  } catch {
    const norm = absPath.replace(/\\/g, '/');
    return norm.startsWith('/') ? `file://${encodeURI(norm)}` : `file:///${encodeURI(norm)}`;
  }
}

function secToRationalFrames(sec: number, fps: number): string {
  const n = Math.max(0, Math.round(sec * fps));
  const d = Math.max(1, Math.round(fps));
  const g = gcd(n, d);
  return `${n / g}/${d / g}s`;
}

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

function randomUid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function computeSequenceDurationSec(spec: EditSpec, fps: number): number {
  let maxEnd = 0;
  for (const c of spec.clips ?? []) {
    maxEnd = Math.max(maxEnd, c.timelineStart + getClipTimelineDurationSec(c));
    const sp = c.speed ?? 1;
    if (sp !== 1) {
      console.warn(
        `[fcpxml-export] Clip ${c.id} has speed ${sp} ≠ 1; FCPXML export uses 1× semantics — re-time in Resolve if needed.`
      );
    }
  }
  for (const a of spec.audioClips ?? []) {
    maxEnd = Math.max(maxEnd, a.end);
  }
  for (const tc of spec.textClips ?? []) {
    maxEnd = Math.max(maxEnd, tc.end);
  }
  const minDur = 1 / Math.max(1, fps);
  return Math.max(minDur, maxEnd);
}

/**
 * Build minimal FCPXML 1.11 document: one sequence with a single gap spanning the timeline,
 * all clips as connected asset-clips with lane + offset (Resolve-compatible for multi-track).
 */
export function editSpecToFcpxml(spec: EditSpec, opts: FcpxmlExportOptions): string {
  const normalized = normalizeSpec(spec);
  const fps = Math.max(1, Math.min(120, opts.fps));
  const width = Math.max(16, Math.round(opts.width));
  const height = Math.max(16, Math.round(opts.height));
  const seqName = opts.name?.trim() || 'SAM Timeline';
  const frameDur = `1/${Math.round(fps)}s`;

  const seqDurSec = computeSequenceDurationSec(normalized, fps);
  const seqDurRational = secToRationalFrames(seqDurSec, fps);

  const videoTracks = getVideoTracks(normalized);
  const videoLaneByTrackId = new Map<string, number>();
  videoTracks.forEach((t, i) => {
    const lane = videoTracks.length - i;
    videoLaneByTrackId.set(t.id, lane);
  });

  const audioTracks = getAudioTracks(normalized);
  const audioLaneByTrackId = new Map<string, number>();
  audioTracks.forEach((t, i) => {
    audioLaneByTrackId.set(t.id, -(i + 1));
  });

  const assetIdByPath = new Map<string, string>();
  let nextAssetNum = 2;

  function assetIdForPath(p: string): string {
    const key = p.replace(/\\/g, '/').toLowerCase();
    let id = assetIdByPath.get(key);
    if (!id) {
      id = `r${nextAssetNum++}`;
      assetIdByPath.set(key, id);
    }
    return id;
  }

  const resources: string[] = [];
  resources.push(
    `  <format id="r1" name="FFVideoFormat${width}p${fps}" frameDuration="${frameDur}" width="${width}" height="${height}" colorSpace="1-1-1 (Rec. 709)"/>`
  );

  const assetMeta = new Map<
    string,
    { id: string; path: string; isAudioOnly: boolean; isImage: boolean }
  >();

  function ensureAsset(absPath: string, isAudioOnly: boolean, isImage: boolean): string {
    const id = assetIdForPath(absPath);
    const key = absPath.replace(/\\/g, '/').toLowerCase();
    if (!assetMeta.has(key)) {
      assetMeta.set(key, { id, path: absPath, isAudioOnly, isImage });
    }
    return id;
  }

  for (const clip of normalized.clips ?? []) {
    ensureAsset(clip.videoPath, false, isImageClip(clip));
  }
  for (const ac of normalized.audioClips ?? []) {
    ensureAsset(ac.audioPath, true, false);
  }

  for (const [, meta] of assetMeta) {
    const src = fileUrlFromPath(meta.path);
    const name = escapeXml(meta.path.replace(/\\/g, '/').split('/').pop() || 'media');
    const uid = randomUid();
    if (meta.isAudioOnly) {
      resources.push(
        `  <asset id="${meta.id}" name="${name}" uid="urn:uuid:${uid}" src="${escapeXml(src)}" start="0s" duration="36000s" hasVideo="0" hasAudio="1" audioSources="1" audioChannels="2" audioRate="48000"/>`
      );
    } else if (meta.isImage) {
      resources.push(
        `  <asset id="${meta.id}" name="${name}" uid="urn:uuid:${uid}" src="${escapeXml(src)}" start="0s" duration="${seqDurRational}" hasVideo="1" hasAudio="0" format="r1"/>`
      );
    } else {
      resources.push(
        `  <asset id="${meta.id}" name="${name}" uid="urn:uuid:${uid}" src="${escapeXml(src)}" start="0s" duration="36000s" hasVideo="1" hasAudio="1" format="r1"/>`
      );
    }
  }

  const spineChildren: string[] = [];

  for (const track of videoTracks) {
    const lane = videoLaneByTrackId.get(track.id) ?? 1;
    const hidden = track.hidden === true;
    for (const clip of getClipsForTrack(normalized, track.id)) {
      if (hidden) continue;
      const ref = ensureAsset(clip.videoPath, false, isImageClip(clip));
      const tlDur = getClipTimelineDurationSec(clip);
      const srcIn = clip.start;
      const srcDur = Math.max(0, clip.end - clip.start);
      if (tlDur <= 0 || srcDur <= 0) continue;

      spineChildren.push(
        `      <asset-clip ref="${ref}" offset="${secToRationalFrames(
          clip.timelineStart,
          fps
        )}" name="${escapeXml('v_' + clip.id)}" duration="${secToRationalFrames(
          tlDur,
          fps
        )}" start="${secToRationalFrames(srcIn, fps)}" tcFormat="NDF" lane="${lane}"/>`
      );
    }
  }

  for (const track of audioTracks) {
    const lane = audioLaneByTrackId.get(track.id) ?? -1;
    const muted = track.muted === true;
    for (const ac of getAudioClipsForTrack(normalized, track.id)) {
      if (muted) continue;
      const ref = ensureAsset(ac.audioPath, true, false);
      const trimBefore = ac.trimBefore ?? 0;
      const timelineDur = Math.max(0, ac.end - ac.start);
      const trimAfter = ac.trimAfter ?? trimBefore + timelineDur;
      if (timelineDur <= 0 || trimAfter <= trimBefore) continue;

      spineChildren.push(
        `      <asset-clip ref="${ref}" offset="${secToRationalFrames(
          ac.start,
          fps
        )}" name="${escapeXml('a_' + ac.id)}" duration="${secToRationalFrames(
          timelineDur,
          fps
        )}" start="${secToRationalFrames(trimBefore, fps)}" tcFormat="NDF" lane="${lane}"/>`
      );
    }
  }

  const gapInner = spineChildren.length
    ? `\n${spineChildren.join('\n')}\n    `
    : '';

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE fcpxml>
<!-- SAM editor export — text/effects/transitions omitted; re-time speed-adjusted clips in Resolve if needed. -->
<fcpxml version="1.11">
  <resources>
${resources.join('\n')}
  </resources>
  <library>
    <event name="SAM Export">
      <project name="${escapeXml(seqName)}">
        <sequence duration="${seqDurRational}" tcStart="0s" tcFormat="NDF" format="r1" tcShowStartTimecode="0">
          <spine>
            <gap name="Gap" offset="0s" start="0s" duration="${seqDurRational}">
${gapInner}</gap>
          </spine>
        </sequence>
      </project>
    </event>
  </library>
</fcpxml>
`;
}
