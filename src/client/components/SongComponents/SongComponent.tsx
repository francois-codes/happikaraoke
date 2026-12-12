import { useAutoScroller } from '@/lib/useAutoScroller'
import { useSong } from '@/lib/useSong'
import { useDispatch, useStore } from '@/store'
import { socket } from '@/utils/socket'
import { songChanged, songFileChanged, transpoChanged } from '@shared/messages/song'
import { isMusicianNote } from '@shared/lib/song/notation'
import { detectVoices, enterSection, segmentLyricLine, type VoiceState } from '@shared/lib/song/voices'
import { LineType } from '@shared/types'
import { useMemo, useRef } from 'react'
import { useSongKeyboardShortcuts } from '../../lib/useSongKeyboardShortcuts'
import { useSongScroll } from '../../lib/useSongScroll'
import { NextInQueueIndicator } from '../Queue/NextInQueueIndicator'
import { EmptySong } from './EmptySong'
import { SongLine, type SongLineData } from './SongLine'
import { SongWrapper } from './SongWrapper'

function stringToIndexedObjects(str: string) {
  const result: { index: number; content: string }[] = []
  let currentWord = ''
  let startIndex = -1

  for (let i = 0; i < str.length; i++) {
    const c = str[i]
    // `(guitare seule)`: a musician note stays one piece, spaces included
    if (c === '(' && currentWord === '') {
      const end = str.indexOf(')', i)
      const group = end > i ? str.slice(i, end + 1) : ''
      if (group && !group.slice(1).includes('(') && isMusicianNote(group)) {
        result.push({ index: startIndex === -1 ? i : startIndex, content: group })
        startIndex = -1
        i = end
        continue
      }
    }
    if (c === '_') {
      if (currentWord !== '') {
        result.push({
          index: startIndex,
          content: currentWord
        })
        currentWord = ''
      }
      startIndex = i + 1
    } else if (/\s/.test(c)) {
      if (currentWord !== '') {
        result.push({
          index: startIndex,
          content: currentWord
        })
        currentWord = ''
        startIndex = -1
      }
    } else {
      if (startIndex === -1) {
        startIndex = i
      }
      currentWord += c
    }
  }

  if (currentWord !== '') {
    result.push({
      index: startIndex,
      content: currentWord
    })
  }

  return result
}

function injectChordsIntoLyrics(chordString: string, lyricsString: string) {
  const chordObjects = stringToIndexedObjects(chordString)

  // Find the maximum chord index to determine if we need padding
  const maxChordIndex = Math.max(...chordObjects.map((chord) => chord.index))

  // If we have chords beyond the lyrics length, pad the lyrics with spaces
  const paddedLyricsString = lyricsString.padEnd(maxChordIndex + 1, ' ')

  // Now, inject these chord objects into the lyrics string
  const result: (string | { index: number; content: string })[] = []
  let lastIndex = 0

  for (const chord of chordObjects) {
    if (chord.index > lastIndex) {
      result.push(paddedLyricsString.substring(lastIndex, chord.index))
    }
    result.push(chord)
    lastIndex = chord.index
  }

  // Add any remaining lyrics after the last chord
  if (lastIndex < paddedLyricsString.length) {
    result.push(paddedLyricsString.substring(lastIndex))
  }

  return result
}

type ParsedLine = SongLineData

/**
 * Paints who sings what in duets (see src/shared/lib/song/voices.ts); in other songs, only backing vocals in
 * parentheses are painted (grey italic), section headers are left unchanged.
 */
function annotateVoices(lines: ParsedLine[], rawLines: string[], tags: string[]): ParsedLine[] {
  const voices = detectVoices(rawLines, tags)
  const state: VoiceState = { current: null }
  return lines.map((line) => {
    if (voices.enabled && line.type === LineType.Section && typeof line.content === 'string') {
      const sectionVoice = enterSection(line.content, voices, state)
      return sectionVoice ? { ...line, sectionVoice } : line
    }
    if (line.type === LineType.Lyrics && typeof line.content === 'string') {
      return { ...line, voiceSegments: segmentLyricLine(line.content, voices, state) }
    }
    if (line.type === LineType.ChordsAndLyrics && Array.isArray(line.content)) {
      const text = line.content.filter((part): part is string => typeof part === 'string').join('')
      return { ...line, voiceSegments: segmentLyricLine(text, voices, state) }
    }
    return line
  })
}

export const SongComponent = () => {
  const { currentSong, drummerMode } = useStore()
  const dispatch = useDispatch()
  const { song, reload } = useSong(currentSong ?? undefined)
  const scroller = useAutoScroller()
  const reloadKey = useRef(0)

  const { flushMasterScrollSnapshot } = useSongScroll(scroller, song?.filename)

  useSongKeyboardShortcuts({
    scroller,
    reload,
    flushMasterScrollSnapshot
  })

  songChanged.client.useMessage(socket, (payload) => {
    dispatch({ currentSong: payload.title })
  })

  transpoChanged.client.useMessage(socket, ({ transpo }) => {
    dispatch({ transpo })
  })

  songFileChanged.client.useMessage(
    socket,
    ({ filename }) => {
      if (filename.replace('.txt', '') === song?.filename) {
        reload()
        reloadKey.current++
      }
    },
    [song, reload]
  )

  const parsedSongLines = useMemo((): ParsedLine[] => {
    if (!song) return []
    const result: ParsedLine[] = []
    let nextIndexSplit

    song.lines.forEach((line, index) => {
      const nextIndex = index + 1
      const nextLine = nextIndex < song.lines.length ? song.lines[nextIndex] : null

      if (drummerMode && line.type === LineType.Chords) {
        result.push({
          type: LineType.Chords,
          content: 'Boum Tchac Boum Boum Tchac | Boum Tchac  Boum Boum Tchac '
        })
        return
      }

      if (line.type === LineType.Chords && nextLine?.type === LineType.Lyrics) {
        const lyricsLine =
          nextLine.content.length > line.content.length * 0.8
            ? nextLine.content
            : `${nextLine.content}${new Array(line.content.length - nextLine.content.length)
                .fill(' ')
                .map(() => '        ')
                .join('')}`

        const newLine = injectChordsIntoLyrics(line.content, lyricsLine)

        result.push({
          type: LineType.ChordsAndLyrics,
          content: newLine
        })
        nextIndexSplit = nextIndex
      } else {
        if (nextIndexSplit === index) return
        result.push(line)
      }
    })

    return annotateVoices(result, song.lines.map((line) => line.content), song.tags)
  }, [song?.title, drummerMode, reloadKey.current])

  if (!song || !currentSong) return <EmptySong />

  return (
    <>
      <SongWrapper>
        {parsedSongLines.map((line, id) => (
          <SongLine key={id} {...line} />
        ))}
        <NextInQueueIndicator />
      </SongWrapper>
    </>
  )
}
