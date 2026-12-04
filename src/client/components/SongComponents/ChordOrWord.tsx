import { parseChordToken } from '@/lib/chordToken'
import { useStore } from '@/store'
import { FC } from 'react'
import { ChordLabel } from './Chord'

function simplifyChord(content: string, guitaristMode: boolean) {
  if (!guitaristMode) return content.replace('_', ' ')

  const [chord] = content.split('/')

  return chord
}

export const ChordOrWord: FC<{ content: string }> = ({ content }) => {
  const hasBar = content.startsWith('|')
  const token = parseChordToken(content.replace('|', ''))
  const { guitaristMode } = useStore()

  return (
    <span className="chord-font font-mono">
      {token && hasBar && '|'}
      {token ? (
        <>
          {token.chord !== null && (
            <ChordLabel label={simplifyChord(token.chord, guitaristMode)} held={token.held} />
          )}
          {token.arrow && '->'}
        </>
      ) : (
        content.replace('_', ' ')
      )}
    </span>
  )
}
