import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseChordToken, type ChordToken } from '../../src/client/lib/chordToken'

// Mesure à cheval : `->` = on enchaîne sur la partie suivante ; `(X)` = accord tenu, pas rejoué.
const CASES: [string, ChordToken | null][] = [
  ['Eb', { chord: 'Eb', held: false, arrow: false }],
  ['Bb/Eb', { chord: 'Bb/Eb', held: false, arrow: false }],
  ['(Eb)', { chord: 'Eb', held: true, arrow: false }],
  ['(Ab/Eb)', { chord: 'Ab/Eb', held: true, arrow: false }],
  ['->', { chord: null, held: false, arrow: true }],
  ['Eb->', { chord: 'Eb', held: false, arrow: true }],
  ['(Em)->', { chord: 'Em', held: true, arrow: true }],
  ['|', null],
  ['%', null],
  ['(NC)', null],
  ['()', null],
  ['(x2)', null],
  ['Vous', null]
]

for (const [word, expected] of CASES) {
  test(`chord token « ${word} »`, () => {
    assert.deepEqual(parseChordToken(word), expected)
  })
}
