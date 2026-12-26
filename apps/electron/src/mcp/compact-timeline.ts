/**
 * The timeline as an agent reads it. Every clip repeats its file's full path, which made a long edit too
 * big for one reply; here each file is named once and clips refer to it. One item per line.
 */
type Item = Record<string, unknown>;

/** Values an agent can take for granted, so they are left out. */
const DEFAULTS: Item = { mediaType: 'video', volume: 1, speed: 1, muted: false, locked: false, hidden: false };

export function compactTimeline(json: string): string {
  const { spec, ...rest } = JSON.parse(json) as { spec?: Item };
  if (!spec) return json;
  const files = new Map<string, string>();
  const shorten = (item: Item): Item => {
    const out: Item = {};
    for (const [key, value] of Object.entries(item)) {
      if (value === null || value === undefined || DEFAULTS[key] === value) continue;
      if (typeof value === 'string' && /^(videoPath|audioPath)$/.test(key)) {
        if (!files.has(value)) files.set(value, `file${files.size + 1}`);
        out.file = files.get(value);
      } else {
        out[key] = value;
      }
    }
    return out;
  };
  const lines: string[] = [];
  for (const [key, value] of Object.entries(spec)) {
    if (!Array.isArray(value)) {
      lines.push(`${JSON.stringify(key)}: ${JSON.stringify(value)}`);
    } else if (value.length > 0) {
      lines.push(`${JSON.stringify(key)}: [\n${value.map((v) => JSON.stringify(shorten(v as Item))).join(',\n')}\n]`);
    }
  }
  const names = Object.fromEntries([...files].map(([path, name]) => [name, path]));
  const extra = Object.entries(rest).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`);
  return `{\n${[`"files": ${JSON.stringify(names)}`, ...extra, ...lines].join(',\n')}\n}`;
}
