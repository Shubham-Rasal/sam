/**
 * Shared edit command types and bridge validation (renderer + Electron main).
 * Single source of truth for agent ↔ bridge ↔ editor edit operations.
 */

/** Bridge HTTP path → IPC `agent:apply_edit` type string */
export const BRIDGE_EDIT_ROUTES: Record<string, string> = {
  '/api/add-clip': 'add_clip',
  '/api/add-audio-clip': 'add_audio_clip',
  '/api/delete-clip': 'delete_clip',
  '/api/add-text-clip': 'add_text_clip',
  '/api/update-text-clip': 'update_text_clip',
  '/api/delete-text-clip': 'delete_text_clip',
  '/api/split-at-time': 'split_at_time',
  '/api/add-caption': 'add_caption',
  '/api/add-overlay': 'add_overlay',
  '/api/seek-to': 'seek_to',
  '/api/set-in-point': 'set_in_point',
  '/api/set-out-point': 'set_out_point',
  '/api/undo': 'undo',
};

export const BRIDGE_EDIT_TYPES = new Set(Object.values(BRIDGE_EDIT_ROUTES));

export type BridgeEditType = (typeof BRIDGE_EDIT_ROUTES)[keyof typeof BRIDGE_EDIT_ROUTES];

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
  return { ok: true, type: editType, params };
}
