#!/usr/bin/env node
/**
 * Sam: a local video-editing MCP server.
 *
 * - Skills: the editing playbooks in ../skills are served with the MCP Skills
 *   extension (skills/list, skills/get, resources/read on skill:// URIs).
 * - Tools: transcribe, cut, look at frames, render and export, all on this computer.
 * - Tasks: long tools answer with an MCP task (io.modelcontextprotocol/tasks)
 *   when the client supports it, so a render never blocks the conversation.
 */
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { loadSkills } from '@modelcontextprotocol/server/ext/skills/node';
import { abortJobs, attachTasks } from './tasks.js';
import { registerSkillTool } from './skill-tool.js';
import { registerTools } from './tools.js';

const VERSION = '0.1.0';
const here = dirname(fileURLToPath(import.meta.url));
const SKILLS_DIR = process.env.SAM_SKILLS ?? join(here, '..', 'skills');

const INSTRUCTIONS = `Sam edits video on this computer. Start with the "sam" skill: it says which other skill fits the job.
If your client does not list Sam's skills, read them with the read_skill tool.
Show a first version quickly and change what the person says; do not polish in a loop before showing anything.
Keep each video's project folder (new_project) and its source clips with every finished render.
transcribe, cut_video, check_composition, render_composition and export_for can run for minutes: they answer with a task.`;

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

serveStdio(async () => {
  const mcp = new McpServer({ name: 'sam', version: VERSION }, { instructions: INSTRUCTIONS });
  skills.attach(mcp);
  attachTasks(mcp);
  registerTools(mcp);
  await registerSkillTool(mcp, SKILLS_DIR);
  return mcp;
});
