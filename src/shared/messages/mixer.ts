import { createMessage } from '@shared/types/messages'
import type { MixerLevelChange, MixerMeters, MixerState } from '@shared/types/mixer'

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

/** Signal levels, ~10 times a second while a "Mon retour" panel is open somewhere. */
export const mixerMetersChanged = createMessage<MixerMeters, unknown>({
  event: 'mixer:meters'
})
