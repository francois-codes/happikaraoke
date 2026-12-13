import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Song } from '../../src/shared/lib/song/song'
import { isMusicianNote, isNoteLine, isRehearsalMark } from '../../src/shared/lib/song/notation'
import { LineType, type SongLine } from '../../src/shared/types'

/** Musician notation (signatures, notes, rehearsal marks): read apart from the chords, lyrics untouched. */

const parser = new Song('test') as unknown as { parseLines(lines: string[]): SongLine[] }
const types = (lines: string[]) => parser.parseLines(lines).map((line) => line.type)

test('notation: `(…)` is a musician note only when it is not chords', () => {
  for (const note of ['(guitare seule)', '(piano + voix)', '(tacet)']) assert.ok(isMusicianNote(note), note)
  for (const chords of ['(Eb)', '( Db  Eb )', '(Am / G)', '(x2)', '(NC)', '(6/8)']) assert.ok(!isMusicianNote(chords), chords)
})

test('notation: `> …` line is a note, a lone `>` is not', () => {
  assert.ok(isNoteLine('> rythmique en croches'))
  assert.ok(isNoteLine('  >tout le monde'))
  assert.ok(!isNoteLine('>'))
  assert.ok(!isNoteLine('Je dis > toi'))
})

test('notation: `{A}` is a rehearsal mark', () => {
  assert.ok(isRehearsalMark('{A}'))
  assert.ok(isRehearsalMark('{B2}'))
  assert.ok(!isRehearsalMark('{+ rhodes}'))
})

test('notation: chord lines keep reading as chords with a mark, a signature or a note', () => {
  assert.deepEqual(types(['[Tab]', '{A}  | C6 | E7 | F | C6  E7b9 |']), [LineType.Section, LineType.Chords])
  assert.deepEqual(types(['[Refrain]', '| Dm/F 2/4 | G |', 'La la la']), [LineType.Section, LineType.Chords, LineType.Lyrics])
  assert.deepEqual(types(['[Intro]', 'Am   D   (guitare seule)']), [LineType.Section, LineType.Chords])
})

test('notation: a `>` line is transparent, the lyrics stay under their chords', () => {
  const parsed = parser.parseLines(['[Couplet]', '> jouer sur les temps forts', '| Em    A7  | D', '  Paroles du couplet'])
  assert.deepEqual(parsed.map((line) => line.type), [LineType.Section, LineType.Note, LineType.Chords, LineType.Lyrics])
  assert.equal(parsed[1].content, 'jouer sur les temps forts')
})
