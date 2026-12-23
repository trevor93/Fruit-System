// Copies the pieces this app uses out of the Naim design system (the founder's "Naim design system" artifact) into
// apps/web/src/naim: the Soko theme's tokens, the styles of the parts below, and the few showpieces as a module.
//   node scripts/naim-design.mjs <folder with the system's project/ files>
// Only what is named here is copied: this repository is public and the rest of the system is not.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';
import postcss from 'postcss';

const from = process.argv[2];
const to = 'apps/web/src/naim';
const SHOW = ['GoldLeaf', 'VoiceOrb', 'RouteTrack'];
const STYLES = /^nm-(display|num|icon|sr|on|tone-\w+|disc(-lg)?|btn(-(touch|hero|block|primary|outline|ghost|soft|danger|danger-soft))?|iconbtn(-touch)?|chips?|keypad|key|pin-dots|shake|card|kpi|kpi-lamp|list|badge|avatar|switch|thumb|stepper|toast|empty|empty-title|hint|input|input-touch|skel|stamp|tab-pill|names|loss|bars(-\w+)?|grid|leaf|orb(-\w+)?|ride(-\w+)?|lit|bd|bd-(body|cv|contour))$/;

const src = readFileSync(join(from, 'components/bundle.js'), 'utf8');
const names = [...src.matchAll(/^(?:async )?function ([A-Z]\w+)/gm)].map((m) => m[1]);
const body = src
  .slice(src.indexOf("'use strict';") + 13, src.lastIndexOf('window.Naim'))
  .replace('const React = window.React', 'const React = ReactNs')
  .replace(/window\.ReactDOM/g, 'ReactDomNs')
  .replace(/= forwardRef\(/g, '= /* @__PURE__ */ forwardRef(')
  .replace(/= \(\(\) => \{/g, '= /* @__PURE__ */ (() => {');
mkdirSync(to, { recursive: true });
const out = await build({
  stdin: { contents: `import * as ReactNs from 'react';\nimport * as ReactDomNs from 'react-dom';\n${body}\nexport { ${SHOW.filter((n) => names.includes(n)).join(', ')} };`, resolveDir: process.cwd() },
  bundle: true, format: 'esm', external: ['react', 'react-dom'], treeShaking: true, write: false, target: 'es2020', charset: 'utf8', ignoreAnnotations: false,
});
writeFileSync(join(to, 'show.js'), `// Showpieces from the Naim design system, copied by scripts/naim-design.mjs. Do not edit here.\n/* eslint-disable */\n${out.outputFiles[0].text}`);

const root = postcss.parse(readFileSync(join(from, 'components/bundle.css'), 'utf8'));
const wanted = (sel) => { const c = [...sel.matchAll(/\.(nm-[\w-]+)/g)].map((m) => m[1]); return c.length > 0 && c.every((x) => STYLES.test(x)); };
root.walkRules((r) => {
  if (r.parent?.type === 'atrule' && /keyframes/.test(r.parent.name)) return;
  if (r.selector.startsWith(':root') && !/data-theme/.test(r.selector)) return;
  const keep = r.selectors.filter((s) => wanted(s));
  if (keep.length) r.selectors = keep; else r.remove();
});
root.walkComments((c) => c.remove());
root.walkAtRules((a) => { if (a.nodes && !a.nodes.length) a.remove(); });
const text = root.toString();
root.walkAtRules(/keyframes/, (a) => { if (!new RegExp(`\\b${a.params}\\b`).test(text.replaceAll(`@keyframes ${a.params}`, ''))) a.remove(); });

const t = JSON.parse(readFileSync(join(from, 'tokens.json'), 'utf8'));
const val = (x) => (typeof x.value === 'object' ? x.value.soko ?? x.value.dark : x.value);
const vars = (list) => list.map((x) => `--${x.name}: ${val(x)};`).join(' ');
const tokens = `:root { ${vars([...t.spacing.tokens, ...t.radius.tokens, ...t.size.tokens])} }\n:root { ${vars([...t.color.tokens, ...t.shadow.tokens])} --ease-emph: cubic-bezier(.2, 0, 0, 1); --ease-out: cubic-bezier(.05, .7, .1, 1); --ease-show: cubic-bezier(.16, 1, .3, 1); --dur-press: 120ms; --dur-state: 200ms; --dur-enter: 260ms; --display-axes: normal; --display-track: -.042em; --display-lead: .92; --display-weight: 700; --accent-0: var(--accent); --on-accent-0: var(--on-accent); }\n`;
writeFileSync(join(to, 'naim.css'), `/* Naim design system: the Soko theme and the parts this app uses. Copied by scripts/naim-design.mjs, do not edit here. */\n${tokens}${root.toString().replace(/\n{2,}/g, '\n')}\n`);
console.log('show.js', out.outputFiles[0].text.length, 'naim.css', readFileSync(join(to, 'naim.css'), 'utf8').length);
