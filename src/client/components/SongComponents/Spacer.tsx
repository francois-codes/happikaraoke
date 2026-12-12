import { useStore } from '@/store'
import { SongLineProps } from '@shared/types'
import { FC } from 'react'

/**
 * Blank line after an instrumental chord row: « (...) » tells the singers the music goes on without words.
 * The musicians read the chords, so with chords on it is kept invisible (same height: nothing moves).
 */
export const Spacer: FC<SongLineProps> = ({ content }) => {
  const { chordsEnabled } = useStore()
  return (
    <div className="block line responsive-font spacer-with-chords" style={chordsEnabled ? { visibility: 'hidden' } : undefined}>
      {content}
    </div>
  )
}
