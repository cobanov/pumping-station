/**
 * Downloads the CC0 originals listed in sources.ts into assets-src/ (gitignored).
 * Usage: node tools/textures/fetchCc0.ts
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { SOURCES } from './sources.ts';

const OUT = new URL('../../assets-src/', import.meta.url);
const HOST = 'dl.polyhaven.org';
const MAPS = { color: 'Diffuse', normal: 'nor_gl', rough: 'Rough', ao: 'AO' } as const;
const headers = { 'User-Agent': 'texture-fetch/1.0' };
const md5 = (b: Buffer) => createHash('md5').update(b).digest('hex');

let bytes = 0;
let fetched = 0;
await Promise.all(Object.keys(SOURCES).map(async (id) => {
  const info = await (await fetch(`https://api.polyhaven.com/files/${id}`, { headers })).json();
  mkdirSync(new URL(`${id}/`, OUT), { recursive: true });
  for (const [name, key] of Object.entries(MAPS)) {
    const file = info[key]['1k'].jpg as { url: string; md5: string };
    const to = new URL(`${id}/${name}.jpg`, OUT);
    if (existsSync(to) && md5(readFileSync(to)) === file.md5) continue;
    if (new URL(file.url).host !== HOST) throw new Error(`Unexpected host for ${id}: ${file.url}`);
    const r = await fetch(file.url, { headers });
    const data = Buffer.from(await r.arrayBuffer());
    if (!r.ok || md5(data) !== file.md5) throw new Error(`Bad download: ${file.url} (${r.status})`);
    writeFileSync(to, data);
    bytes += data.length;
    fetched++;
  }
}));
console.log(`${Object.keys(SOURCES).length} sets, ${fetched} files fetched, ${(bytes / 1e6).toFixed(1)} MB`);
