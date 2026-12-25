import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type Simulation } from 'd3-force';
import type { Section, TreeNode } from '../shared/types';
import { SECTIONS } from '../shared/types';
import { move } from '../shared/tree';
import { tags, wikilinks } from '../shared/markdown';
import { $, add, h } from './dom';
import { addMenu } from './binder';
import { allDocs, isDefault, node, resolveLink, root, S, section, touchTree, wordsIn, wordsOf } from './state';

export const STATUS = ['', 'Idea', 'Outline', 'First draft', 'Revised', 'Done'];
let drag: string | null = null;
// ---------- corkboard ----------
export function drawBoard(open: (id: string) => void) {
  const el = $('#board'); const top = el.scrollTop; el.replaceChildren(); if (!S.project) return; const cur = node(S.current); const base: TreeNode = cur?.type === 'folder' ? cur : root('manuscript'); const groups: TreeNode[] = [];
  const visit = (n: TreeNode) => { groups.push(n); n.children!.filter((c) => c.type === 'folder').forEach(visit); }; visit(base); const isMs = section(base.id) === 'manuscript';
  for (const g of groups) {
    const cards = g.children!.filter((c) => c.type === 'doc'); if (!cards.length && g.children!.length && g !== base) { add(el, [h('h2', { class: 'bact' }, g.title)]); continue; } if (!cards.length && g === base && groups.length > 1) continue;
    const drop = (e: DragEvent, id: string, where: 'before' | 'after' | 'inside') => { e.preventDefault(); e.stopPropagation(); if (drag && move(S.project!, drag, id, where)) touchTree(); drag = null; };
    add(el, [h('section', { class: 'bgrp', 'data-group': g.id }, h('header', null, h('h3', null, g.title), h('span', null, `${cards.length} ${cards.length === 1 ? 'card' : 'cards'}${isMs ? ` \u00b7 ${wordsIn(g).toLocaleString()} words` : ''}`)),
      h('div', { class: 'cards', ondragover: (e: DragEvent) => { if (drag) e.preventDefault(); }, ondrop: (e: DragEvent) => drop(e, g.id, 'inside') },
        cards.map((c) => { const t = S.docs.get(c.id) ?? '';
          const side = (e: DragEvent): 'before' | 'after' => { const b = (e.currentTarget as HTMLElement).getBoundingClientRect(); return e.clientX < b.left + b.width / 2 ? 'before' : 'after'; };
          return h('article', { class: 'bcard', draggable: true, tabIndex: 0, 'data-id': c.id, ondragstart: (e: DragEvent) => { drag = c.id; e.dataTransfer!.setData('text/plain', c.title); }, ondragend: () => (drag = null), ondragover: (e: DragEvent) => { if (!drag || drag === c.id) return; e.preventDefault(); e.stopPropagation(); const x = e.currentTarget as HTMLElement; x.classList.remove('d-before', 'd-after'); x.classList.add(`d-${side(e)}`); }, ondragleave: (e: DragEvent) => (e.currentTarget as HTMLElement).classList.remove('d-before', 'd-after'), ondrop: (e: DragEvent) => drop(e, c.id, side(e)), ondblclick: (e: Event) => { if ((e.target as HTMLElement).tagName !== 'TEXTAREA') open(c.id); }, onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter' && e.target === e.currentTarget) open(c.id); } },
            h('button', { type: 'button', class: 'bt', onclick: () => open(c.id) }, c.title), h('textarea', { value: c.synopsis ?? '', placeholder: 'What happens here?', 'aria-label': `Synopsis of ${c.title}`, spellcheck: true, oninput: (e: Event) => { c.synopsis = (e.target as HTMLTextAreaElement).value; touchTree(true); } }),
            h('footer', null, h('select', { 'aria-label': `Status of ${c.title}`, value: c.status ?? '', onchange: (e: Event) => { c.status = (e.target as HTMLSelectElement).value; touchTree(); } }, STATUS.map((s) => h('option', { value: s, selected: (c.status ?? '') === s }, s || 'No status'))), h('span', null, `${wordsOf(c.id).toLocaleString()} words`)), tags(t).length ? h('div', { class: 'tags' }, tags(t).slice(0, 5).map((x) => h('span', null, `#${x}`))) : null); }),
        h('button', { type: 'button', class: 'badd', onclick: (e: MouseEvent) => addMenu(e.currentTarget as HTMLElement, g) }, '+ Add')))]);
  }
  el.scrollTop = top;
}

// ---------- relationship graph ----------
interface GN { id: string; title: string; sec: Section; x?: number; y?: number; fx?: number | null; fy?: number | null; deg: number }
let sim: Simulation<GN, any> | null = null; const place = new Map<string, { x: number; y: number }>(); const opt = { mentions: true, orphans: true, tag: '' }; let box = { x: -500, y: -350, w: 1000, h: 700 };
const SVG = 'http://www.w3.org/2000/svg'; const sv = (t: string, a: Record<string, any>) => { const e = document.createElementNS(SVG, t); for (const k in a) e.setAttribute(k, String(a[k])); return e; };
export function graphData(o = opt) {
  const docs = allDocs().filter((d) => !isDefault(d.id)).filter((d) => section(d.id) !== 'research' || wikilinks(S.docs.get(d.id) ?? '').length); const ids = new Set(docs.map((d) => d.id)); const edges = new Map<string, { source: string; target: string; kind: 'link' | 'mention'; n: number }>();
  const lore = docs.filter((d) => section(d.id) !== 'manuscript' && section(d.id) !== 'research' && d.title.length > 2);
  const put = (a: string, b: string, kind: 'link' | 'mention') => { if (a === b || !ids.has(b)) return; const k = [a, b].sort().join(); const e = edges.get(k); if (e) { e.n++; if (kind === 'link') e.kind = 'link'; } else edges.set(k, { source: a, target: b, kind, n: 1 }); };
  for (const d of docs) { const t = S.docs.get(d.id) ?? ''; for (const l of wikilinks(t)) { const n = resolveLink(l); if (n) put(d.id, n.id, 'link'); } if (o.mentions) for (const l of lore) if (new RegExp(`(?<![\\p{L}\\p{N}])${l.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu').test(t)) put(d.id, l.id, 'mention'); }
  let ns: GN[] = docs.map((d) => ({ id: d.id, title: d.title, sec: section(d.id)!, deg: 0 })); let es = [...edges.values()];
  if (o.tag) { const keep = new Set(docs.filter((d) => tags(S.docs.get(d.id) ?? '').includes(o.tag)).map((d) => d.id)); const near = new Set(keep); es = es.filter((e) => { if (keep.has(e.source) || keep.has(e.target)) { near.add(e.source); near.add(e.target); return true; } return false; }); ns = ns.filter((n) => near.has(n.id)); }
  for (const e of es) for (const n of ns) if (n.id === e.source || n.id === e.target) n.deg++;
  if (!o.orphans) ns = ns.filter((n) => n.deg); return { nodes: ns, edges: es };
}
export function stopGraph() { sim?.stop(); }
export function drawGraph(open: (id: string) => void) {
  sim?.stop(); const el = $('#graph'); el.replaceChildren(); if (!S.project) return; const { nodes, edges } = graphData(); const allTags = [...new Set(allDocs().flatMap((d) => tags(S.docs.get(d.id) ?? '')))].sort();
  const chk = (label: string, k: 'mentions' | 'orphans') => h('label', null, h('input', { type: 'checkbox', checked: opt[k], onchange: () => { opt[k] = !opt[k]; drawGraph(open); } }), label);
  add(el, [h('div', { class: 'gbar' }, SECTIONS.filter((s) => s.id !== 'trash').map((s) => h('span', { class: `gk g-${s.id}` }, s.title)), h('i'), chk('Include plain mentions', 'mentions'), chk('Show unconnected', 'orphans'), h('select', { 'aria-label': 'Filter by tag', onchange: (e: Event) => { opt.tag = (e.target as HTMLSelectElement).value; drawGraph(open); } }, h('option', { value: '' }, 'All tags'), allTags.map((t) => h('option', { value: t, selected: t === opt.tag }, `#${t}`))))]);
  if (!nodes.length) { add(el, [h('p', { class: 'empty' }, 'Nothing to connect yet. Link pages by typing [[ and a name.')]); return; }
  const svg = sv('svg', { viewBox: `${box.x} ${box.y} ${box.w} ${box.h}`, role: 'img', 'aria-label': 'Relationship graph' }) as SVGSVGElement; el.appendChild(svg);
  const fit = () => { const r = svg.getBoundingClientRect(); if (r.width) { const cx = box.x + box.w / 2, cy = box.y + box.h / 2; box.h = (box.w * r.height) / r.width; box.x = cx - box.w / 2; box.y = cy - box.h / 2; vb(); } }; const vb = () => svg.setAttribute('viewBox', `${box.x} ${box.y} ${box.w} ${box.h}`);
  nodes.forEach((n) => Object.assign(n, place.get(n.id) ?? {})); const ls = edges.map((e) => { const l = sv('line', { class: `ge ${e.kind}`, 'stroke-width': Math.min(4, 0.8 + e.n * 0.5) }); svg.appendChild(l); return l; });
  const by = new Map(nodes.map((n) => [n.id, n])); const linkEs = edges.map((e) => ({ ...e }));
  const gs = nodes.map((n) => {
    const r = 6 + Math.min(12, Math.sqrt(n.deg) * 3); const g = sv('g', { class: `gn g-${n.sec}`, tabindex: 0, role: 'button', 'aria-label': `${n.title}, ${n.deg} connections` }) as SVGGElement; g.append(sv('circle', { r })); const t = sv('text', { y: r + 13 }); t.textContent = n.title; g.append(t); svg.appendChild(g); let moved = false;
    const lit = (on: boolean) => { svg.classList.toggle('lit', on); edges.forEach((e, i) => { const hit = on && (e.source === n.id || e.target === n.id); ls[i].classList.toggle('hot', hit); if (hit) for (const x of [e.source, e.target]) gs[nodes.indexOf(by.get(x)!)]?.classList.add('hot'); }); if (!on) gs.forEach((x) => x.classList.remove('hot')); else g.classList.add('hot'); };
    g.onmouseenter = () => lit(true); g.onmouseleave = () => lit(false); g.onkeydown = (e) => { if (e.key === 'Enter') open(n.id); };
    g.onpointerdown = (e) => { e.stopPropagation(); g.setPointerCapture(e.pointerId); moved = false; const k = box.w / svg.getBoundingClientRect().width; const sx = e.clientX, sy = e.clientY, ox = n.x!, oy = n.y!; g.onpointermove = (m) => { if (Math.hypot(m.clientX - sx, m.clientY - sy) > 3 && !moved) { moved = true; sim!.alphaTarget(0.25).restart(); } if (moved) { n.fx = ox + (m.clientX - sx) * k; n.fy = oy + (m.clientY - sy) * k; } }; g.onpointerup = () => { g.onpointermove = null; g.onpointerup = null; sim!.alphaTarget(0); n.fx = n.fy = null; if (!moved) open(n.id); }; };
    return g;
  });
  const tick = () => { linkEs.forEach((e: any, i) => { ls[i].setAttribute('x1', e.source.x); ls[i].setAttribute('y1', e.source.y); ls[i].setAttribute('x2', e.target.x); ls[i].setAttribute('y2', e.target.y); }); nodes.forEach((n, i) => { gs[i].setAttribute('transform', `translate(${n.x},${n.y})`); place.set(n.id, { x: n.x!, y: n.y! }); }); };
  sim = forceSimulation(nodes).force('link', forceLink(linkEs).id((d: any) => d.id).distance(95).strength(0.5)).force('charge', forceManyBody().strength(-340)).force('x', forceX(0).strength(0.06)).force('y', forceY(0).strength(0.09)).force('c', forceCollide(46)).on('tick', tick); sim.stop(); for (let i = 0; i < 160; i++) sim.tick(); tick(); sim.alpha(0.05).restart();
  const xs = nodes.map((n) => n.x!), ys = nodes.map((n) => n.y!); const w = Math.max(520, Math.max(...xs) - Math.min(...xs) + 220), hh = Math.max(380, Math.max(...ys) - Math.min(...ys) + 160); const r = svg.getBoundingClientRect(); const s = Math.max(w, r.height ? (hh * r.width) / r.height : w, r.width * 0.8); box = { x: (Math.max(...xs) + Math.min(...xs)) / 2 - s / 2, y: (Math.max(...ys) + Math.min(...ys)) / 2 - hh / 2, w: s, h: hh }; fit();
  svg.onpointerdown = (e) => { svg.setPointerCapture(e.pointerId); const k = box.w / svg.getBoundingClientRect().width; let x = e.clientX, y = e.clientY; svg.onpointermove = (m) => { box.x -= (m.clientX - x) * k; box.y -= (m.clientY - y) * k; x = m.clientX; y = m.clientY; vb(); }; svg.onpointerup = () => { svg.onpointermove = null; }; };
  svg.onwheel = (e) => { e.preventDefault(); const f = e.deltaY > 0 ? 1.12 : 0.89; const r2 = svg.getBoundingClientRect(); const px = box.x + ((e.clientX - r2.left) / r2.width) * box.w, py = box.y + ((e.clientY - r2.top) / r2.height) * box.h; if (box.w * f < 150 || box.w * f > 8000) return; box = { x: px - (px - box.x) * f, y: py - (py - box.y) * f, w: box.w * f, h: box.h * f }; vb(); };
}
export const backlinks = (id: string) => { const me = node(id); return me ? allDocs().filter((d) => d.id !== id && wikilinks(S.docs.get(d.id) ?? '').some((l) => resolveLink(l)?.id === id)) : []; };
