import { Chord } from './chord'

/** `> guitare seule, puis batterie` */
export function isNoteLine(line: string) {
  return /^\s*>/.test(line) && !/^\s*>\s*$/.test(line)
}

/**
 * `(guitare seule)`, `(accél.)`: an instruction for the musicians written in a chord line, not a chord.
 * A held chord `(Eb)`, `( Db  Eb )`, `(NC)` or a repeat `(x2)` is not one.
 */
export function isMusicianNote(word: string) {
  const m = word.match(/^\((.*)\)$/)
  if (!m) return false
  const inner = m[1].trim()
  if (inner === '') return false
  // `( Db  Eb )`, `(NC 2/4)`: chords in parentheses, not a note
  return !inner
    .replace(/\s+\/\s*(\d)/g, '/$1')
    .split(/[\s|]+/)
    .filter(Boolean)
    .every((w) => Chord.CHORD_REGEX.test(w) || /^(NC|N\.C\.?|x\d+|%|->|\/|\d+\/\d+)$/i.test(w))
}

/** `{A}` at the start of a chord line: a rehearsal mark (form letter, like iReal Pro), written in the margin. */
export function isRehearsalMark(word: string) {
  return /^\{[^{}\s]+\}$/.test(word)
}
