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
// Icon: a pixel-art orange cat, drawn here so there is no binary to keep in the source. One letter per pixel, scaled up with hard edges.
const CAT = [
  '................',
  '.kk..........kk.',
  '.kok........kok.',
  '.kook......kook.',
  '.kopok....kopok.',
  '.kooookkkkooook.',
  '.kooooddddooook.',
  'kooooooddooooook',
  'koogkooooookgook',
  'koogkooooookgook',
  'kddoollppllooddk',
  'kooolklkklkloook',
  'kddoolkllklooddk',
  '.kooolllllloook.',
  '..kkooooooookk..',
  '....kkkkkkkk....',
];
const PAINT = { k: [58, 30, 16], o: [242, 140, 40], d: [196, 96, 24], l: [255, 222, 176], p: [240, 130, 140], g: [140, 226, 110] };
if (CAT.length !== 16 || CAT.some((r) => r.length !== 16)) throw new Error('The cat must be 16 by 16');
const N = 512; const px = Buffer.alloc(N * (N * 4 + 1));
for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const c = PAINT[CAT[(y * 16 / N) | 0][(x * 16 / N) | 0]]; if (!c) continue; const o = y * (N * 4 + 1) + 1 + x * 4; px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; px[o + 3] = 255; }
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
