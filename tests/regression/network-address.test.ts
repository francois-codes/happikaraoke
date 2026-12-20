import { test } from 'node:test'
import assert from 'node:assert/strict'
import { guestBaseUrl, pickLocalIp, toLocalName, type InterfaceAddress } from '../../src/shared/lib/network/address'

const v4 = (name: string, address: string, internal = false): InterfaceAddress => ({ name, address, family: 'IPv4', internal })

test('no network: never 127.0.0.1 nor a self-assigned address, so the QR code can say "Pas de réseau"', () => {
  assert.equal(pickLocalIp([v4('lo0', '127.0.0.1', true)]), null)
  assert.equal(pickLocalIp([v4('lo0', '127.0.0.1', true), v4('en0', '169.254.12.3')]), null)
  assert.equal(guestBaseUrl({ localName: null, ip: null, port: 8081 }), null)
})

test('Wi-Fi (en0) wins over VPN, Docker and other interfaces', () => {
  const entries = [
    v4('utun4', '10.8.0.2'),
    v4('bridge100', '192.168.64.1'),
    v4('en5', '192.168.1.20'),
    v4('en0', '192.168.8.137'),
    { name: 'en0', address: 'fe80::1', family: 'IPv6', internal: false }
  ]
  assert.equal(pickLocalIp(entries), '192.168.8.137')
})

test('phone hotspot or another network: whatever private address the Mac got', () => {
  assert.equal(pickLocalIp([v4('lo0', '127.0.0.1', true), v4('en0', '10.42.0.17')]), '10.42.0.17')
  assert.equal(pickLocalIp([{ name: 'en0', address: '172.20.10.3', family: 4, internal: false }]), '172.20.10.3')
})

test('Bonjour name: macOS LocalHostName gets .local, unusable names are refused', () => {
  assert.equal(toLocalName('Louiss-MacBook-Pro\n'), 'Louiss-MacBook-Pro.local')
  assert.equal(toLocalName('Louiss-MacBook-Pro.local'), 'Louiss-MacBook-Pro.local')
  assert.equal(toLocalName('localhost'), null)
  assert.equal(toLocalName('Mac de Louis'), null)
  assert.equal(toLocalName(''), null)
})

test('guests are sent to the name when known, else to the IP', () => {
  assert.equal(guestBaseUrl({ localName: 'Louiss-MacBook-Pro.local', ip: '192.168.8.137', port: 8081 }), 'http://Louiss-MacBook-Pro.local:8081')
  assert.equal(guestBaseUrl({ localName: null, ip: '192.168.8.137', port: 8081 }), 'http://192.168.8.137:8081')
})
