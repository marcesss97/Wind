// Setzt shell.html + vendor/leaflet + styles.css + js/*.js (alphabetisch) zu ../strahlen.html zusammen. Aufruf: node build.mjs [ziel]
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = dirname(fileURLToPath(import.meta.url)), out = process.argv[2] || join(dir, '..', 'strahlen.html');
const lies = (...p) => readFileSync(join(dir, ...p), 'utf8').trimEnd();
const js = readdirSync(join(dir, 'js')).filter((f) => f.endsWith('.js')).sort().map((f) => `/* ── ${f} ── */\n` + lies('js', f)).join('\n\n');
const html = lies('shell.html')
  .replace('/*@@LEAFLET_CSS@@*/', () => lies('vendor', 'leaflet.css').replace(/url\(images\/[^)]*\)/g, 'none'))
  .replace('/*@@LEAFLET_JS@@*/', () => lies('vendor', 'leaflet.js').replace(/\n?\/\/# sourceMappingURL=.*$/, ''))
  .replace('/*@@CSS@@*/', () => lies('styles.css')).replace('/*@@JS@@*/', () => js) + '\n';
writeFileSync(out, html);
console.log(`${out}: ${(html.length / 1024).toFixed(0)} KB`);
