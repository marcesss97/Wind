// Setzt shell.html + CSS (styles.css zuerst, danach styles-*.css alphabetisch) + js/*.js (alphabetisch) zu einer Datei zusammen.
// Aufruf: node build.mjs [ziel]   (Standard: ../skitouren.html neben diesem Ordner)
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = dirname(fileURLToPath(import.meta.url));
const out = process.argv[2] || join(dir, '..', 'skitouren.html');
const js = readdirSync(join(dir, 'js')).filter((f) => f.endsWith('.js')).sort()
  .map((f) => `/* ── ${f} ── */\n` + readFileSync(join(dir, 'js', f), 'utf8').trimEnd()).join('\n\n');
// Basis (Tokens, Komponenten) zuerst, die Panel-Stile danach: gleiche Spezifität genügt zum Überschreiben
const css = ['styles.css', ...readdirSync(dir).filter((f) => /^styles-.*\.css$/.test(f)).sort()];
const html = readFileSync(join(dir, 'shell.html'), 'utf8')
  .replace('/*@@CSS@@*/', () => css.map((f) => readFileSync(join(dir, f), 'utf8').trimEnd()).join('\n\n'))
  .replace('/*@@JS@@*/', () => js);
writeFileSync(out, html);
console.log(`${out}: ${(html.length / 1024).toFixed(0)} KB, ${html.split('\n').length} Zeilen`);
