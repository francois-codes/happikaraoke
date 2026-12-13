import { parseChordToken } from '@/lib/chordToken'
import { useStore } from '@/store'
import type { VoiceSegment } from '@shared/lib/song/voices'
import { Fragment, useCallback } from 'react'
import { ChordLabel } from './Chord'
import { InlineNote, isMusicianNote, isRehearsalMark, isTimeSignature, RehearsalMark, TimeSignature } from './MusicianNotes'
import { paintVoices } from './VoiceText'

function simplifyChord(content: string, guitaristMode: boolean) {
  if (!guitaristMode) return content.replace('_', ' ')

  const [chord] = content.split('/')

  return chord
}

export function ChordsAndLyrics({
  content,
  voiceSegments
}: {
  content: (string | { index: number; content: string })[]
  voiceSegments?: VoiceSegment[]
}) {
  const { chordsEnabled, guitaristMode } = useStore()

  const chordLabel = useCallback(
    (content: string) => simplifyChord(content, guitaristMode),
    [guitaristMode]
  )

  const sanitize = useCallback((content: string) => {
    return content.trim()
  }, [])

  // `(X)` held chord dimmed, `->` drawn like a bar line (see lib/chordToken.ts); anything else as before.
  const renderChord = useCallback(
    (word: string) => {
      const token = parseChordToken(word)
      if (!token) return <ChordLabel label={chordLabel(word)} />
      return (
        <>
          {token.chord !== null && <ChordLabel label={chordLabel(token.chord)} held={token.held} />}
          {token.arrow && '->'}
        </>
      )
    },
    [chordLabel]
  )

  const renderContent = useCallback(
    (content: string) => {
      if (isMusicianNote(content)) return <InlineNote content={content} />
      if (isRehearsalMark(content)) return <RehearsalMark content={content} />
      if (isTimeSignature(content)) return <TimeSignature value={content} />
      if (content === '|' || content.includes('/4') || content.includes('/8')) return <>{content}</>
      if (content.startsWith('|')) {
        return (
          <>
            <>{content.charAt(0)}</>
            <span className=" px-[4px] -mx-[2px] -my-[4px]">{renderChord(content.slice(1).trim())}</span>
          </>
        )
      }

      const extraStyle = content.startsWith('<') ? '-ml-4' : ''

      return (
        <span
          className={` px-[4px] -mx-[2px] -my-[4px] relative ${extraStyle}`}
        >
          {renderChord(content.replace('<', ''))}
        </span>
      )
    },
    [renderChord]
  )

  // Start of each lyric piece in the line, to match the voice segments.
  const offsets: number[] = []
  content.reduce((offset, inner, index) => {
    offsets[index] = offset
    return typeof inner === 'string' ? offset + inner.length : offset
  }, 0)

  // Without the chords, the leading spaces (they only place the lyrics under their chords) are dropped:
  // singers get the line flush left. They can span several pieces when a chord sits before the first word.
  const skips: number[] = []
  let atStart = !chordsEnabled
  content.forEach((inner, index) => {
    if (typeof inner !== 'string' || !atStart) return
    skips[index] = inner.length - inner.trimStart().length
    if (inner.trim() !== '') atStart = false
  })

  return (
    <div className="block">
      <div className="chords-and-lyrics">
        {content.map((inner, index) =>
          typeof inner === 'string' ? (
            <Fragment key={index}>
              {paintVoices(inner.slice(skips[index] ?? 0), offsets[index] + (skips[index] ?? 0), voiceSegments)}
            </Fragment>
          ) : chordsEnabled ? (
            <span className="chord-card chord-font" key={index}>
              {renderContent(sanitize(inner.content))}
            </span>
          ) : (
            <Fragment key={index}></Fragment>
          )
        )}
      </div>
    </div>
  )
}
