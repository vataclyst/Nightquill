export type StyleKind = 'passive' | 'filler' | 'cliche' | 'repeat';
export interface Hit { from: number; to: number; kind: StyleKind; note: string }

const IRREG = 'born|borne|beaten|become|begun|bent|bitten|blown|bought|bound|broken|brought|built|burnt|burst|cast|caught|chosen|cut|dealt|done|drawn|driven|drunk|eaten|fallen|fed|felt|flung|forbidden|forgiven|forgotten|fought|found|frozen|given|ground|grown|heard|held|hidden|hit|hung|hurt|kept|known|laid|led|left|lent|lit|lost|made|meant|met|mistaken|overcome|overthrown|paid|put|read|ridden|run|rung|said|seen|sent|set|sewn|shaken|shot|shown|shut|slain|sold|sought|spent|spoken|spread|spun|stolen|struck|strung|stuck|stung|sung|sunk|swept|sworn|swung|taken|taught|thrown|told|torn|trodden|understood|woken|won|worn|wound|woven|written|wrung';
const PASSIVE = new RegExp(`\\b(?:am|is|are|was|were|be|been|being|isn['\u2019]t|aren['\u2019]t|wasn['\u2019]t|weren['\u2019]t)\\s+(?:(?:not|never|always|just|also|then|\\w+ly)\\s+){0,2}(\\w{2,}ed|${IRREG})\\b`, 'gi');
const NOT_PARTICIPLE = new Set('red bed need seed feed speed weed bleed breed deed greed shed sled hundred indeed kindred sacred naked wicked rugged ragged crooked beloved aged tired excited bored interested scared worried pleased'.split(' '));
const FILLER = /\b(?:just|really|very|quite|rather|somewhat|actually|basically|literally|simply|totally|completely|definitely|certainly|probably|perhaps|suddenly|somehow|sort of|kind of|a bit|a little|in order to|began to|started to|seemed to|due to the fact that|at this point in time|needless to say|in fact|of course|that being said|for all intents and purposes)\b/gi;
export const CLICHES = `at the end of the day|avoid like the plague|a chill ran down|chill down (?:his|her|my|their) spine|sent shivers down|shiver down (?:his|her|my|their) spine|blood ran cold|heart skipped a beat|heart pounding in (?:his|her|my|their) chest|heart (?:hammered|pounded) in (?:his|her|my|their) chest|let out a breath (?:\\w+ ){1,4}(?:hadn['\u2019]t|didn['\u2019]t) (?:know|realize|realise)|breath (?:he|she|i|they) didn['\u2019]t (?:know|realize|realise)|dark and stormy night|dead as a doornail|quiet as a mouse|white as a (?:sheet|ghost)|pale as a ghost|cold as ice|light as a feather|fit as a fiddle|sharp as a (?:knife|tack)|blind as a bat|busy as a bee|strong as an ox|stubborn as a mule|clear as (?:day|crystal|mud)|black as night|thick as thieves|time stood still|time will tell|only time will tell|in the nick of time|calm before the storm|tip of the iceberg|needle in a haystack|last but not least|easier said than done|better late than never|the rest is history|when all is said and done|all walks of life|bated breath|bite the bullet|bull in a china shop|crack of dawn|cut to the chase|deafening silence|silence was deafening|deer in (?:the )?headlights|drop of a hat|every fiber of (?:his|her|my|their) being|few and far between|fish out of water|grin(?:ned|ning)? from ear to ear|happily ever after|in the blink of an eye|blink of an eye|knight in shining armou?r|leave no stone unturned|like a ton of bricks|little did (?:he|she|i|they) know|love at first sight|make ends meet|music to (?:his|her|my|their) ears|once upon a time|out of the frying pan|piece of cake|plain as day|raining cats and dogs|read between the lines|sands of time|scared to death|sea of faces|sigh of relief|skeletons? in the closet|sick and tired|slept like a (?:log|baby)|sleep like a (?:log|baby)|sparkling eyes|take the bull by the horns|tears streamed down|think outside the box|to die for|tried and true|ugly duckling|wait with bated breath|weak in the knees|what goes around comes around|worth its weight in gold|writing on the wall`;
const CLICHE = new RegExp(`\\b(?:${CLICHES})\\b`, 'gi');

export function checkLine(masked: string, on: { passive: boolean; filler: boolean; cliche: boolean }): Hit[] {
  const out: Hit[] = [];
  const run = (re: RegExp, kind: StyleKind, note: string, ok: (m: RegExpMatchArray) => boolean = () => true) => {
    for (const m of masked.matchAll(re)) if (ok(m)) out.push({ from: m.index!, to: m.index! + m[0].length, kind, note });
  };
  if (on.passive) run(PASSIVE, 'passive', 'Passive voice', (m) => !NOT_PARTICIPLE.has(m[1].toLowerCase()));
  if (on.filler) run(FILLER, 'filler', 'Filler — does the sentence need it?');
  if (on.cliche) run(CLICHE, 'cliche', 'Clich\u00e9');
  return out;
}

const STOP = new Set('about above after again against all almost along already also although always among another any anything are around because been before began behind being below between both came cannot come could couldn didn does doesn doing done don down during each either else enough even ever every everything few first for from gave gets give goes going gone had hadn has hasn have having here hers herself him himself his how into isn its itself just know last least less let like little long look looked made make many may maybe might more most much must myself near need neither never next nor not nothing now off often once one only onto other others our out over own perhaps put quite rather really said same saw say says see seen shall she should shouldn since some something soon still such take than that the their them then there these they thing things think this those though through time told too took toward towards two under until upon use used very want was wasn way well went were weren what when where whether which while who whom whose why will with within without won would wouldn yes yet you your yours'.split(' '));
export const stem = (w: string) => w.toLowerCase().replace(/[\u2019']s$/, '').replace(/(?:ing|ed|es|s|ly)$/, (e, i) => (i >= 3 ? '' : e)).replace(/e$/, '').replace(/([^aeiouls])\1$/, '$1');
/** Content words that recur within `window` words of one another across nearby paragraphs. */
export function checkRepeats(lines: { from: number; text: string }[], window = 60): Hit[] {
  const last = new Map<string, { n: number; hit: Hit; flagged: boolean }>(); const out: Hit[] = []; let n = 0;
  for (const l of lines) for (const m of l.text.matchAll(/[\p{L}]+(?:['\u2019][\p{L}]+)?/gu)) {
    n++;
    const w = m[0]; const lw = w.toLowerCase();
    if (w.length < 4 || STOP.has(lw.replace(/['\u2019].*$/, ''))) continue;
    if (/^\p{Lu}/u.test(w) && !/(^|[.!?\u2026]["'\u201d\u2019)]*\s+|["\u201c])$/.test(l.text.slice(0, m.index))) continue; // names
    const k = stem(w); const p = last.get(k);
    const hit: Hit = { from: l.from + m.index!, to: l.from + m.index! + w.length, kind: 'repeat', note: `\u201c${lw}\u201d is repeated nearby` };
    const near = !!p && n - p.n <= window;
    if (near) { if (!p!.flagged) out.push(p!.hit); out.push(hit); }
    last.set(k, { n, hit, flagged: near });
  }
  return out.sort((a, b) => a.from - b.from);
}
