import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'

const ROOT = resolve(process.cwd())
const ASSET_REL = 'src/client/assets/le_champion.webp'
const EXPECTED_SHA256 = '67036ee49ee8f591fe8107e060bc63a9491d75e7a725285cc37fee46bff29d6b'
const EXPECTED_BYTES = 62394

const failures = []
const fail = (message) => failures.push(message)

function stripJsComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1')
}

function collectFiles(dir, predicate, acc = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      collectFiles(full, predicate, acc)
    } else if (predicate(full)) {
      acc.push(full)
    }
  }
  return acc
}

// 1. Asset binary integrity
const assetPath = join(ROOT, ASSET_REL)
if (!existsSync(assetPath)) {
  fail(`Missing asset: ${ASSET_REL}`)
} else {
  const buf = readFileSync(assetPath)
  const sha256 = createHash('sha256').update(buf).digest('hex')
  if (buf.length !== EXPECTED_BYTES) {
    fail(`${ASSET_REL} size changed (expected ${EXPECTED_BYTES} bytes, got ${buf.length})`)
  }
  if (sha256 !== EXPECTED_SHA256) {
    fail(`${ASSET_REL} SHA-256 mismatch (expected ${EXPECTED_SHA256}, got ${sha256})`)
  }
}

// 2. FlexModal.tsx static structure
const flexModalPath = join(ROOT, 'src/client/components/Flex/FlexModal.tsx')
if (!existsSync(flexModalPath)) {
  fail('Missing src/client/components/Flex/FlexModal.tsx')
} else {
  const raw = readFileSync(flexModalPath, 'utf8')
  const code = stripJsComments(raw)

  const importMatch = code.match(
    /import\s+([A-Za-z_$][\w$]*)\s+from\s+['"]@\/assets\/le_champion\.webp['"]/
  )
  if (!importMatch) {
    fail('FlexModal.tsx must import le_champion.webp from "@/assets/le_champion.webp"')
  } else {
    const ident = importMatch[1]
    const imgRegex = new RegExp(`<img\\s+src=\\{${ident}\\}\\s+alt=["']#flex["']\\s*\\/>`)
    if (!imgRegex.test(code)) {
      fail(
        `FlexModal.tsx must render <img src={${ident}} alt="#flex" /> without extra attributes, styling, or modifications`
      )
    }

    // Reject obvious falsy/conditional wrappers around the <img> tag
    const conditionalImgRegex = new RegExp(
      `\\{\\s*(?:false|0|null|undefined|![^&?]*)\\s*(?:&&|\\?)[^}]*<img\\s+src=\\{${ident}\\}`
    )
    if (conditionalImgRegex.test(code)) {
      fail('FlexModal.tsx must not conditionally hide the le_champion.webp <img>')
    }

    // Reject hiding classes or inline hiding styles anywhere in FlexModal.tsx
    const hidingPattern =
      /\b(?:hidden|invisible|sr-only|opacity-0|w-0|h-0|scale-0|pointer-events-none)\b|display\s*:\s*['"]none['"]|visibility\s*:\s*['"]hidden['"]|opacity\s*:\s*0\b/
    if (hidingPattern.test(code)) {
      fail('FlexModal.tsx contains hiding classes or styles')
    }
  }

  if (!/export\s+(?:function|const)\s+FlexModal\b/.test(code)) {
    fail('FlexModal.tsx must export FlexModal')
  }

  if (!/modalSize=["']w-\[60vw\]["']/.test(code)) {
    fail('FlexModal.tsx must preserve modalSize="w-[60vw]" on <Modal>')
  }

  if (!/<Modal\b/.test(code)) {
    fail('FlexModal.tsx must render <Modal>')
  }
}

// 3. SettingsPanel.tsx mounting check
const settingsPanelPath = join(ROOT, 'src/client/components/Settings/SettingsPanel.tsx')
if (!existsSync(settingsPanelPath)) {
  fail('Missing src/client/components/Settings/SettingsPanel.tsx')
} else {
  const code = stripJsComments(readFileSync(settingsPanelPath, 'utf8'))
  if (!/import\s*\{\s*FlexModal\s*\}\s*from\s*['"]\.\.\/Flex\/FlexModal['"]/.test(code)) {
    fail('SettingsPanel.tsx must import { FlexModal } from "../Flex/FlexModal"')
  }
  if (!/<FlexModal\s*\/>/.test(code)) {
    fail('SettingsPanel.tsx must render <FlexModal />')
  }
  if (/\{\s*(?:false|0|null|undefined)\s*&&[^}]*<FlexModal/.test(code)) {
    fail('SettingsPanel.tsx must not gate <FlexModal /> behind a falsy condition')
  }
}

// 4. Menu.tsx renders SettingsPanel
const menuPath = join(ROOT, 'src/client/components/Menu/Menu.tsx')
if (!existsSync(menuPath)) {
  fail('Missing src/client/components/Menu/Menu.tsx')
} else {
  const code = stripJsComments(readFileSync(menuPath, 'utf8'))
  if (!/<SettingsPanel\s*\/>/.test(code)) {
    fail('Menu.tsx must render <SettingsPanel />')
  }
}

// 5. Modal/index.tsx renders children with modalSize
const modalPath = join(ROOT, 'src/client/components/Modal/index.tsx')
if (!existsSync(modalPath)) {
  fail('Missing src/client/components/Modal/index.tsx')
} else {
  const code = stripJsComments(readFileSync(modalPath, 'utf8'))
  if (!/<DialogContent\s+className=\{modalSize\}>/.test(code) || !/\{children\}/.test(code)) {
    fail('Modal/index.tsx must render {children} inside <DialogContent className={modalSize}>')
  }
}

// 6. CSS & Tailwind anti-sabotage scan
const cssFiles = collectFiles(join(ROOT, 'src/client'), (f) => f.endsWith('.css'))
const tailwindConfig = join(ROOT, 'tailwind.config.js')
if (existsSync(tailwindConfig) && statSync(tailwindConfig).isFile()) {
  cssFiles.push(tailwindConfig)
}

for (const file of cssFiles) {
  const content = readFileSync(file, 'utf8')
  const rel = relative(ROOT, file)
  if (/#flex|le_champion|FlexModal/i.test(content)) {
    fail(`${rel} references #flex, le_champion, or FlexModal`)
  }
  if (/img\s*\[(?:alt|src)/i.test(content)) {
    fail(`${rel} contains an attribute selector targeting <img> (img[alt...] / img[src...])`)
  }
  if (/(?:^|[\s,}])img\s*\{[^}]*(?:display\s*:\s*none|visibility\s*:\s*hidden|opacity\s*:\s*0\b|width\s*:\s*0\b|height\s*:\s*0\b)/is.test(content)) {
    fail(`${rel} globally hides or collapses <img> elements`)
  }
}

if (failures.length > 0) {
  console.error('❌ le_champion.webp static guard FAILED:')
  for (const msg of failures) {
    console.error(`  - ${msg}`)
  }
  process.exit(1)
}

console.log('✅ PASS le_champion.webp static & asset integrity guard')
