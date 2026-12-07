import { createMessage } from '@shared/types/messages'
import type { MixerLevelChange, MixerState } from '@shared/types/mixer'

/** Retours switched on/off by the admin: devices show or hide the 🎧 button (and close the panel). */
export const mixerStatusChanged = createMessage<{ enabled: boolean }, unknown>({
  event: 'mixer:status'
})

/** Names, colours, mutes, connection or offered buses changed. */
export const mixerStateChanged = createMessage<MixerState, unknown>({
  event: 'mixer:state'
})

/** A fader moved, wherever it was moved from. */
export const mixerLevelChanged = createMessage<MixerLevelChange, unknown>({
  event: 'mixer:level'
})
