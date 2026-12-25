import * as esbuild from 'esbuild'; import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib';
fs.rmSync('dist', { recursive: true, force: true }); fs.mkdirSync('dist/fonts', { recursive: true });
const base = { bundle: true, minify: true, sourcemap: false, logLevel: 'warning', legalComments: 'none' };
// Fonts: Latin subsets of each bundled family, plus italics and bold where the family has them.
const FONTS = { 'ia-writer-duo': 'iA Writer Duo', 'ia-writer-mono': 'iA Writer Mono', 'ia-writer-quattro': 'iA Writer Quattro', literata: 'Literata', 'eb-garamond': 'EB Garamond', inter: 'Inter', 'courier-prime': 'Courier Prime', 'jetbrains-mono': 'JetBrains Mono', 'atkinson-hyperlegible': 'Atkinson Hyperlegible' };
let css = '';
for (const [id, name] of Object.entries(FONTS)) for (const sub of ['latin-ext', 'latin']) for (const w of [400, 700]) for (const st of ['normal', 'italic']) {
  const f = `${id}-${sub}-${w}-${st}.woff2`; const src = path.join('node_modules/@fontsource', id, 'files', f); if (!fs.existsSync(src)) continue;
  fs.copyFileSync(src, path.join('dist/fonts', f)); css += `@font-face{font-family:"${name}";font-weight:${w};font-style:${st};font-display:block;src:url(fonts/${f}) format("woff2")${sub === 'latin-ext' ? ';unicode-range:U+0100-02FF,U+1E00-1EFF,U+20A0-20C0' : ''}}\n`;
}
fs.writeFileSync('dist/fonts.css', css);
for (const f of ['index.html', 'tasks.html', 'youtube.html', 'app.css']) fs.copyFileSync(`src/renderer/${f}`, `dist/${f}`);
// Icon: a page of text with a lit cursor, drawn here so there is no binary to keep in the source.
const N = 512; const px = Buffer.alloc(N * (N * 4 + 1)); const box = (x, y, w, h, r, X, Y) => { const dx = Math.max(x + r - X, 0, X - (x + w - r)), dy = Math.max(y + r - Y, 0, Y - (y + h - r)); return Math.max(0, Math.min(1, r + 0.5 - Math.hypot(dx, dy))); };
const shapes = [[16, 16, 480, 480, 104, [30, 30, 30]], [120, 150, 272, 26, 13, [110, 110, 110]], [120, 214, 224, 26, 13, [110, 110, 110]], [120, 290, 120, 26, 13, [212, 212, 212]], [262, 254, 20, 104, 10, [224, 164, 88]]];
for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let c = [0, 0, 0], a = 0; for (const [sx, sy, w, h, r, col] of shapes) { const k = box(sx, sy, w, h, r, x + 0.5, y + 0.5); c = c.map((v, i) => v * (1 - k) + col[i] * k); a = Math.max(a, k); } const o = y * (N * 4 + 1) + 1 + x * 4; px[o] = c[0] / (a || 1); px[o + 1] = c[1] / (a || 1); px[o + 2] = c[2] / (a || 1); px[o + 3] = a * 255; }
const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]); const o = Buffer.alloc(b.length + 8); o.writeUInt32BE(d.length); b.copy(o, 4); o.writeUInt32BE(zlib.crc32(b), b.length + 4); return o; }; const hd = Buffer.alloc(13); hd.writeUInt32BE(N); hd.writeUInt32BE(N, 4); hd[8] = 8; hd[9] = 6;
fs.mkdirSync('assets', { recursive: true }); fs.writeFileSync('assets/icon.png', Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', hd), chunk('IDAT', zlib.deflateSync(px)), chunk('IEND', Buffer.alloc(0))])); fs.copyFileSync('assets/icon.png', 'dist/icon.png');
await Promise.all([
  esbuild.build({ ...base, entryPoints: ['src/main/main.ts'], outfile: 'dist/main.js', platform: 'node', format: 'cjs', target: 'node22', external: ['electron'] }),
  esbuild.build({ ...base, entryPoints: ['src/preload/preload.ts'], outfile: 'dist/preload.js', platform: 'node', format: 'cjs', external: ['electron'] }),
  esbuild.build({ ...base, entryPoints: ['src/renderer/app.ts', 'src/renderer/tasks.ts', 'src/renderer/youtube.ts'], outdir: 'dist', platform: 'browser', format: 'iife', target: 'chrome140' }),
]);

// Licences of everything that ships inside the app.
const pk = [...Object.keys(FONTS).map((f) => `@fontsource/${f}`), 'wordnet-db', ...['view', 'state', 'commands', 'search', 'autocomplete', 'language'].map((x) => `@codemirror/${x}`), 'wink-nlp', 'wink-eng-lite-web-model', 'compromise', 'docx', 'mammoth', 'turndown', 'jszip', 'd3-force'];
fs.writeFileSync('dist/THIRD-PARTY.txt', pk.map((p) => { const d = path.join('node_modules', p); const f = fs.readdirSync(d).find((x) => /^licen[cs]e/i.test(x)); return `===== ${p} =====\n${f ? fs.readFileSync(path.join(d, f), 'utf8') : JSON.parse(fs.readFileSync(path.join(d, 'package.json'))).license}\n`; }).join('\n'));
