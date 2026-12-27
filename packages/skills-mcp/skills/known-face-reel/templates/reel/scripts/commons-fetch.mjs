// Resolve one Wikimedia Commons file -> download a scaled copy + return licence metadata.
import { writeFile } from "node:fs/promises";
const UA = { headers: { "User-Agent": "known-face-reel-template/1.0" } };
const strip = (s = "") => s.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
export async function commonsFile(title, width, out) {
  const url = "https://commons.wikimedia.org/w/api.php?" + new URLSearchParams({ action: "query", titles: "File:" + title, prop: "imageinfo", iiprop: "url|size|extmetadata", iiurlwidth: String(width), format: "json" });
  for (let k = 0; k < 8; k++) {
    try {
      const d = JSON.parse(await (await fetch(url, UA)).text());
      const i = Object.values(d.query.pages)[0].imageinfo?.[0];
      if (!i) throw Object.assign(new Error("missing " + title), { permanent: true });
      const r = await fetch(i.thumburl ?? i.url, UA);
      if (!r.ok) throw new Error("HTTP " + r.status);
      await writeFile(out, Buffer.from(await r.arrayBuffer()));
      const m = i.extmetadata;
      return { page: i.descriptionurl, author: strip(m.Artist?.value) || "unknown", licence: m.LicenseShortName?.value ?? "?", licenceUrl: m.LicenseUrl?.value ?? "" };
    } catch (e) {
      if (k === 7 || e.permanent) throw e;
      await new Promise((r) => setTimeout(r, 3000 * (k + 1)));
    }
  }
}
