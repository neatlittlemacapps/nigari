// Asserts that the server allows exactly the timeline scales the interface can
// draw (src/timelineScale.ts, spec 036 R4).
//
//   node scripts/check-timelinescale.mjs
//
// The names are written twice. Were they to differ, a menu would offer a scale
// whose save is refused, or an agent could store one that no timeline draws.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const names = (file, list) => {
  const body = list.exec(readFileSync(join(web, file), 'utf8'))?.[1];
  const found = [...(body ?? '').matchAll(/["'](\w+)["']/g)].map((m) => m[1]);
  if (!found.length) {
    console.error(`  timeline scales: no list found in ${file}`);
    process.exit(1);
  }
  return found.join(', ');
};

const server = names('../server/viewscale.go', /var timelineScales = \[\]string\{([^}]*)\}/);
const browser = names('src/timelineScale.ts', /TIMELINE_SCALES = \[([^\]]*)\]/);
if (server !== browser) {
  console.error(`  timeline scales differ: the server allows ${server}; the interface has ${browser}`);
  process.exit(1);
}
console.log(`  timeline scales: ${server}, the same on both sides`);
