export type YtTarget = { kind: 'video'; id: string; list?: string; start?: number } | { kind: 'list'; list: string } | { kind: 'search'; q: string };
const secs = (t: string | null) => { if (!t) return undefined; if (/^\d+s?$/.test(t)) return parseInt(t); const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(t); return m ? (+(m[1] ?? 0)) * 3600 + (+(m[2] ?? 0)) * 60 + +(m[3] ?? 0) || undefined : undefined; };
/** A pasted link becomes a video or playlist; anything else is a search. */
export function parseYouTube(input: string): YtTarget {
  const s = input.trim(); const ID = /^[\w-]{11}$/;
  try {
    const u = new URL(/^https?:/i.test(s) ? s : `https://${s}`); const h = u.hostname.replace(/^(www|m|music)\./, '');
    if (h === 'youtu.be' || h === 'youtube.com' || h === 'youtube-nocookie.com') {
      const p = u.pathname.split('/').filter(Boolean); const list = u.searchParams.get('list') ?? undefined;
      const id = h === 'youtu.be' ? p[0] : p[0] === 'watch' ? u.searchParams.get('v') : ['shorts', 'embed', 'live', 'v'].includes(p[0]) ? p[1] : null;
      if (id && ID.test(id)) return { kind: 'video', id, list, start: secs(u.searchParams.get('t') ?? u.searchParams.get('start')) };
      if (list) return { kind: 'list', list };
      const q = u.searchParams.get('search_query'); if (q) return { kind: 'search', q };
    }
  } catch { /* not a link */ }
  return { kind: 'search', q: s };
}
export function ytUrl(t: YtTarget, player = true): string {
  const q = new URLSearchParams();
  if (t.kind === 'search') { q.set('search_query', t.q); return `https://www.youtube.com/results?${q}`; }
  if (t.kind === 'list') { if (!player) return `https://www.youtube.com/playlist?list=${encodeURIComponent(t.list)}`; q.set('list', t.list); q.set('autoplay', '1'); return `https://www.youtube.com/embed/videoseries?${q}`; }
  if (t.list) q.set('list', t.list);
  if (player) { q.set('autoplay', '1'); if (t.start) q.set('start', String(t.start)); return `https://www.youtube.com/embed/${t.id}?${q}`; }
  q.set('v', t.id); if (t.start) q.set('t', String(t.start)); return `https://www.youtube.com/watch?${q}`;
}
