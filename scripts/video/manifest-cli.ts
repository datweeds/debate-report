// Video Studio, Phase 1 command line: snapshot an eligible debate, choose its statements, write
// the script and check it. Writes snapshot.json, selection.json, manifest.json and review.json
// to the output folder, for the voice and render steps.
//
//   jiti scripts/video/manifest-cli.ts <debate id> <out dir> [--seconds 210] [--first for|against]
//        [--voice bf_emma] [--no-ai] [--no-review]
import { mkdirSync, writeFileSync } from 'fs';
import { takeSnapshot } from '@/lib/video/snapshot';
import { selectStatements } from '@/lib/video/select';
import { writeScript } from '@/lib/video/script';
import { checkScript, meaningReview } from '@/lib/video/checks';
import { validateManifest } from '@/lib/video/manifest';
import { standing } from '@/lib/video/standing';

const args = process.argv.slice(2);
const flag = (n: string, d: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const [debateId, out] = args.filter((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'));
if (!debateId || !out) { console.error('usage: manifest-cli <debate id> <out dir> [options]'); process.exit(2); }

(async () => {
  const t0 = Date.now();
  mkdirSync(out, { recursive: true });
  const snap = await takeSnapshot(debateId);
  const targetSeconds = Number(flag('seconds', '210'));
  const sel = selectStatements(snap, { targetSeconds, firstSide: flag('first', 'for') === 'against' ? 'against' : 'for' });
  const { manifest, notes, ai } = await writeScript(snap, sel, { voice: flag('voice', 'bf_isabella'), targetSeconds, useAi: !args.includes('--no-ai') });
  validateManifest(manifest);
  const items = checkScript(manifest, snap, sel);
  if (!args.includes('--no-review') && manifest.settings.scriptBy === 'ai') {
    try { items.push(...await meaningReview(manifest, snap)); }
    catch (e) { notes.push(`Meaning review failed: ${(e as Error).message}`); }
  }
  writeFileSync(`${out}/snapshot.json`, JSON.stringify(snap, null, 2));
  writeFileSync(`${out}/selection.json`, JSON.stringify(sel, null, 2));
  writeFileSync(`${out}/manifest.json`, JSON.stringify(manifest, null, 2));
  writeFileSync(`${out}/standing.json`, JSON.stringify(standing(snap), null, 2));
  writeFileSync(`${out}/review.json`, JSON.stringify({ notes, ai, items }, null, 2));
  const words = manifest.scenes.flatMap(s => s.lines).reduce((n, l) => n + l.text.split(/\s+/).length, 0);
  console.log(JSON.stringify({ seconds: ((Date.now() - t0) / 1000).toFixed(1), scenes: manifest.scenes.length, words, scriptBy: manifest.settings.scriptBy, ai,
    blocking: items.filter(i => i.severity === 'blocking').length, advisory: items.filter(i => i.severity === 'advisory').length, notes }, null, 1));
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
