import type { NetworkAddress } from '@shared/lib/network/address'
import { createEndpoint } from '@shared/types/endpoints'

/** Where guests can reach this computer right now (asked each time the QR code is shown). */
export const fetchNetworkAddress = createEndpoint<unknown, NetworkAddress>({
  method: 'get',
  url: '/network-address',
  handler: async (_, res) => {
    const { getNetworkAddress } = await import('@shared/lib/network/address')
    const { config } = await import('@shared/config')
    res.status(200).json(getNetworkAddress(config.PORT))
  }
})
