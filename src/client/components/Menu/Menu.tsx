import image from '@/assets/live-band-logo.png'
import { useSong } from '@/lib/useSong'
import { useStore } from '@/store'
import { FC } from 'react'
import { QrCode } from '../Settings/QrCode'
import { SessionQueueButton } from '../Settings/SessionQueueButton'
import { SettingsPanel } from '../Settings/SettingsPanel'
import { Suggestion } from '../Settings/Suggestion'
import { Transpose } from '../Settings/Transpose'
import { SoireeButton } from '../Soiree/SoireeButton'
import { ScrollMasterButton } from '../Settings/ScrollMasterButton'
import { MixerButton } from '../Mixer/MixerButton'
import { ObjectionButton } from '../Objection/ObjectionButton'

export const Menu: FC = () => {
  const { currentSong, isAdmin, guestRole } = useStore()

  const { song } = useSong(currentSong ?? undefined)

  return (
    <header className="z-50 fixed flex items-center justify-between gap-8 w-full px-4 md:px-8 py-4 bg-background dark:bg-background">
      <div className="flex items-end align-start gap-2 md:gap-8">
        <img width={36} height={36} src={image} alt="happikaraoke" />
        <h1 className="text-l sm:text-3xl font-bold overflow-hidden text-ellipsis whitespace-nowrap max-w-[calc(100vw-200px)] sm:max-w-[calc(100vw-272px)] md:max-w-[calc(100vw-414px)]">
          {song ? (
            <>
              {song.author} - {song.title}
            </>
          ) : (
            'HappiKaraoke'
          )}
        </h1>
      </div>
      <div className="flex items-center align-center gap-1 md:gap-2 lg:gap-4">
        {!isAdmin && guestRole === 'musicien' && <ObjectionButton />}
        {isAdmin && <SoireeButton />}
        {isAdmin && !!window.electron && <SessionQueueButton />}
        {isAdmin && <Transpose />}
        {!isAdmin && <Suggestion />}
        <QrCode />
        {isAdmin && <ScrollMasterButton />}
        <MixerButton />
        <SettingsPanel />
      </div>
    </header>
  )
}
