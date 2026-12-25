import type { Project, TreeNode } from '../shared/types';
import { uid } from '../shared/tree';
/** A small original story that doubles as a tour of the app. */
export function fillSample(p: Project): Record<string, string> {
  const docs: Record<string, string> = {};
  const d = (title: string, text: string, synopsis = '', status = ''): TreeNode => { const id = uid(); docs[id] = text.trim() + '\n'; return { id, type: 'doc', title, synopsis, status }; };
  const f = (title: string, children: TreeNode[], synopsis = ''): TreeNode => ({ id: uid(), type: 'folder', title, children, synopsis });
  const sec = (id: string) => p.root.find((r) => r.id === id)!;
  sec('manuscript').children = [
    f('Act One', [
      f('The Lamp Goes Out', [
        d('Low water', `
[[Mara Vey]] slowly counted the steps of [[Harrow Light]] because the dark had teeth, and because counting was a thing her father had taught her. Two hundred and eleven. The lamp above her was **out**. It had never been out.

"You're late," said [[Oren Tull]], from somewhere near the top.

"The sea's late," Mara said. "Look at it."

He looked. The tide had gone out at noon and simply not come back. Beyond the harbour wall the seabed lay bare and glittering for miles, strewn with *wrecks* nobody had a name for.

* * *

She trimmed the wick by touch. Her hands were steady, which surprised her. The old brass was cold, and under the cold there was a hum, very faint, like a voice behind a door.

- [ ] Decide what the hum sounds like the second time
- [x] Give Oren a reason to be up here

#pov/mara #harrow
`, 'The tide goes out and stays out. Mara climbs to a dead lamp and finds Oren already there.', 'Revised'),
        d('What Oren kept', `
[[Oren Tull]] had carried the letter for nine years, and he did not intend to carry it down the stairs again.

"Your father wrote it," he said. "It was meant to be opened when the water left."

Mara turned the envelope over. The seal was a small blue eye, the mark of the [[Tidewrights]].[^seal]

"*When*," she said. "Not *if*."

[^seal]: The guild was dissolved forty years before Mara was born, which is the problem.

#pov/mara
`, 'Oren hands over a letter that was written for exactly this night.', 'First draft'),
      ], 'Mara learns the lamp and the sea are connected.'),
      f('Walking Out', [
        d('The first mile', `
They walked out past the last buoy before sunrise. It hung from its chain like a bell.

Nobody had told Mara that the sea floor would be beautiful. Weed lay combed in one direction, as if the water had left in a hurry and politely.

#pov/mara
`, 'Mara and Oren walk onto the seabed.', 'Outline'),
      ], 'The journey over the bare seabed.'),
    ]),
  ];
  sec('characters').children = [
    d('Mara Vey', `**Role:** Keeper of [[Harrow Light]]. Protagonist.

**Wants:** to be told the truth once, plainly.

**Fears:** that her father left on purpose.

Nineteen, left-handed, counts things when she is frightened. Raised in part by [[Oren Tull]]. #major`, 'Lightkeeper, nineteen, counts when frightened.'),
    d('Oren Tull', `**Role:** Retired pilot, family friend, bad liar.

Kept a letter from Mara's father for nine years. Once belonged to the [[Tidewrights]], which he admits only when cornered. #major`, 'Retired pilot with a secret and a letter.'),
  ];
  sec('locations').children = [d('Harrow Light', `A lighthouse of 211 steps on the last rock before open water. The lamp has burned without a break for three centuries.

Kept by [[Mara Vey]].`, 'The lighthouse at the edge of the map.')];
  sec('lore').children = [d('Tidewrights', `A guild that once *set* the tides, by agreement with something underneath.

**Rule:** every tide must be paid for. **Cost:** a memory, chosen by the sea.

Sigil: a small blue eye. Known member: [[Oren Tull]].`, 'The guild that bargained for the tides.')];
  sec('research').children = [d('Welcome to Nightquill', `# A short tour

Everything here is a plain Markdown file on your own disk. Edit it, break it, delete it.

- **Look a word up:** rest the pointer on any word. Click a synonym to swap it in.
- **Commands:** press Ctrl+P and type what you want.
- **See your grammar:** the *Grammar* menu in the toolbar colours adjectives, verbs, nouns, adverbs and conjunctions.
- **Focus:** Ctrl+Shift+F steps through sentence and paragraph focus. Ctrl+Shift+T keeps your line centred.
- **Link things:** type two square brackets. Rest the pointer on [[Mara Vey]] to preview her; Ctrl+click to open.
- **Whole book:** click a folder in the binder to read and edit everything inside it as one page.

- [ ] Try ticking this in the task window (Ctrl+Shift+K)

==Highlights==, ==in colours=={.blue}, <u>underlines</u> and [other fonts]{font="Courier Prime"} are all in the toolbar.

This line is centred. {.center}`, 'Start here.')];
  p.tasks = [{ id: uid(), text: 'Outline Act Two', done: false, depth: 0, docId: null }, { id: uid(), text: 'What does the sea want?', done: false, depth: 1, docId: null }];
  p.goals = { session: 500, project: 80000 };
  p.lastOpen = sec('manuscript').children![0].children![0].children![0].id;
  return docs;
}
