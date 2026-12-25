import { describe, expect, it } from 'vitest';
import { mentionFinder, type Named } from '../../src/shared/mentions';

const P: Named[] = [
  { id: 'v', title: 'Vico Rio', section: 'characters' }, { id: 'a', title: 'Ana Rio', section: 'characters' }, { id: 'w', title: 'Will', section: 'characters' }, { id: 'k', title: 'King Aldous', section: 'characters' },
  { id: 'l', title: 'Locsund Kingdom', section: 'locations' }, { id: 's', title: 'Locsund', section: 'locations' }, { id: 'm', title: 'tidebinding', section: 'lore' }, { id: 'o', title: "O'Dell's Rest", section: 'locations' }, { id: 'e', title: '\u00c9lan (city)', section: 'locations' },
];
const find = (t: string) => mentionFinder(P)(t).map((m) => [t.slice(m.from, m.to), m.pages.map((p) => p.id).join()]);

describe('names in the text', () => {
  it('finds whole titles, longest first, in any case when they have several words', () => {
    expect(find('At Locsund Kingdom, not Locsund.')).toEqual([['Locsund Kingdom', 'l'], ['Locsund', 's']]);
    expect(find('the locsund kingdom fell')).toEqual([['locsund kingdom', 'l']]);
  });
  it('knows characters by one name, and offers everyone who shares it', () => {
    expect(find("Vico's boat")).toEqual([['Vico', 'v']]); expect(find('the Rio family')).toEqual([['Rio', 'v,a']]); expect(find('Aldous was King.')).toEqual([['Aldous', 'k']]);
  });
  it('leaves ordinary words and parts of words alone', () => {
    expect(find('I will go. Willow waited. Kingdom come. Vicotown')).toEqual([]); expect(find('Will went.')).toEqual([['Will', 'w']]); expect(find('Tidebinding and tidebinding')).toEqual([['Tidebinding', 'm'], ['tidebinding', 'm']]);
  });
  it('copes with curly apostrophes, accents, symbols and no names at all', () => {
    expect(find('near O\u2019Dell\u2019s Rest')).toEqual([['O\u2019Dell\u2019s Rest', 'o']]); expect(find('\u00c9lan (city) lights')).toEqual([['\u00c9lan (city)', 'e']]); expect(mentionFinder([])('Will')).toEqual([]);
  });
});
