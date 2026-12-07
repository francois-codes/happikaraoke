import { build } from 'esbuild'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'

const require = createRequire(import.meta.url)
await build({
  entryPoints: ['src/server/main.ts', 'src/server/preload.ts'],
  outdir: 'out/server', bundle: true, platform: 'node', packages: 'external',
  tsconfig: 'tsconfig.node.json', define: { 'process.env.NODE_ENV': '"test"' },
  plugins: [{ name: 'isolated-smoke-port', setup(build) {
    build.onLoad({ filter: /shared\/config\/index\.ts$/ }, async ({ path }) => ({
      contents: `${await readFile(path, 'utf8')}\nconfig.PORT = 18081`, loader: 'ts'
    }))
  } }]
})
// Fake XR18 for the "Mon retour" checks (the app talks to it on MIXER_PORT instead of 10024)
await build({
  entryPoints: ['tests/support/fakeXr18.ts'], outfile: 'node_modules/.cache/karaoke-fake-xr18/fake-xr18.cjs',
  bundle: true, platform: 'node', format: 'cjs', tsconfig: 'tsconfig.web.json', logLevel: 'warning'
})
const env = { ...process.env, KARAOKE_PROJECT_ROOT: process.cwd(), MIXER_PORT: '18024' }
delete env.ELECTRON_RUN_AS_NODE
const result = spawnSync(require('electron'), [resolve('tests/electron/smoke.cjs')], {
  stdio: 'inherit', env
})
process.exit(result.status ?? 1)
