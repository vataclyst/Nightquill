export type Section = 'manuscript' | 'characters' | 'locations' | 'lore' | 'research' | 'trash';
export const SECTIONS: { id: Section; title: string; dir: string; singular: string }[] = [
  { id: 'manuscript', title: 'Manuscript', dir: 'Manuscript', singular: 'Scene' },
  { id: 'characters', title: 'Characters', dir: 'Characters', singular: 'Character' },
  { id: 'locations', title: 'Locations', dir: 'Locations', singular: 'Location' },
  { id: 'lore', title: 'Lore & Magic', dir: 'Lore', singular: 'Lore entry' },
  { id: 'research', title: 'Research', dir: 'Research', singular: 'Note' },
  { id: 'trash', title: 'Trash', dir: 'Trash', singular: 'Item' },
];
export interface TreeNode {
  id: string;
  type: 'folder' | 'doc';
  title: string;
  children?: TreeNode[];
  file?: string;
  synopsis?: string;
  status?: string;
  goal?: number;
  collapsed?: boolean;
}
export interface Task { id: string; text: string; done: boolean; depth: number; docId: string | null }
export interface AiRange { from: number; to: number; text: string }
export interface Project {
  format: 'nightquill';
  version: 1;
  title: string;
  author: string;
  created: string;
  goals: { session: number; project: number };
  root: TreeNode[]; // one folder per section; node.id === section id
  tasks: Task[];
  authorship: Record<string, AiRange[]>;
  lastOpen?: string;
  /** The page each section's new pages are copied from. */
  defaults?: Partial<Record<Section, string>>;
}
export interface OpenedProject { dir: string; project: Project; docs: Record<string, string>; warnings: string[] }
export interface SnapshotInfo { id: string; time: string; reason: string; docs: number }

export type Pos = 'noun' | 'verb' | 'adj' | 'adv';
export interface Sense { gloss: string; examples: string[]; synonyms: string[]; related: string[]; antonyms: string[] }
export interface DictEntry { pos: Pos; lemma: string; form: string | null; senses: Sense[] }

export interface Settings {
  theme: string;
  font: string; fontSize: number; lineHeight: number; paraSpacing: number;
  pageAlign: 'left' | 'center' | 'full'; pageWidth: number; marginLeft: number; marginRight: number;
  focus: 'off' | 'sentence' | 'paragraph';
  typewriter: boolean; sounds: boolean; soundVolume: number;
  autoHide: boolean; hideBinder: boolean;
  markdownMarks: 'near' | 'always';
  pos: { adj: boolean; verb: boolean; noun: boolean; adv: boolean; conj: boolean };
  style: { passive: boolean; filler: boolean; cliche: boolean; repeat: boolean };
  dictTrigger: 'hover' | 'alt' | 'click' | 'off'; dictDelay: number;
  /** Light up the names of characters, locations and lore in the text. */
  names: boolean;
  spellcheck: boolean; showAuthorship: boolean;
  binderOpen: boolean; binderWidth: number; sideTab: 'binder' | 'files' | 'plugins';
  /** Folder shown in the Files tab; empty means the one holding the project. Only the main process sets it. */
  filesRoot: string; inspectorOpen: boolean;
  backupMinutes: number;
  plugins: Record<string, boolean>;
  ai: { enabled: boolean; provider: 'ollama' | 'anthropic' | 'openai'; url: string; model: string; hasKey: boolean };
  recent: string[];
}
export const DEFAULTS: Settings = {
  theme: 'charcoal', font: 'iA Writer Duo', fontSize: 19, lineHeight: 1.7, paraSpacing: 0.4,
  pageAlign: 'center', pageWidth: 760, marginLeft: 80, marginRight: 80,
  focus: 'off', typewriter: false, sounds: false, soundVolume: 0.4,
  autoHide: true, hideBinder: false, markdownMarks: 'near',
  pos: { adj: false, verb: false, noun: false, adv: false, conj: false },
  style: { passive: false, filler: false, cliche: false, repeat: false },
  dictTrigger: 'hover', dictDelay: 650, names: true, spellcheck: true, showAuthorship: true,
  binderOpen: true, binderWidth: 260, sideTab: 'binder', filesRoot: '', inspectorOpen: false, backupMinutes: 10,
  plugins: {}, ai: { enabled: false, provider: 'ollama', url: 'http://localhost:11434', model: 'llama3.2', hasKey: false },
  recent: [],
};
export interface PluginInfo {
  id: string; name: string; version: string; description: string; author: string;
  dir: string; main?: string; code?: string; css?: string; error?: string;
  themes: { id: string; name: string; vars: Record<string, string> }[];
}
export type PluginKind = 'command' | 'synonyms' | 'theme';
export interface FileEntry { name: string; path: string; kind: 'folder' | 'project' | 'doc' }
export interface ExportItem { title: string; level: number; text: string; heading: boolean }
export interface ExportOptions {
  title: string; author: string; format: 'docx' | 'pdf' | 'epub' | 'txt' | 'md';
  items: ExportItem[]; stripNotes: boolean; titlePage: boolean; font: string;
}
/** What the floating task window is told about the project. */
export interface TaskView {
  project: string | null;
  docs: { id: string; title: string }[];
  current: string | null;
  tasks: Task[];
  manuscript: { docId: string; title: string; items: { line: number; text: string; done: boolean; depth: number }[] }[];
}
