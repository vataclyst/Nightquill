import { SECTIONS, type Project, type Section, type TreeNode } from './types';
export const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, '0')).join('');
export function newProject(title: string, author = ''): Project {
  return {
    format: 'nightquill', version: 1, title, author, created: new Date().toISOString(),
    goals: { session: 1000, project: 80000 },
    root: SECTIONS.map((s) => ({ id: s.id, type: 'folder', title: s.title, children: [] })),
    tasks: [], authorship: {},
  };
}
export function* walk(nodes: TreeNode[], parent: TreeNode | null = null, depth = 0): Generator<{ node: TreeNode; parent: TreeNode | null; depth: number }> {
  for (const node of nodes) { yield { node, parent, depth }; if (node.children) yield* walk(node.children, node, depth + 1); }
}
export const find = (p: Project, id: string) => { for (const x of walk(p.root)) if (x.node.id === id) return x; return null; };
export const docsIn = (n: TreeNode): TreeNode[] => (n.type === 'doc' ? [n] : [...walk(n.children ?? [])].filter((x) => x.node.type === 'doc').map((x) => x.node));
export function sectionOf(p: Project, id: string): Section | null {
  for (const r of p.root) { if (r.id === id) return r.id as Section; for (const x of walk(r.children ?? [])) if (x.node.id === id) return r.id as Section; }
  return null;
}
export const isRoot = (p: Project, id: string) => p.root.some((r) => r.id === id);
export const contains = (n: TreeNode, id: string): boolean => n.id === id || (n.children ?? []).some((c) => contains(c, id));
/** Move a node. Returns false (and changes nothing) for moves that make no sense. */
export function move(p: Project, id: string, targetId: string, where: 'before' | 'after' | 'inside'): boolean {
  if (id === targetId || isRoot(p, id)) return false;
  const src = find(p, id), dst = find(p, targetId);
  if (!src || !dst || contains(src.node, targetId)) return false;
  if (where !== 'inside' && !dst.parent) return false;
  if (where === 'inside' && dst.node.type !== 'folder') return false;
  src.parent!.children!.splice(src.parent!.children!.indexOf(src.node), 1);
  if (where === 'inside') dst.node.children!.push(src.node);
  else { const c = dst.parent!.children!; c.splice(c.indexOf(dst.node) + (where === 'after' ? 1 : 0), 0, src.node); }
  return true;
}
export function remove(p: Project, id: string): TreeNode | null {
  const x = find(p, id);
  if (!x || !x.parent) return null;
  x.parent.children!.splice(x.parent.children!.indexOf(x.node), 1);
  return x.node;
}
export const byTitle = (p: Project, title: string) => {
  const t = title.trim().toLowerCase(); let trash: TreeNode | null = null;
  for (const r of p.root) for (const x of walk(r.children ?? [])) if (x.node.type === 'doc' && x.node.title.trim().toLowerCase() === t) { if (r.id === 'trash') trash = x.node; else return x.node; }
  return trash;
};
