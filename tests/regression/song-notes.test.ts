import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SONG_NOTES_FILE, addSongNote, readSongNotes, removeSongNote } from '../../src/shared/lib/data/songNotes'

function songsFolder(): string {
  return mkdtempSync(join(tmpdir(), 'song-notes-'))
}

test('a note is stored as typed, with the song playing, in the shared JSON file', () => {
  const folder = songsFolder()
  const note = addSongNote(folder, '  le truc de   stromae ', 'Dalida - Paroles paroles', new Date('2026-12-19T21:00:00Z'))
  assert.match(note.id, /^[0-9a-f]{12}$/)
  assert.equal(note.text, 'le truc de stromae')
  assert.equal(note.playing, 'Dalida - Paroles paroles')
  assert.equal(note.notedAt, '2026-12-19T21:00:00.000Z')
  const raw = JSON.parse(readFileSync(join(folder, SONG_NOTES_FILE), 'utf8'))
  assert.equal(raw.version, 1)
  assert.deepEqual(raw.notes, [note])
})

test('notes accumulate in order; removing one keeps the others', () => {
  const folder = songsFolder()
  const a = addSongNote(folder, 'Été indien', null)
  const b = addSongNote(folder, 'Calogero'.normalize('NFD'), null)
  assert.equal(a.playing, undefined, 'no song playing: no field')
  assert.notEqual(a.id, b.id)
  assert.deepEqual(readSongNotes(folder).map((n) => n.text), ['Été indien', 'Calogero'])
  removeSongNote(folder, a.id)
  assert.deepEqual(readSongNotes(folder).map((n) => n.id), [b.id])
  removeSongNote(folder, 'unknown12345')
  assert.equal(readSongNotes(folder).length, 1)
})

test('empty notes are refused and long ones are cut', () => {
  const folder = songsFolder()
  assert.throws(() => addSongNote(folder, '   ', null))
  assert.equal(addSongNote(folder, 'x'.repeat(500), null).text.length, 300)
})

test('a damaged file reads as empty and is replaced by the next note', () => {
  const folder = songsFolder()
  writeFileSync(join(folder, SONG_NOTES_FILE), '{oops')
  assert.deepEqual(readSongNotes(folder), [])
  addSongNote(folder, 'Mano', null)
  assert.equal(readSongNotes(folder).length, 1)
})
