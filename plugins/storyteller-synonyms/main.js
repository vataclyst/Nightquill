// A synonym plugin. Each line is a word, then what to offer instead, in the same tense.
// Copy this folder, change its id and name in manifest.json, and make the list your own.
const LIST = `
said: murmured, muttered, whispered, snapped, called, offered, admitted, insisted, breathed, drawled
says: murmurs, mutters, whispers, snaps, calls, offers, admits, insists
asked: wondered, pressed, ventured, demanded, prompted, queried
replied: answered, returned, countered, retorted, allowed
shouted: bellowed, roared, hollered, barked, yelled
walked: strode, trudged, ambled, paced, crept, wandered, marched, padded, shuffled
walk: stride, trudge, amble, pace, creep, wander, march, pad
walking: striding, trudging, ambling, pacing, creeping, wandering
ran: bolted, sprinted, dashed, tore, fled, raced, hurtled
run: bolt, sprint, dash, tear, flee, race
looked: glanced, peered, gazed, stared, squinted, studied, scanned, glared
look: glance, peer, gaze, stare, squint, study, scan
looking: glancing, peering, gazing, staring, squinting, studying
saw: spotted, glimpsed, noticed, caught sight of, made out
turned: spun, wheeled, pivoted, swung round, twisted
smiled: grinned, beamed, smirked, softened
laughed: chuckled, snorted, cackled, giggled, barked a laugh
cried: wept, sobbed, sniffled, broke down
sat: perched, slumped, settled, sank, sprawled
stood: rose, straightened, lingered, loomed
took: seized, snatched, plucked, claimed, gathered
grabbed: seized, snatched, clutched, caught hold of
went: headed, set off, made for, slipped away
felt: sensed, suffered, nursed, was gripped by
thought: mused, reckoned, supposed, brooded, considered
knew: understood, recognised, was certain
wanted: craved, longed for, ached for, yearned for, hungered for
fear: dread, terror, unease, foreboding, panic
afraid: frightened, uneasy, terrified, wary, shaken
angry: furious, seething, livid, bristling, incensed
sad: mournful, downcast, heartsick, forlorn, bereft
happy: elated, content, light-hearted, buoyant, delighted
tired: weary, spent, bone-tired, drained, haggard
beautiful: striking, radiant, exquisite, luminous, arresting
ugly: grotesque, misshapen, unsightly, gnarled
dark: gloomy, unlit, inky, murky, shadowed, moonless
bright: dazzling, brilliant, gleaming, blazing, vivid
cold: icy, frigid, bitter, numbing, raw
hot: scorching, sweltering, stifling, blistering
big: vast, hulking, towering, immense, cavernous
small: slight, tiny, cramped, meagre, dainty
old: ancient, weathered, timeworn, venerable, age-bent
quiet: hushed, muted, still, soundless
loud: deafening, thunderous, blaring, raucous
quickly: swiftly, hastily, in a rush, at once
slowly: gradually, haltingly, by degrees, unhurriedly
suddenly: abruptly, without warning, all at once
very: deeply, utterly, terribly, exceedingly
magic: sorcery, enchantment, witchcraft, spellwork, the craft
sword: blade, steel, longsword, sabre
house: cottage, manor, dwelling, lodgings
`;
const WORDS = new Map(LIST.trim().split('\n').map((l) => { const [w, rest] = l.split(': '); return [w, rest.split(', ')]; }));
// Only exact matches, so the tense always fits: "walked" never offers "stride".
studio.registerSynonyms((word) => WORDS.get(word) || []);
