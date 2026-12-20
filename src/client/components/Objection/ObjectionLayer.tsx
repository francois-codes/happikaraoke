import image from '@/assets/objection.webp'
import { useStore } from '@/store'
import { socket } from '@/utils/socket'
import { gridObjection, type GridObjectionPayload } from '@shared/messages/gridFlags'
import { type ReactElement, useEffect, useRef, useState } from 'react'
import { FaBalanceScale } from 'react-icons/fa'

/** Short on purpose: the song goes on behind. */
const IMAGE_MS = 2600
const ADMIN_MESSAGE_MS = 4000

/**
 * Shows an objection to the right people: the big image on musicians' iPads (the one who objected
 * included), a short message for the admin, nothing for singers.
 */
export function ObjectionLayer(): ReactElement | null {
  const { isAdmin, guestRole } = useStore()
  const [shown, setShown] = useState<GridObjectionPayload | null>(null)
  const timer = useRef<number | null>(null)

  useEffect(() => () => {
    if (timer.current != null) window.clearTimeout(timer.current)
  }, [])

  gridObjection.client.useMessage(
    socket,
    (payload) => {
      if (!isAdmin && guestRole !== 'musicien') return
      setShown(payload)
      if (timer.current != null) window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setShown(null), isAdmin ? ADMIN_MESSAGE_MS : IMAGE_MS)
    },
    [isAdmin, guestRole]
  )

  if (!shown) return null

  if (isAdmin) {
    return (
      <div
        role="status"
        data-objection-admin
        className="pointer-events-none fixed right-6 top-20 z-50 rounded-md bg-stone-800 px-4 py-2 text-sm text-white shadow-lg"
      >
        <FaBalanceScale aria-hidden className="mr-1 inline" /> <b>Objection !</b> {shown.name}
        {shown.section ? ` · ${shown.section}` : ''}
      </div>
    )
  }

  return (
    <div
      data-objection-image
      onClick={() => setShown(null)}
      className="objection-overlay fixed inset-0 z-[100] flex cursor-pointer flex-col items-center justify-center bg-black/80"
    >
      <img src={image} alt="Objection votre honneur" className="objection-slam max-h-[75vh] max-w-[88vw] rounded-lg" />
      <div className="objection-pop mt-4 text-center text-2xl font-black uppercase tracking-wide text-white sm:text-4xl">
        Objection de {shown.name} !
      </div>
      <div className="objection-timer absolute bottom-0 left-0 h-1 bg-white/60" />
    </div>
  )
}
