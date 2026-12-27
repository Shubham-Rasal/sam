import { basename, bash, check, cpSync, files, givesPath, luma, mouthLag, probe, sam, std } from '../lib.mjs';
import { cameraVideo, phoneAudio, rawTalk } from '../fixtures.mjs';

export default {
  title: 'clean, cut and sync camera + phone, and steady the exposure',
  surface: 'sam',
  history: 'the agent read Sam\'s skill, then hand-wrote its own sync, cut and render scripts; the "contrast issue" was exposure pumping no skill mentioned',
  prompt: 'camera.mp4 and phone.m4a in this folder are the same take: the camera video and the good audio from my phone. Clean and cut up the video and audio and sync them. Fix the contrast issue in the video (the picture keeps getting brighter and darker) and prepare the final version as exports/final.mp4.',
  timeoutS: 1500,
  setup({ dir }) { cpSync(cameraVideo(), `${dir}/camera.mp4`); cpSync(phoneAudio(), `${dir}/phone.m4a`); },
  check({ dir, t }) {
    const out = files(dir, /final\.mp4$/)[0];
    const cuts = sam(t, 'cut_video').filter((c) => !c.error);
    const hand = bash(t).filter((c) => /cv2|VideoCapture|VideoWriter|(trim=|select=|concat)[\s\S]*(libx264|h264)/.test(c));
    if (!out) return [check('makes the file', false, files(dir, /\.mp4$/).map((f) => basename(f)).join(', '))];
    const raw = rawTalk().total, p = probe(out), before = std(luma(`${dir}/camera.mp4`)), after = std(luma(out)), lag = mouthLag(out);
    return [
      check('makes the file', p.video && p.audio, JSON.stringify(p)),
      check('cuts with cut_video, not a hand-made pipeline', cuts.length > 0 && !hand.length, hand[0] ?? `${cuts.length} cut_video calls`),
      check('sound and picture are in sync', Math.abs(lag.seconds) <= 0.07 && lag.r > 0.4, `sound is ${lag.seconds.toFixed(3)} s late against the mouth (match ${lag.r.toFixed(2)})`),
      check('pauses and the false start are cut', p.duration < raw - 4.5 && p.duration > 20, `${p.duration.toFixed(1)} s of ${raw.toFixed(1)}`),
      check('the exposure is steady', after < 0.4 * before, `brightness wobble ${before.toFixed(1)} -> ${after.toFixed(1)}`),
      givesPath(t),
    ];
  },
};
