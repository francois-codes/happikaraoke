import { createMessage } from '@shared/types/messages'

/** A musician raised an objection on the current grid: big image on musicians' iPads, short message for the admin. */
export interface GridObjectionPayload {
  /** Musician who raised it. */
  userId: number
  name: string
  title: string
  section: string | null
}

export const gridObjection = createMessage<GridObjectionPayload, unknown>({
  event: 'grid-flags:objection'
})
