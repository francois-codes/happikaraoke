import { parseChordToken } from '@/lib/chordToken'
import { useStore } from '@/store'
import { FC } from 'react'
import { ChordLabel } from './Chord'
import { isRehearsalMark, isTimeSignature, RehearsalMark, TimeSignature } from './MusicianNotes'

function simplifyChord(content: string, guitaristMode: boolean) {
  if (!guitaristMode) return content.replace('_', ' ')

  const [chord] = content.split('/')

  return chord
}

export const ChordOrWord: FC<{ content: string }> = ({ content }) => {
  const hasBar = content.startsWith('|')
  const token = parseChordToken(content.replace('|', ''))
  const { guitaristMode } = useStore()

  if (isRehearsalMark(content)) {
    return (
      <span className="chord-font font-mono">
        <RehearsalMark content={content} />
      </span>
    )
  }
  if (isTimeSignature(content)) {
    return (
      <span className="chord-font font-mono">
        <TimeSignature value={content} />
      </span>
    )
  }

  return (
    <span className="chord-font font-mono">
      {token && hasBar && '|'}
      {token ? (
        <>
          {token.chord !== null && (
            // the chip's padding is taken back on both sides: a chord takes exactly its letters' width, so the bars
            // of the lines of an instrumental part stay aligned as written in the file
            <span className="-mx-[4px] inline-flex">
              <ChordLabel label={simplifyChord(token.chord, guitaristMode)} held={token.held} />
            </span>
          )}
          {token.arrow && '->'}
        </>
      ) : (
        content.replace('_', ' ')
      )}
    </span>
  )
}
