import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as fs from 'node:fs'; import * as os from 'node:os'; import * as path from 'node:path';
import { inside, listDir } from '../../src/main/files';
import { createPlugin } from '../../src/main/plugin-templates';
import { scanPlugins } from '../../src/main/plugins';

let tmp = ''; const put = (rel: string, t = '') => { const f = path.join(tmp, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
beforeEach(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nq-files-')); });
afterEach(() => { fs.rmSync(tmp, { recursive: true, force: true }); });

describe('files tab', () => {
  it('lists folders, projects and readable documents only, in order', () => {
    put('Novel/project.json', '{}'); put('Letters/a.txt'); put('Chapter 10.md'); put('Chapter 2.md'); put('photo.jpg'); put('.backups/x.md'); put('~$draft.docx'); put('draft.docx');
    expect(listDir(tmp).map((e) => [e.name, e.kind])).toEqual([['Letters', 'folder'], ['Novel', 'project'], ['Chapter 2.md', 'doc'], ['Chapter 10.md', 'doc'], ['draft.docx', 'doc']]);
  });
  it('keeps to the folder shown', () => {
    put('in/a.md'); put('inner/b.md'); const r = path.join(tmp, 'in');
    expect(inside(r, r)).toBe(true); expect(inside(r, path.join(r, 'a.md'))).toBe(true); expect(inside(r, path.join(r, '..', 'inner', 'b.md'))).toBe(false); expect(inside(r, tmp)).toBe(false); expect(inside(r, path.join(r, 'missing.md'))).toBe(false);
    fs.symlinkSync(path.join(tmp, 'inner'), path.join(r, 'link'), 'junction'); expect(inside(r, path.join(r, 'link', 'b.md'))).toBe(false); expect(listDir(r).map((e) => e.name)).toEqual(['a.md']);
  });
});
describe('plugin templates', () => {
  it('makes plugins that load, without reusing a name', () => {
    for (const k of ['synonyms', 'command', 'theme'] as const) createPlugin(tmp, ['curly-quotes'], 'Curly Quotes!', k); createPlugin(tmp, [], '../\u00e9vil', 'command');
    const found = scanPlugins([tmp]); expect(found.map((p) => p.id).sort()).toEqual(['curly-quotes-2', 'curly-quotes-3', 'curly-quotes-4', 'e-vil']); expect(found.every((p) => !p.error && (p.code || p.themes.length))).toBe(true);
    expect(fs.readdirSync(path.dirname(tmp)).includes('vil')).toBe(false); expect(() => createPlugin(tmp, [], 'x', 'nope' as any)).toThrow();
  });
});
