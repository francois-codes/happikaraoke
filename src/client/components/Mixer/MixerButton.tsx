import { Button } from '@/components/ui/button'
import { useDispatch, useStore } from '@/store'
import { socket } from '@/utils/socket'
import { fetchMixerStatus } from '@shared/endpoints/mixer'
import { mixerStatusChanged } from '@shared/messages/mixer'
import { useEffect, type ReactElement } from 'react'

/**
 * 🎧 in the top bar: only when the admin switched the retours on, and only for the admin and musicians.
 * When the admin switches them off, open panels close.
 */
export function MixerButton(): ReactElement | null {
  const { mixerEnabled, mixerOpen, isAdmin, guestRole } = useStore()
  const dispatch = useDispatch()

  useEffect(() => {
    fetchMixerStatus
      .call()
      .then(({ enabled }) => dispatch({ mixerEnabled: enabled }))
      .catch(() => {
        /* server unreachable: no button */
      })
  }, [dispatch])

  mixerStatusChanged.client.useMessage(
    socket,
    ({ enabled }) => {
      dispatch(enabled ? { mixerEnabled: true } : { mixerEnabled: false, mixerOpen: false })
    },
    [dispatch]
  )

  if (!mixerEnabled || !(isAdmin || guestRole === 'musicien')) return null

  return (
    <Button
      variant={mixerOpen ? 'default' : 'outline'}
      aria-pressed={mixerOpen}
      onClick={() => dispatch({ mixerOpen: !mixerOpen })}
      className="gap-1 font-semibold"
      data-testid="mixer-button"
    >
      <span aria-hidden>🎧</span>
      <span className="hidden sm:inline">Mon retour</span>
    </Button>
  )
}
