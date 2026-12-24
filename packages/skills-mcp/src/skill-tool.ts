/**
 * Skills for clients without the MCP Skills extension (most agents today): the same playbooks, read
 * through an ordinary tool. Returns the folder too, so templates can be used straight from disk.
 */
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';

export async function registerSkillTool(mcp: McpServer, dir: string): Promise<void> {
  const names = (await readdir(dir, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name);
  mcp.registerTool(
    'read_skill',
    {
      title: 'Read an editing skill',
      description:
        'Read one of Sam\'s editing playbooks. Only needed when your client does not list Sam\'s skills itself. Start with "sam".',
      inputSchema: z.object({ name: z.enum(names as [string, ...string[]]) }),
      annotations: { readOnlyHint: true },
    },
    async ({ name }) => {
      const root = join(dir, name);
      const files = (await readdir(root, { recursive: true, withFileTypes: true }))
        .filter((e) => e.isFile() && e.name !== 'SKILL.md')
        .map((e) => join(e.parentPath, e.name));
      const text = await readFile(join(root, 'SKILL.md'), 'utf-8');
      return {
        content: [{ type: 'text', text: files.length ? `${text}\n\nFiles that come with this skill:\n${files.join('\n')}` : text }],
      };
    },
  );
}
