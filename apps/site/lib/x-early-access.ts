/**
 * Prefilled body for private DM (“request access”). Edit copy here only.
 */
export const EARLY_ACCESS_MESSAGE =
  "Hi — I'd like to request early access to Sam.";

/**
 * Opens X **private DM compose** with prefilled text (never a public tweet).
 *
 * Set `NEXT_PUBLIC_X_DM_RECIPIENT_ID` to your numeric X user id so the compose
 * opens a DM **to you** with this message. Without it, X still opens private
 * message compose with the text prefilled; the user may need to choose the
 * recipient depending on client.
 *
 * Lookup: e.g. a “Twitter/X user id” tool for your `@handle`, then set the env.
 */
export function earlyAccessHref(): string {
  const text = encodeURIComponent(EARLY_ACCESS_MESSAGE);
  const recipientId = process.env.NEXT_PUBLIC_X_DM_RECIPIENT_ID?.trim();
  if (recipientId && /^\d+$/.test(recipientId)) {
    return `https://x.com/messages/compose?recipient_id=${recipientId}&text=${text}`;
  }
  return `https://x.com/messages/compose?text=${text}`;
}
