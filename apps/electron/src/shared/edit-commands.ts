/**
 * Shared edit command types and bridge validation (renderer + Electron main).
 * Single source of truth for agent ↔ bridge ↔ editor edit operations.
 */

import { TEXT_UPDATE_FIELDS, textStyleProblem } from './text-style';

/** Bridge HTTP path → IPC `agent:apply_edit` type string */
export const BRIDGE_EDIT_ROUTES: Record<string, string> = {
  '/api/add-clip': 'add_clip',
  '/api/add-audio-clip': 'add_audio_clip',
  '/api/delete-clip': 'delete_clip',
  '/api/remove-range': 'remove_range',
  '/api/add-text-clip': 'add_text_clip',
  '/api/update-text-clip': 'update_text_clip',
  '/api/delete-text-clip': 'delete_text_clip',
  '/api/split-at-time': 'split_at_time',
  '/api/add-caption': 'add_caption',
  '/api/add-overlay': 'add_overlay',
  '/api/seek-to': 'seek_to',
  '/api/set-in-point': 'set_in_point',
  '/api/set-out-point': 'set_out_point',
  '/api/set-aspect-ratio': 'set_aspect_ratio',
  '/api/undo': 'undo',
  '/api/trim-clip': 'trim_clip',
  '/api/move-clip': 'move_clip',
  '/api/set-volume': 'set_volume',
  '/api/replace-clip': 'replace_clip',
  '/api/set-transition': 'set_transition',
  '/api/apply-color-grade': 'apply_color_grade',
  '/api/reorder-track': 'reorder_track',
  '/api/set-track-muted': 'set_track_muted',
  '/api/set-clip-speed': 'set_clip_speed',
  '/api/set-audio-fade': 'set_audio_fade',
  '/api/trim-audio-clip': 'trim_audio_clip',
  '/api/update-clip': 'update_clip',
  '/api/update-audio-clip': 'update_audio_clip',
  '/api/add-track': 'add_track',
  '/api/delete-track': 'delete_track',
  '/api/update-track': 'update_track',
};

/** Parsed body for a bridge edit POST (loose — renderer applies with existing handlers). */
export type BridgeEditPayload = Record<string, unknown>;

export function getBridgeEditType(pathname: string): string | undefined {
  return BRIDGE_EDIT_ROUTES[pathname];
}

function isRecord(x: unknown): x is Record<string, unknown> {
  return x != null && typeof x === 'object' && !Array.isArray(x);
}

/**
 * Minimal runtime validation before forwarding to renderer.
 * Returns parsed body or an error message.
 */
export function validateBridgeEditBody(
  pathname: string,
  bodyText: string
): { ok: true; type: string; params: BridgeEditPayload } | { ok: false; error: string } {
  const editType = getBridgeEditType(pathname);
  if (!editType) {
    return { ok: false, error: `Unknown edit route: ${pathname}` };
  }
  let params: BridgeEditPayload = {};
  if (bodyText.trim()) {
    try {
      const parsed = JSON.parse(bodyText) as unknown;
      if (!isRecord(parsed)) {
        return { ok: false, error: 'Body must be a JSON object' };
      }
      params = parsed;
    } catch {
      return { ok: false, error: 'Invalid JSON body' };
    }
  }
  if (editType === 'undo') {
    return { ok: true, type: editType, params: {} };
  }
  if (editType === 'add_clip' && typeof params.path !== 'string') {
    return { ok: false, error: 'add_clip requires path: string' };
  }
  if (editType === 'delete_clip' && typeof params.clipId !== 'string') {
    return { ok: false, error: 'delete_clip requires clipId: string' };
  }
  if (editType === 'remove_range') {
    if (typeof params.start !== 'number' || typeof params.end !== 'number' || !(params.end > params.start)) {
      return { ok: false, error: 'remove_range requires start and end: number, with end after start' };
    }
  }
  if (editType === 'split_at_time' && typeof params.time !== 'number') {
    return { ok: false, error: 'split_at_time requires time: number' };
  }
  if (editType === 'add_caption') {
    if (typeof params.text !== 'string' || typeof params.start !== 'number' || typeof params.end !== 'number') {
      return { ok: false, error: 'add_caption requires text, start, end' };
    }
  }
  if (editType === 'add_overlay') {
    if (typeof params.type !== 'string' || typeof params.text !== 'string' || typeof params.start !== 'number' || typeof params.end !== 'number') {
      return { ok: false, error: 'add_overlay requires type, text, start, end' };
    }
  }
  if (editType === 'add_text_clip') {
    if (typeof params.text !== 'string' || typeof params.start !== 'number' || typeof params.end !== 'number') {
      return { ok: false, error: 'add_text_clip requires text, start, end' };
    }
  }
  if (editType === 'update_text_clip') {
    if (typeof params.textClipId !== 'string' || !isRecord(params.updates)) {
      return { ok: false, error: 'update_text_clip requires textClipId and updates object' };
    }
  }
  if (editType === 'add_text_clip' || editType === 'add_caption' || editType === 'add_overlay') {
    const problem = textStyleProblem(params);
    if (problem) return { ok: false, error: `${editType}: ${problem}` };
  }
  if (editType === 'update_text_clip') {
    const updates = params.updates as Record<string, unknown>;
    const unknown = Object.keys(updates).filter((key) => !TEXT_UPDATE_FIELDS.includes(key));
    if (unknown.length) {
      return { ok: false, error: `update_text_clip: text has no ${unknown.join(', ')}. It has ${TEXT_UPDATE_FIELDS.join(', ')}` };
    }
    const problem = textStyleProblem(updates);
    if (problem) return { ok: false, error: `update_text_clip: ${problem}` };
  }
  if (editType === 'delete_text_clip' && typeof params.textClipId !== 'string') {
    return { ok: false, error: 'delete_text_clip requires textClipId' };
  }
  if (editType === 'add_audio_clip' && typeof params.path !== 'string') {
    return { ok: false, error: 'add_audio_clip requires path: string' };
  }
  if (editType === 'seek_to' && typeof params.time !== 'number') {
    return { ok: false, error: 'seek_to requires time: number' };
  }
  if (editType === 'set_in_point' && typeof params.time !== 'number') {
    return { ok: false, error: 'set_in_point requires time: number' };
  }
  if (editType === 'set_out_point' && typeof params.time !== 'number') {
    return { ok: false, error: 'set_out_point requires time: number' };
  }
  if (editType === 'set_aspect_ratio' && !['16:9', '9:16', '1:1'].includes(params.aspectRatio as string)) {
    return { ok: false, error: 'set_aspect_ratio requires aspectRatio: 16:9 | 9:16 | 1:1' };
  }
  if (editType === 'trim_clip') {
    if (
      typeof params.clipId !== 'string' ||
      typeof params.start !== 'number' ||
      typeof params.end !== 'number'
    ) {
      return { ok: false, error: 'trim_clip requires clipId, start, end' };
    }
  }
  if (editType === 'move_clip') {
    if (typeof params.clipId !== 'string' || typeof params.timelineStart !== 'number') {
      return { ok: false, error: 'move_clip requires clipId and timelineStart' };
    }
  }
  if (editType === 'set_volume') {
    if (typeof params.volume !== 'number') {
      return { ok: false, error: 'set_volume requires volume: number' };
    }
    if (typeof params.audioClipId !== 'string' && typeof params.trackId !== 'string') {
      return { ok: false, error: 'set_volume requires trackId or audioClipId' };
    }
  }
  if (editType === 'replace_clip') {
    if (typeof params.clipId !== 'string' || typeof params.videoPath !== 'string') {
      return { ok: false, error: 'replace_clip requires clipId and videoPath' };
    }
  }
  if (editType === 'set_transition') {
    if (typeof params.clipId !== 'string' || typeof params.transition !== 'object' || !params.transition) {
      return { ok: false, error: 'set_transition requires clipId and transition object' };
    }
    const tr = params.transition as Record<string, unknown>;
    if (typeof tr.type !== 'string') {
      return { ok: false, error: 'set_transition.transition.type is required' };
    }
  }
  if (editType === 'apply_color_grade') {
    if (typeof params.clipId !== 'string' || typeof params.colorGrade !== 'object' || !params.colorGrade) {
      return { ok: false, error: 'apply_color_grade requires clipId and colorGrade' };
    }
  }
  if (editType === 'reorder_track') {
    if (
      typeof params.trackId !== 'string' ||
      (params.direction !== 'up' && params.direction !== 'down')
    ) {
      return { ok: false, error: 'reorder_track requires trackId and direction up|down' };
    }
  }
  if (editType === 'set_track_muted') {
    if (typeof params.trackId !== 'string' || typeof params.muted !== 'boolean') {
      return { ok: false, error: 'set_track_muted requires trackId and muted: boolean' };
    }
  }
  if (editType === 'set_clip_speed') {
    if (typeof params.clipId !== 'string' || typeof params.speed !== 'number') {
      return { ok: false, error: 'set_clip_speed requires clipId and speed: number' };
    }
    if (params.speed <= 0) {
      return { ok: false, error: 'set_clip_speed: speed must be > 0' };
    }
  }
  if (editType === 'set_audio_fade') {
    if (typeof params.audioClipId !== 'string') {
      return { ok: false, error: 'set_audio_fade requires audioClipId' };
    }
    if (params.fadeInDuration !== undefined && typeof params.fadeInDuration !== 'number') {
      return { ok: false, error: 'set_audio_fade: fadeInDuration must be a number' };
    }
    if (params.fadeOutDuration !== undefined && typeof params.fadeOutDuration !== 'number') {
      return { ok: false, error: 'set_audio_fade: fadeOutDuration must be a number' };
    }
  }
  if (editType === 'trim_audio_clip') {
    if (typeof params.audioClipId !== 'string') {
      return { ok: false, error: 'trim_audio_clip requires audioClipId' };
    }
    if (params.trimBefore !== undefined && typeof params.trimBefore !== 'number') {
      return { ok: false, error: 'trim_audio_clip: trimBefore must be a number' };
    }
    if (params.trimAfter !== undefined && typeof params.trimAfter !== 'number') {
      return { ok: false, error: 'trim_audio_clip: trimAfter must be a number' };
    }
  }
  if (editType === 'update_clip') {
    if (typeof params.clipId !== 'string' || !isRecord(params.updates)) {
      return { ok: false, error: 'update_clip requires clipId and updates object' };
    }
  }
  if (editType === 'update_audio_clip') {
    if (typeof params.audioClipId !== 'string' || !isRecord(params.updates)) {
      return { ok: false, error: 'update_audio_clip requires audioClipId and updates object' };
    }
  }
  if (editType === 'add_track') {
    const tt = params.type;
    if (tt !== 'video' && tt !== 'audio' && tt !== 'text') {
      return { ok: false, error: 'add_track requires type: video | audio | text' };
    }
  }
  if (editType === 'delete_track' && typeof params.trackId !== 'string') {
    return { ok: false, error: 'delete_track requires trackId: string' };
  }
  if (editType === 'update_track') {
    if (typeof params.trackId !== 'string' || !isRecord(params.updates)) {
      return { ok: false, error: 'update_track requires trackId and updates object' };
    }
  }
  return { ok: true, type: editType, params };
}
