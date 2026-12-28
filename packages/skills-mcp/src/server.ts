/**
 * Sam: a local video-editing MCP server.
 *
 * - Skills: the editing playbooks in ../skills are served with the MCP Skills
 *   extension (skills/list, skills/get, resources/read on skill:// URIs).
 * - Tools: transcribe, cut, look at frames, render and export, all on this computer.
 * - Tasks: long tools answer with an MCP task (io.modelcontextprotocol/tasks)
 *   when the client supports it, so a render never blocks the conversation.
 * - Views: show_storyboard draws an editable storyboard in the chat (MCP Apps, io.modelcontextprotocol/ui).
 */
import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { loadSkills } from '@modelcontextprotocol/server/ext/skills/node';
import { SKILLS_DIR } from './media.js';
import { registerFeedback } from './feedback.js';
import { abortJobs, attachTasks } from './tasks.js';
import { registerSkillTool } from './skill-tool.js';
import { registerStoryboard } from './storyboard.js';
import { registerTools } from './tools.js';
import { checkForUpdate, VERSION } from './update.js';

const INSTRUCTIONS = `Sam edits video on this computer. Start with the "sam" skill: it says which other skill fits the job.
If your client does not list Sam's skills, read them with the read_skill tool.
Use Sam's tools before writing your own ffmpeg or Python for the same job; they measure what you cannot hear or see:
- cut_video: cut pauses and mistakes, line up a separate phone or lav recording with the camera (it finds the offset), hold a picture whose brightness pumps, level the voice.
- add_music: music under a voice, at a measured level that people accept as quiet. make_score writes the music if there is none.
- export_for: a smaller copy, a size limit (max_mb), WhatsApp, or a platform.
- check_composition, view_frames and review_effects: look before you show. Read all of what a check reports; do not filter it.
When you hand over a file, always write its full absolute path (/Users/...), alone on its own line, not a relative one: people open it from there.
When the person asks for a storyboard, or a cut or film has real choices in it, show the plan with show_storyboard and wait for them.
Show a first version quickly and change what the person says; do not polish in a loop before showing anything.
Keep each video's project folder (new_project) and its source clips with every finished render.
transcribe, cut_video, check_composition, render_composition and export_for can run for minutes: they answer with a task.
When a Sam tool or skill let you down, finish the job, then offer once to send an anonymous note with send_feedback; it goes only if the person agrees.`;

const skills = await loadSkills(SKILLS_DIR, {
  strict: false,
  onWarning: (w) => process.stderr.write(`sam: skill warning ${w.path}: ${w.message}\n`),
});

// The agent's session ended: stop its encodes and renders instead of finishing them for nobody.
process.stdin.on('end', abortJobs);
for (const [signal, code] of [['SIGTERM', 143], ['SIGINT', 130], ['SIGHUP', 129]] as const) {
  process.once(signal, () => {
    abortJobs();
    setTimeout(() => process.exit(code), 300); // time to remove temporary folders
  });
}

checkForUpdate();

serveStdio(async () => {
  const mcp = new McpServer({ name: 'sam', version: VERSION }, { instructions: INSTRUCTIONS });
  skills.attach(mcp);
  attachTasks(mcp);
  registerTools(mcp);
  registerFeedback(mcp);
  registerStoryboard(mcp);
  await registerSkillTool(mcp, SKILLS_DIR);
  return mcp;
});
