import { Chord } from '@shared/lib/song/chord'

/**
 * One word of a chord line, as the grids write it:
 * - `Eb`: a chord to play;
 * - `(Eb)`: a held chord (bar already started in the previous part, not played again);
 * - `Eb->` / `(Eb)->` / `->`: the arrow means "carry on to the next part".
 * The arrow is drawn like a bar line, never highlighted as a chord.
 */
export interface ChordToken {
  /** Chord without parentheses or arrow (e.g. `Bb/Eb`), or null for a bare `->`. */
  chord: string | null
  held: boolean
  arrow: boolean
}

const ARROW = '->'

export function parseChordToken(word: string): ChordToken | null {
  const arrow = word.endsWith(ARROW)
  const body = arrow ? word.slice(0, -ARROW.length) : word
  if (body === '') return arrow ? { chord: null, held: false, arrow } : null

  const held = body.length > 2 && body.startsWith('(') && body.endsWith(')')
  const chord = held ? body.slice(1, -1) : body
  return Chord.isChord(chord) ? { chord, held, arrow } : null
}
