// Default import: the shared folder is also bundled for the browser, where Vite only stubs a default export.
import crypto from 'crypto'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'fs'
import { join } from 'path'
import { SONG_NOTES_FILE, SONG_NOTES_TMP } from './songNotesFile'

export { SONG_NOTES_FILE, SONG_NOTES_FILES } from './songNotesFile'

/**
 * "Morceaux à ajouter": songs the admin jotted down during a live (N key), as typed, possibly misspelled.
 * Stored in the songs folder so the grid editor (Tabmania) can read them, fix the title and validate them.
 * The app is the only writer of this file; Tabmania keeps what it validated or dismissed in its own data.
 */
export interface SongNote {
  /** 12 hex characters, stable: Tabmania keys its review state on it. */
  id: string
  /** Free text as typed ("le truc de stromae sur la maladie"). */
  text: string
  notedAt: string
  /** Song playing when the note was taken (file name without `.txt`), for context. */
  playing?: string
}

interface SongNotesDocument {
  version: 1
  notes: SongNote[]
}

export const SONG_NOTE_MAX_LENGTH = 300

function isSongNote(value: unknown): value is SongNote {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  return (
    typeof v.id === 'string' &&
    typeof v.text === 'string' &&
    typeof v.notedAt === 'string' &&
    (v.playing === undefined || typeof v.playing === 'string')
  )
}

export function readSongNotes(folder: string): SongNote[] {
  const path = join(folder, SONG_NOTES_FILE)
  if (!existsSync(path)) return []
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'))
    const notes = (parsed as { notes?: unknown })?.notes
    return Array.isArray(notes) ? notes.filter(isSongNote) : []
  } catch {
    return []
  }
}

/** Atomic write: temp file then rename, so the editor never reads a half-written file. */
function writeSongNotes(folder: string, notes: SongNote[]): void {
  const doc: SongNotesDocument = { version: 1, notes }
  const tmp = join(folder, SONG_NOTES_TMP)
  writeFileSync(tmp, JSON.stringify(doc, null, 2) + '\n', 'utf8')
  renameSync(tmp, join(folder, SONG_NOTES_FILE))
}

/** Appends a note. Throws on empty text. */
export function addSongNote(folder: string, text: string, playing: string | null, now: Date = new Date()): SongNote {
  const clean = text.normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, SONG_NOTE_MAX_LENGTH)
  if (!clean) throw new Error('Note vide')
  const note: SongNote = { id: crypto.randomBytes(6).toString('hex'), text: clean, notedAt: now.toISOString() }
  const song = playing?.normalize('NFC').trim()
  if (song) note.playing = song
  writeSongNotes(folder, [...readSongNotes(folder), note])
  return note
}

/** Removes a note (the undo right after taking it). */
export function removeSongNote(folder: string, id: string): void {
  const notes = readSongNotes(folder)
  const next = notes.filter((n) => n.id !== id)
  if (next.length !== notes.length) writeSongNotes(folder, next)
}
