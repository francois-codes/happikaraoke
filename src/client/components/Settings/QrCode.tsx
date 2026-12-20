import { KEYS } from '@/lib/consts'
import { QR_JOIN_MARKER } from '@/lib/qrJoin'
import { useKeyboardShortcut } from '@/lib/useKeyboardShortcut'
import { useDispatch, useStore } from '@/store'
import { fetchNetworkAddress } from '@shared/endpoints/network'
import type { NetworkAddress } from '@shared/lib/network/address'
import { type ReactElement, useEffect, useState } from 'react'
import { IoQrCodeOutline } from 'react-icons/io5'
import QRCode from 'react-qr-code'
import { Link } from 'react-router-dom'
import { Modal } from '../Modal'
import { Button } from '../ui/button'

/** While the window is open, the address is asked again: the network may change (router → phone hotspot). */
const REFRESH_MS = 3000

type AddressKind = 'name' | 'ip'

function isNetworkAddress(value: unknown): value is NetworkAddress {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  return (
    (v.localName === null || typeof v.localName === 'string') &&
    (v.ip === null || typeof v.ip === 'string') &&
    typeof v.port === 'number'
  )
}

/** Fresh network address while `active`; null until the first answer. */
function useNetworkAddress(active: boolean): NetworkAddress | null {
  const [address, setAddress] = useState<NetworkAddress | null>(null)
  useEffect(() => {
    if (!active) return
    let cancelled = false
    async function refresh(): Promise<void> {
      try {
        const result: unknown = await fetchNetworkAddress.call()
        if (!cancelled && isNetworkAddress(result)) setAddress(result)
      } catch {
        // The server is this page's origin: if it does not answer, the last known address stays shown.
      }
    }
    void refresh()
    const timer = window.setInterval(() => void refresh(), REFRESH_MS)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [active])
  return address
}

export function QrCode(): ReactElement {
  const { hostUrl, qrCodeOpen, searchOpen, aiSearchOpen, aiPreviewOpen, openAIKeyModalOpen } = useStore()
  const dispatch = useDispatch()
  const address = useNetworkAddress(qrCodeOpen)
  const [kind, setKind] = useState<AddressKind>('name')

  function setOpen(open: boolean): void {
    dispatch({ qrCodeOpen: open })
    if (open) setKind('name')
  }

  useKeyboardShortcut(
    {
      key: [KEYS.q],
      preventDefault: true,
      disable: () => searchOpen || aiSearchOpen || aiPreviewOpen || openAIKeyModalOpen,
      handler: () => {
        setOpen(!qrCodeOpen)
      }
    },
    [searchOpen, qrCodeOpen, aiSearchOpen, aiPreviewOpen, openAIKeyModalOpen]
  )

  const byName = address?.localName ? `http://${address.localName}:${address.port}` : null
  const byIp = address?.ip ? `http://${address.ip}:${address.port}` : null
  // Before the first answer, the address given at login (already computed on demand by the server).
  const shown = address ? (kind === 'ip' ? byIp : byName ?? byIp) : hostUrl || null
  // What the code really holds (the name may be unknown: then it is the IP whatever was chosen).
  const shownKind: AddressKind = address && (kind === 'ip' || !byName) ? 'ip' : 'name'
  const canChoose = !!byName && !!byIp
  const offline = address !== null && !address.ip

  // `?join=qr` marks a QR-code arrival: the device joins as a singer even if it was an admin before
  const linkUrl = shown ? `${shown}/?join=${QR_JOIN_MARKER}` : ''

  return (
    <Modal
      open={qrCodeOpen}
      onOpenChange={setOpen}
      trigger={
        <Button>
          <IoQrCodeOutline size={24} />
        </Button>
      }
      title="Rejoindre la session"
      desc="Flashez le code ci-dessous pour rejoindre la session sur un autre appareil"
    >
      {offline || !shown ? (
        <div className="flex flex-col items-center gap-2 p-4 text-center" data-qr-offline>
          <p className="font-semibold">Pas de réseau</p>
          <p className="text-sm text-muted-foreground">
            Connecte cet ordinateur au Wi-Fi des iPads (routeur ou partage de connexion) : le code apparaîtra tout seul.
          </p>
        </div>
      ) : (
        <div className="gap-4 flex flex-col items-center p-4">
          {/* Which address the code holds, at a glance: the name (same everywhere) or the IP (fallback). */}
          <div role="radiogroup" aria-label="Adresse du code" className="flex rounded-md border p-0.5 text-sm" data-qr-kinds>
            {(['name', 'ip'] as const).map((k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={shownKind === k}
                disabled={!canChoose && shownKind !== k}
                onClick={() => setKind(k)}
                data-qr-kind={k}
                className={`rounded px-3 py-1 ${
                  shownKind === k ? 'bg-primary text-primary-foreground font-semibold' : 'text-muted-foreground disabled:opacity-40'
                }`}
              >
                {k === 'name' ? "Nom de l'ordinateur" : 'Adresse IP'}
              </button>
            ))}
          </div>
          <div className="w-full max-w-[352px] bg-white p-12">
            <QRCode
              value={linkUrl}
              bgColor="#FFFFFF"
              fgColor="#000000"
              style={{ display: 'block', height: 'auto', width: '100%' }}
            />
          </div>
          <Link target="_blank" to={linkUrl} data-qr-url className="break-all text-center">
            {`${shown}/join`}
          </Link>
          <p className="text-center text-sm text-muted-foreground" data-qr-hint>
            {shownKind === 'name'
              ? canChoose
                ? 'Même adresse sur tous les réseaux. Si le code ne marche pas, choisis « Adresse IP ».'
                : 'Même adresse sur tous les réseaux.'
              : byName
                ? 'Adresse de secours : elle peut changer d\'un réseau à l\'autre.'
                : 'Le nom de cet ordinateur est inconnu : adresse IP seulement.'}
          </p>
        </div>
      )}
    </Modal>
  )
}
