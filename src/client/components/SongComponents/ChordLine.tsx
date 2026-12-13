import { useStore } from '@/store'
import { SongLineProps } from '@shared/types'
import { FC } from 'react'
import { ChordOrWord } from './ChordOrWord'
import { InlineNote, isMusicianNote } from './MusicianNotes'

export const ChordLine: FC<SongLineProps> = ({ content }) => {
  const hasPrefix = content.startsWith('<')
  const chordLine = hasPrefix ? content.replace('<', '') : content
  const className = hasPrefix ? '-ml-4' : ''
  const { chordsEnabled } = useStore()

  if (!chordsEnabled) return <div className="line-chords-collapsed" aria-hidden />

  return (
    <pre className={`line flex items-center chord-height ${className}`}>
      {/* `(guitare seule)`: kept whole, written as a note (odd parts of the split are the parenthesised groups) */}
      {chordLine.split(/((?<=^|[\s|])\([^()]*\))/g).map((part, p) =>
        p % 2 === 1 && isMusicianNote(part) ? (
          <InlineNote content={part} key={p} />
        ) : (
          part.split(/(\s+)|_/g).map((word, id) => {
            if (!word) return ' '
            return <ChordOrWord content={word} key={`${p}-${id}`} />
          })
        )
      )}
    </pre>
  )
}
