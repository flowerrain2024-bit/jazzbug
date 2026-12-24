# Jazzbug data tools

Phase 1 pipeline. Builds the app's data files in `../data/` from two open sources.
The raw sources are not in this repository; download them into a folder of your own.

| Source | What | Licence |
|---|---|---|
| Weimar Jazz Database 2.1 (`wjazzd.db`, jazzomat.hfm-weimar.de) | 456 transcribed solos with chords, phrase marks | Open Database License 1.0 + Database Contents License |
| JazzStandards (`JazzStandards.json`, github.com/mikeoliphant/JazzStandards) | Chord charts of jazz standards (from the iReal Pro public playlists) | none stated (chord progressions only) |
| `tunes100_final.json` | The approved list of 100 tunes | Jazzbug |

## Run (Python 3, standard library only)

```
python -I tools/build_tunes.py <JazzStandards.json> <tunes100_final.json> data/tunes.json
python -I tools/build_licks.py <wjazzd.db> data/licks.json [report.txt]
```

## Files

- `jb_chords.py` — chord parsing and the **structure tagger**: 14 structures in 5 families
  (ii–V, dominant, turnaround & connection, borrowing & modulation, static & form). Patterns are
  tried in priority order over chord events; a resolution chord held up to 2 bars belongs to its
  cadence, longer chords become a static-chord area. Blues is a form: tunes of 12 bars with IV in bar 5,
  and in WJD every 12-bar chorus split into bars 1–4, 5–8, 9–12.
  `js/structures.js` is the same tagger for the app (charts edited by the user): change both together.
- `build_tunes.py` — `data/tunes.json`: per tune the sections, the bars (`[chord, beats]` per bar),
  the structure segments on the beat timeline (`start`/`end` in beats from bar 1) and the coverage share.
  Plain repeats are written out. The source drops D.C. / D.S. jumps, so `FORM` rebuilds seven tunes; `loop`
  = [first, last) bar of what repeats every chorus, without a verse, an intro or a tag (`TAIL`).
- `build_licks.py` — `data/licks.json`: one lick = one annotated WJD phrase (or part of it) playing
  through one structure segment (at most 4 bars; static areas 2 bars). Candidates are scored on how well
  they fill the segment, chord tones on strong beats, speed and guitar range; overlaps are removed and the
  best are kept per structure, at most 3 per player per structure.

### Lick record

```
id          stable: wjd:<Performer>_<Title>:<first note>-<last note>   (WJD note indices)
structure   variant  family  key (key centre)  level (beginner / intermediate / advanced, a label only)
chords      [[symbol, startBeat, beats]]      beats from the bar line of the structure's first bar
notes       [[midi, startBeat, beats]]        pickups have negative start
octaveShift octaves moved to fit the guitar (E2–C6); 0 for most licks
grammar     deg      degree of each note against its chord (1 b9 9 #9 b3 3 11 #11 b5 5 b13 6 13 b7 7 ...)
            ct       1 = chord tone
            skel     skeleton: indices of the notes on beats 1 and 3 and on chord changes
            arrive   skeleton notes that land on a chord change
            cells    [from, to, device] between skeleton notes; devices: scale step, chromatic passing,
                     enclosure, neighbor, approach from below, arpeggio, digital pattern, triad,
                     leap + step back, repeated note, sequence, leap, mixed
            rhythm   start (beat in bar of the first note), offbeat share, grid (8ths / triplets / 16ths)
            contour  rising, falling, arch, valley, wave
            resolve  beats from the last chord change to the first note that belongs only to the new chord
                     (negative = anticipated, positive = delayed resolution)
            tensions altered tones used (b9 #9 #11 b13)
```

The analysis is automatic. The app lets the user correct tags; user edits are stored apart and win.

## Solos (`build_solos.py` -> `data/solos.json`)

At most six solos per tune (`KEEP` lists the choice for Body and Soul). The database stores pitches and times only, so
strings and frets are worked out here: one 5-fret hand position per phrase, moving between phrases and only when needed
inside one. A phrase that goes above fret 17 moves an octave as a whole. The rhythm shown in the app (`js/rhythm.js`) is a
readable reading of the timing; playback keeps the transcribed times.

## Generated exercises (`js/phrase.js`)

The grammar cards write their exercises in the browser. `JBPhrase.device()` is the same rule set as `device()` in
`build_licks.py`: change both together. A cell is searched between two chord tones, named by those rules, and shapes
that occur in the real licks are preferred.

## Your own licks (Create page)

`js/analyse.js` gives a lick you recorded or wrote the same grammar and contour marks as the shelf. It mirrors `analyse()` in
`build_licks.py`: change both together. `js/pitch.js` reads single notes from the guitar input and places them on the beat; it
is tested against a simulated plucked string only. Takes, their sound and own licks stay on the device (IndexedDB); the backup
file holds the licks and the tab of the takes, not the sound.
