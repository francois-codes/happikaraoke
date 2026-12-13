import type { VoiceSegment } from '@shared/lib/song/voices'
import { useStore } from '@/store'
import { SongLineProps } from '@shared/types'
import { FC } from 'react'
import { paintVoices } from './VoiceText'

export const Lyrics: FC<SongLineProps & { voiceSegments?: VoiceSegment[] }> = ({ content, voiceSegments }) => {
  const { chordsEnabled } = useStore()
  // The leading spaces only place the lyrics under their chords: singers get the line flush left.
  const skip = chordsEnabled ? 0 : content.length - content.trimStart().length
  return <pre className="line responsive-font font-mono">{paintVoices(content.slice(skip), skip, voiceSegments)}</pre>
}
