// Fake Behringer XR18 on the network (OSC/UDP 10024) to try "Mon retour" without the real mixer.
// Usage: node scripts/fake-xr18.mjs [port]   then, in HappiKaraoke admin settings, switch the retours on
// (it is found automatically, or enter 127.0.0.1 as the mixer IP).
import { build } from 'esbuild'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const out = resolve('node_modules/.cache/karaoke-fake-xr18/fake.mjs')
await mkdir(resolve('node_modules/.cache/karaoke-fake-xr18'), { recursive: true })
await build({
  stdin: {
    contents: `
      import { FakeXr18 } from './tests/support/fakeXr18'
      const fake = new FakeXr18()
      const port = Number(process.argv[2]) || 10024
      await fake.start(port, '0.0.0.0')
      console.log('Fake XR18 listening on UDP ' + port + ' (Ctrl+C to stop)')
      let seen = 0
      setInterval(() => {
        for (const m of fake.received.slice(seen)) if (m.args.length) console.log(m.address, m.args.map((a) => a.value).join(' '))
        seen = fake.received.length
      }, 200)
    `,
    resolveDir: resolve('.'),
    loader: 'ts'
  },
  outfile: out,
  bundle: true,
  format: 'esm',
  platform: 'node',
  tsconfig: 'tsconfig.web.json',
  logLevel: 'warning'
})
await import(pathToFileURL(out).href)
