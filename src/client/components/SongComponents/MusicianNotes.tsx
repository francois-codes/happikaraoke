import { useStore } from '@/store'
import { isMusicianNote, isRehearsalMark } from '@shared/lib/song/notation'
import { FC } from 'react'

/** `2/4`, `6/8`: a time signature, written in a chord line or a section header. */
export const isTimeSignature = (word: string) => /^\d+\/\d+$/.test(word)
export { isMusicianNote, isRehearsalMark }

/**
 * `[Intro 6/8 - piano seul]` → name `Intro`, signature `6/8`, note `piano seul`.
 * The signature and the note (after ` - `) are for the musicians only.
 */
export function splitSectionTitle(title: string): { name: string; signature?: string; note?: string } {
  const dash = title.match(/^(.*?)\s+-\s+(.+)$/)
  const head = dash ? dash[1] : title
  const note = dash ? dash[2].trim() : undefined
  const sig = head.match(/^(.*?)\s+(\d+\/\d+)$/)
  return sig ? { name: sig[1], signature: sig[2], note } : { name: head, note }
}

/** Time signature drawn as a stacked fraction, like on a score. */
export const TimeSignature: FC<{ value: string }> = ({ value }) => {
  const [top, bottom] = value.split('/')
  return (
    // exactly as wide as « 2/4 » in the file, so the next bars stay aligned
    <span className="time-signature" aria-label={value} style={{ width: `${value.length}ch` }}>
      <span>{top}</span>
      <span>{bottom}</span>
    </span>
  )
}

/** `(guitare seule)` in a chord line. */
export const InlineNote: FC<{ content: string }> = ({ content }) => <span className="musician-note">{content}</span>

/** `> guitare acoustique seule, puis batterie`: a banner before the paragraph, for the musicians only. */
export const NoteLine: FC<{ content: string }> = ({ content }) => {
  const { chordsEnabled } = useStore()
  if (!chordsEnabled) return null
  return <div className="musician-note-line">{content}</div>
}

/** `{A}`: form letter in the margin, boxed. Keeps the 3 columns of `{A}` so the bars stay aligned. */
export const RehearsalMark: FC<{ content: string }> = ({ content }) => (
  <span className="rehearsal-mark" aria-label={`partie ${content.slice(1, -1)}`}>
    {content.slice(1, -1)}
  </span>
)
