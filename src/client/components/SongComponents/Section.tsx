import { getSectionKind } from '@/lib/sectionKind'
import { titleize } from '@/utils'
import type { SectionVoice } from '@shared/lib/song/voices'
import { SongLineProps } from '@shared/types'
import { useStore } from '@/store'
import { FC } from 'react'
import { splitSectionTitle, TimeSignature } from './MusicianNotes'

export const Section: FC<SongLineProps & { sectionVoice?: SectionVoice }> = ({ content, sectionVoice }) => {
  // Colour family is only painted in chords mode (see .song-lines--chords-on in base.css).
  const sectionKind = getSectionKind(content) ?? undefined
  const singer = sectionVoice?.voice ? sectionVoice : undefined
  const { chordsEnabled } = useStore()
  // `[Refrain 6/8 - piano seul]`: the singer sees « Refrain », the musicians also get the signature and the note
  const { name, signature, note } = splitSectionTitle(singer ? singer.part : content.replace(/#|\[|\]/g, '').trim())

  return (
    <>
      <div className="line-break" />
      <h3 className="song-section " data-section-kind={sectionKind}>
        <strong>{titleize(name)}</strong>
        {chordsEnabled && signature && (
          <>
            {' '}
            <TimeSignature value={signature} />
          </>
        )}
        {chordsEnabled && note && <span className="musician-note musician-note--section"> {note}</span>}
        {singer && (
          <>
            {' '}
            <span className={`voice-chip voice-${singer.voice}`}>{singer.singer === '?' ? '?' : singer.singer}</span>
            {singer.info && <span className="voice-info"> {singer.info}</span>}
          </>
        )}
      </h3>
    </>
  )
}
