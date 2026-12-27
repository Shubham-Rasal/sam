// node scripts/new-subject.mjs <id> "<Name>" [--from <finished subject>]
// Clones a subject: same shot grammar, same sound design, TODOs where the story goes. Files are copy-on-write, so it costs no disk on APFS.
import { constants, existsSync } from "node:fs";
import { copyFile, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { EXAMPLE } from "./lib.mjs";
const [id, name] = process.argv.slice(2), from = process.argv.includes("--from") ? process.argv[process.argv.indexOf("--from") + 1] : EXAMPLE;
if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id ?? "") || !name || name.startsWith("--")) { console.error('usage: npm run new -- <kebab-id> "<Full Name>" [--from <subject>]'); process.exit(1); }
if (existsSync(`src/subjects/${id}.ts`)) { console.error(`src/subjects/${id}.ts already exists`); process.exit(1); }

// Windows line endings (a git checkout or an editor there adds them) would hide the preflight block from the match below.
let ts = (await readFile(`src/subjects/${from}.ts`, "utf8")).replaceAll("\r\n", "\n");
const srcName = ts.match(/^  name: "([^"]+)"/m)[1], q = JSON.stringify;
ts = ts.replace(/^  id: "[^"]+"/m, `  id: ${q(id)}`).replace(/^  name: "[^"]+"/m, `  name: ${q(name)}`);
// blank the editorial gate: `npm run check` stays red until a human has answered it
ts = ts.replace(/(  preflight: \{)([\s\S]*?)(\n  \},\n)/, (_, a, body, z) => a + body.replace(/^(\s+(?:knownFace|stakes|tension|paradox|contrarian|curiosityGap|slipperySlide|what|how): )"(?:[^"\\]|\\.)*"/gm, '$1"TODO"') + z);
await writeFile(`src/subjects/${id}.ts`, ts);
await copyFile(`src/subjects/${from}.assets.json`, `src/subjects/${id}.assets.json`);
await writeFile(`src/subjects/${id}.words.json`, await readFile(`src/subjects/${from}.words.json`));

const clone = async (a, b) => { await mkdir(b, { recursive: true }); for (const e of await readdir(a, { withFileTypes: true })) { if (e.isDirectory()) await clone(`${a}/${e.name}`, `${b}/${e.name}`); else if (!/^(vo|quote|signoff|mix)[^/]*\.(mp3|wav)$/.test(e.name) && !a.endsWith("stems")) await copyFile(`${a}/${e.name}`, `${b}/${e.name}`, constants.COPYFILE_FICLONE); } };
if (existsSync(`public/subjects/${from}`)) await clone(`public/subjects/${from}`, `public/subjects/${id}`);

const camel = id.replace(/(^|-)(\w)/g, (_, d, c) => (d || !_.startsWith("-")) && !d ? c : c.toUpperCase()).replace(/^\w/, (c) => c.toLowerCase()), v = /^\d/.test(camel) ? `s${camel}` : camel;
let reg = await readFile("src/subjects/index.ts", "utf8");
reg = reg.replace("// new-subject:imports", `import ${v} from "./${id}.ts";\nimport ${v}Words from "./${id}.words.json";\n// new-subject:imports`).replace("  // new-subject:entries", `  { subject: ${v}, words: ${v}Words },\n  // new-subject:entries`);
await writeFile("src/subjects/index.ts", reg);
const left = ts.split("\n").map((l, i) => [i + 1, l]).filter(([, l]) => srcName.toLowerCase().split(/\s+/).some((t) => l.toLowerCase().includes(t)));
console.log(`Created src/subjects/${id}.ts (from ${from}).\nLines that still talk about ${srcName}: ${left.map(([n]) => n).join(", ")}\n
Next:
  1. src/subjects/${id}.ts          answer preflight, rewrite segments, point shot cues at your new phrases
  2. src/subjects/${id}.assets.json swap the photos and clips, then: npm run assets -- ${id}
  3. npm run voice -- ${id} --draft  free scratch read to time the cut (drop --draft for ElevenLabs)
  4. npm run audio -- ${id} && npm run check -- ${id} && npm run stills -- ${id}
  5. npm run render -- ${id}`);
