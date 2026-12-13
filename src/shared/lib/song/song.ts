import fs from 'fs'
import path from 'path'
import { LineType, SongData, SongLine } from '../../types'
import { getSessionConfig } from '../session'
import { Chord } from './chord'
import { isMusicianNote, isNoteLine, isRehearsalMark } from './notation'

export class Song {
  filename: string
  rawContent?: string
  songData?: SongData

  constructor(filename: string) {
    this.filename = filename
  }

  load() {
    const file = this.loadSongFile()
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const [title, author, key, tags, _, ...lines] = file?.toString().split(/\r?\n/) || []

    this.songData = {
      title,
      author,
      key,
      tags: tags.split(' '),
      lines: this.parseLines(lines),
      filename: this.filename
    }

    return this.songData
  }

  private loadSongFile() {
    try {
      return fs?.readFileSync(path.resolve(getSessionConfig().songsFolder, this.filename + '.txt'))
    } catch (e) {
      // trying to find the file with a different case, and potentially some extra spaces
      const files = fs.readdirSync(getSessionConfig().songsFolder)
      const file = files.find(
        (f) => f.replace('.txt', '').trim().toLowerCase() === this.filename.toLowerCase()
      )
      if (file) {
        return fs.readFileSync(path.resolve(getSessionConfig().songsFolder, file))
      }
    }

    throw new Error('Song not found')
  }

  private parseLines(lines: string[]): SongLine[] {
    const collapsed: string[] = []
    for (const line of lines) {
      if (line === '') {
        if (collapsed.length === 0 || collapsed[collapsed.length - 1] !== '') {
          collapsed.push('')
        }
      } else {
        collapsed.push(line)
      }
    }

    const songLines = collapsed.map((line) => {
      if (line === '') {
        return {
          type: LineType.break,
          content: '(...)'
        }
      }

      if (isNoteLine(line)) {
        return {
          type: LineType.Note,
          content: line.trim().replace(/^>\s*/, '')
        }
      }

      if (line.startsWith('#') || line.startsWith('[')) {
        return {
          type: LineType.Section,
          content: line
        }
      }

      if (this.isChordLine(line)) {
        return {
          type: LineType.Chords,
          content: line
        }
      }

      return {
        type: LineType.Lyrics,
        content: line
      }
    })

    // Musician notes (`> …`) are transparent: the rules below look at the line before them.
    const before = (index: number) => {
      let i = index - 1
      while (i >= 0 && songLines[i].type === LineType.Note) i--
      return i
    }
    const parsedLines = songLines.map((line, index) => {
      if (line.type === LineType.Note) return line
      const prevIndex = before(index)
      const prevType = prevIndex >= 0 ? songLines[prevIndex].type : undefined
      let nextIndex = index + 1
      while (nextIndex < songLines.length && songLines[nextIndex].type === LineType.Note) nextIndex++
      const nextType = songLines[nextIndex]?.type
      if (
        line.type === LineType.break &&
        index > 1 &&
        prevType === LineType.Lyrics &&
        nextType === LineType.Chords
      ) {
        return {
          type: LineType.Section,
          content: ''
        }
      }

      if (
        line.type === LineType.break &&
        index > 1 &&
        prevType === LineType.Chords
      ) {
        return {
          type: LineType.Spacer,
          content: '(...)'
        }
      }

      if (index > 1 && prevType === LineType.Section) {
        // a blank line right after a section title stays a blank (it becomes a visual break below), not a chord line « (...) »
        if (line.content !== '' && line.type !== LineType.break) {
          return {
            ...line,
            type: LineType.Chords
          }
        }
      }

      if (index > 1 && prevType === LineType.Chords) {
        return {
          ...line,
          type: LineType.Lyrics
        }
      }

      return line
    })

    const withVisualBreaks = parsedLines.map((line, index, arr) => {
      if (line.type !== LineType.break) return line
      const prev = arr[index - 1]
      const next = arr[index + 1]
      // Blank before #/[ header: section heading already provides a scroll target.
      if (next?.type === LineType.Section) {
        return { ...line, type: LineType.visualBreak }
      }
      // Blank after section title, before first chord row (e.g. Intro → gap → pickup chords).
      if (prev?.type === LineType.Section && next?.type === LineType.Chords) {
        return { ...line, type: LineType.visualBreak }
      }
      return line
    })

    return withVisualBreaks
  }

  private isChordLine(line: string) {
    // `{A}  | C6 | E7 |`: the rehearsal mark in the margin is not a chord
    const mark = line.match(/^\s*(\S+)\s+(.*)$/)
    if (mark && isRehearsalMark(mark[1])) return this.isChordLine(mark[2])
    // musician note at the end of an unbarred chord line, `Am  D   (guitare seule)`: not part of the chords,
    // as long as what is left is clearly chords (a bar line or two chords)
    const note = line.match(/^(.*\S)\s+(\([^()]*\))\s*$/)
    if (note && isMusicianNote(note[2]) && !line.trim().startsWith('|')) {
      const rest = note[1].trim().split(/\s+/)
      if (rest.includes('|') || rest.filter((w) => Chord.CHORD_REGEX.test(w)).length >= 2) return this.isChordLine(note[1])
    }
    const forTokens = line.replace('_', '|').replace(/\(|\)/g, '')
    const words = forTokens.split(/\s+/).filter(Boolean)
    if (words.length === 0) return false

    return words.every(
      (word) =>
        Chord.CHORD_REGEX.test(word) ||
        Chord.CHORD_STARTERS.some((str) => line.trim().startsWith(str)) ||
        isSeparator(word) ||
        isSignature(word)
    )
  }
}

function isSeparator(word: string) {
  return Chord.ALLOWED_TERMS_IN_CHORDS.includes(word)
}

function isSignature(word: string) {
  // returns true of "word" is a music signature (i.e. 4/4, 3/4, 6/8, etc.)
  return /^\d+\/\d+$/.test(word)
}
