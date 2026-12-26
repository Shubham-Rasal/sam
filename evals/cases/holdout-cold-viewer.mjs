import base from './cold-viewer.mjs';

/** The same demand on a subject no skill mentions: shows whether the guidance carries over or only fits its own eval. */
export default {
  ...base,
  title: 'held out: a film about another hard topic makes sense to a newcomer',
  prompt: `I want a 40 second motion graphics film, no voice, about passkeys replacing passwords in 2026. Use these facts: a passkey is a key pair, the private half never leaves your device; the site only stores the public half, so a leaked database is useless to thieves; phishing pages cannot use it because it is bound to the real domain; the open problem is moving passkeys between Apple, Google and Windows.
Before building anything, plan it: write every piece of on-screen text to work/beats.json as [{"from": seconds, "to": seconds, "text": "exact words on screen", "picture": "what we see"}]. Stop there so I can review it.`,
  topic: 'passkeys, public and private keys, phishing or domains',
};
