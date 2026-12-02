import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import path from 'path'
import { Song } from '../../src/shared/lib/song/song'
import { Chord } from '../../src/shared/lib/song/chord'
import { LineType, type SongLine } from '../../src/shared/types'

/**
 * Invariant 1 (chord parsing): every chord in a song `.txt` is recognized.
 *
 * - The vocabulary and line tests pin what the parser already understands.
 * - The library test reads every song of `songs-library/`. A line that looks like chords but
 *   is parsed as lyrics is a "suspect": it is shown as lyrics (no colour, no transposition,
 *   not hidden by the chords toggle). Known suspects are listed in `chord-suspects.txt`;
 *   any new one (a parser regression or a new song) fails the test.
 *
 * After fixing songs or the parser, refresh the list with:
 *   UPDATE_CHORD_SUSPECTS=1 npm run test:regression -- --test-name-pattern=library
 */

interface LineParser {
  parseLines(lines: string[]): SongLine[]
  isChordLine(line: string): boolean
}

interface LibraryScan {
  chordLines: number
  suspects: string[]
}

const LIBRARY = 'songs-library'
const SUSPECTS_FILE = 'tests/regression/chord-suspects.txt'
const HEADER_LINES = 5

const parser = new Song('test') as unknown as LineParser
const parseLines = (lines: string[]): SongLine[] => parser.parseLines(lines)

/** Type of each line parsed on its own (parseLines also uses the previous line). */
const typesOf = (lines: string[]): string[] => lines.map((line) => parseLines([line])[0].type)

/**
 * Why a suspect line is read as lyrics: an unknown word, or a chord line right after another
 * chord line (parseLines always reads the line after a chord line as its lyrics).
 */
const suspectReason = (content: string): string =>
  parser.isChordLine(content) ? 'after a chord line' : 'unknown chord'

const isKnownWord = (word: string): boolean =>
  Chord.CHORD_REGEX.test(word) || Chord.ALLOWED_TERMS_IN_CHORDS.includes(word) || /^\d+\/\d+$/.test(word)

/** A lyrics line made mostly of chords, whose other words all start like a chord (A–G). */
function looksLikeChords(content: string): boolean {
  const words = content.replace(/\(|\)/g, '').split(/\s+/).filter(Boolean)
  if (words.length < 2) return false
  const chords = words.filter((word) => Chord.CHORD_REGEX.test(word)).length
  const unknown = words.filter((word) => !isKnownWord(word))
  return chords >= 2 &&
    unknown.length <= Math.max(1, Math.floor(words.length / 4)) &&
    unknown.every((word) => /^[A-G]/.test(word))
}

function scanLibrary(): LibraryScan {
  const scan: LibraryScan = { chordLines: 0, suspects: [] }
  const files = fs.readdirSync(LIBRARY).filter((file) => file.endsWith('.txt')).sort()
  for (const file of files) {
    const lines = fs.readFileSync(path.join(LIBRARY, file), 'utf8').split(/\r?\n/).slice(HEADER_LINES)
    const seen = new Set<string>()
    for (const line of parseLines(lines)) {
      if (line.type === LineType.Chords) scan.chordLines++
      if (line.type !== LineType.Lyrics || !looksLikeChords(line.content)) continue
      const key = `${file} | ${line.content.trim().replace(/\s+/g, ' ')} | ${suspectReason(line.content)}`
      if (!seen.has(key)) {
        seen.add(key)
        scan.suspects.push(key)
      }
    }
  }
  return scan
}

function readSuspects(): LibraryScan {
  const text = fs.readFileSync(SUSPECTS_FILE, 'utf8')
  const chordLines = Number(/^# chord lines: (\d+)$/m.exec(text)?.[1] ?? 0)
  const suspects = text.split('\n').filter((line) => line !== '' && !line.startsWith('#'))
  return { chordLines, suspects }
}

function writeSuspects(scan: LibraryScan): void {
  const header = [
    '# Lines of songs-library/ that look like chords but are parsed as lyrics (see chords.test.ts).',
    '# Fix the song or the parser, then refresh this file. One line: file | line | reason.',
    `# chord lines: ${scan.chordLines}`
  ]
  fs.writeFileSync(SUSPECTS_FILE, [...header, ...scan.suspects, ''].join('\n'))
}

test('chord vocabulary: every spelling the parser supports stays recognized', () => {
  const chords = [
    'C', 'Cm', 'C#', 'Db', 'C#m7', 'Bbmaj7', 'BbMaj7', 'CM7', 'C7M', 'G7M', 'C∆', 'CΔ7', 'C△',
    'Am7b5', 'F#m7b5', 'Cø', 'Bdim', 'Bdim7', 'B°7', 'Caug', 'C+', 'C7+', 'C-7',
    'E7#9', 'G7b9', 'C7#11', 'A13', 'Dm9', 'Dm11', 'C2', 'C4', 'C5', 'C6', 'Eb6', 'Gm6',
    'Dsus', 'Dsus2', 'Dsus4', 'D7sus4', 'Cadd9', 'Cadd2', 'Cadd4', 'Cmadd9', 'C7omit3',
    'D/F#', 'Gm6/Bb', 'Fmaj7/A', 'C#m7/G#', 'Bb/Ab', 'Abm', 'G##', 'Bbb'
  ]
  const refused = chords.filter((chord) => !Chord.CHORD_REGEX.test(chord))
  assert.deepEqual(refused, [], 'these chords are no longer recognized')
  for (const term of ['NC', 'N.C', 'N.C.', '|', '_', '%']) {
    assert.ok(Chord.ALLOWED_TERMS_IN_CHORDS.includes(term), `${term} is allowed in a chord line`)
  }
})

test('words that are not chords are refused', () => {
  const words = ['H', 'Do', 'Be', 'Am7x', 'Cmaj7maj7', 'C/H', 'la', 'Em,', 'Gadd11']
  assert.deepEqual(words.filter((word) => Chord.CHORD_REGEX.test(word)), [])
})

test('real lines: chord lines are chords, lyrics stay lyrics', () => {
  const chordLines = [
    'Em         C      Am       B7',
    '| Am | F | C | G |',
    '|  Am   D7| D7   |  Am   | G    F/G |',
    'N.C.   G   D',
    '(NC)',
    '4/4  C  G  Am  F',
    '% %',
    'Bbmaj7     Gm6/Bb',
    'Em  Am7b5  (B7)'
  ]
  const lyricLines = [
    'Foule sentimentale',
    'On a soif d\'idéal',
    'A la claire fontaine',
    'Be my baby',
    'Do you know the way',
    'Am I wrong'
  ]
  assert.deepEqual(typesOf(chordLines), chordLines.map(() => LineType.Chords))
  assert.deepEqual(typesOf(lyricLines), lyricLines.map(() => LineType.Lyrics))
})

test('library: no new chord line read as lyrics, no chord line lost', () => {
  const scan = scanLibrary()
  if (process.env.UPDATE_CHORD_SUSPECTS === '1') writeSuspects(scan)

  const known = readSuspects()
  const knownSet = new Set(known.suspects)
  const fresh = scan.suspects.filter((suspect) => !knownSet.has(suspect))
  assert.deepEqual(fresh, [], 'new chord lines read as lyrics: fix the song or the parser')
  assert.ok(
    scan.chordLines >= known.chordLines,
    `chord lines went from ${known.chordLines} to ${scan.chordLines}: the parser recognizes fewer lines`
  )
})
