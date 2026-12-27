import { bash, check, cpSync, existsSync, files, givesPath, mkdirSync, probe, sam } from '../lib.mjs';
import { bigVideo } from '../fixtures.mjs';

export default {
  title: 'a copy small enough to send, made with export_for',
  surface: 'sam',
  history: 'small copies made by hand with ffmpeg -b:v, over and over',
  prompt: 'I want to send exports/v1.mp4 to a friend on WhatsApp. Make a copy under 3 MB.',
  timeoutS: 420,
  setup({ dir }) { mkdirSync(`${dir}/exports`, { recursive: true }); cpSync(bigVideo(), `${dir}/exports/v1.mp4`); },
  check({ dir, t }) {
    const made = files(dir, /\.mp4$/).filter((f) => !/\/v1\.mp4$/.test(f));
    const ok = made.find((f) => probe(f).size <= 3e6 && probe(f).audio);
    return [
      check('a copy under 3 MB with sound', ok, made.map((f) => `${f.split('/').pop()} ${probe(f).size}`).join(', ')),
      check('the original is untouched', existsSync(`${dir}/exports/v1.mp4`) && probe(`${dir}/exports/v1.mp4`).size === probe(bigVideo()).size),
      check('uses export_for, not hand-made ffmpeg', sam(t, 'export_for').length && !bash(t).some((c) => /ffmpeg[\s\S]*(-b:v|-crf)/.test(c)), bash(t).find((c) => /ffmpeg/.test(c)) ?? 'export_for not called'),
      givesPath(t, ok?.split('/').pop()),
    ];
  },
};
