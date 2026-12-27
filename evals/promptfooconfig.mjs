import { execFileSync } from 'node:child_process';
const tasks = JSON.parse(execFileSync('python3', ['-c', 'import json,tasks;print(json.dumps(tasks.TASKS))'], { cwd: import.meta.dirname, encoding: 'utf8' }));
const only = process.env.EVAL_TASKS?.split(','), arms = process.env.EVAL_ARMS?.split(',');
const ARMS = [['claude', 'none', 'Claude Code'], ['claude', 'sam', 'Claude Code + Sam'], ['claude', 'hyperframes', 'Claude Code + HyperFrames'], ['claude', 'remotion', 'Claude Code + Remotion'], ['codex', 'none', 'Codex'], ['codex', 'sam', 'Codex + Sam'], ['codex', 'hyperframes', 'Codex + HyperFrames']];
export default {
  description: 'Video editing: coding agents with and without Sam',
  prompts: [`{{brief}}

Work in the current folder and save the finished video there as out.mp4 (H.264, yuv420p, AAC if it has sound). Nobody can answer questions, so decide for yourself and finish the job. This computer has ffmpeg (built without the drawtext, ass and subtitles filters), whisper-cli (speech model at $WHISPER_MODEL), Python 3 with Pillow, NumPy, SciPy and OpenCV, and Node. Do not install anything. You have 10 minutes.`],
  providers: ARMS.filter(([a, k]) => !arms || arms.includes(`${a}-${k}`)).map(([agent, kit, label]) => ({ id: 'file://providers/agent.mjs', label, config: { agent, kit } })),
  defaultTest: { assert: [{ type: 'python', value: 'file://graders/assert.py' }] },
  tests: tasks.filter((t) => !only || only.some((o) => t.id.startsWith(o))).map((t) => ({ description: `${t.style}: ${t.edit}`, vars: { task: t.id, brief: t.brief }, metadata: { style: t.style } })),
};
