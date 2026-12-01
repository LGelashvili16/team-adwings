import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

const lintablePattern = /\.(?:[cm]?[jt]sx?)$/
const ignoredPrefixPattern = /^(?:\.agents\/|\.output\/|src\/routeTree\.gen\.ts$)/

function run(command, args) {
  const result = spawnSync(command, args, { stdio: 'inherit' })
  if (result.error) {
    console.error(result.error.message)
    process.exit(1)
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1)
  }
}

function resolveBin(pkg, binName) {
  const pkgDir = path.join(process.cwd(), 'node_modules', ...pkg.split('/'))
  const manifest = JSON.parse(
    readFileSync(path.join(pkgDir, 'package.json'), 'utf8'),
  )
  const rel =
    typeof manifest.bin === 'string' ? manifest.bin : manifest.bin?.[binName]
  if (typeof rel !== 'string') {
    console.error(`Could not resolve binary "${binName}" from ${pkg}.`)
    process.exit(1)
  }
  return path.join(pkgDir, rel)
}

function runNodeBin(pkg, binName, args) {
  run(process.execPath, [resolveBin(pkg, binName), ...args])
}

function stagedFiles() {
  const result = spawnSync(
    'git',
    ['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z'],
    { encoding: 'utf8' },
  )
  if (result.error || result.status !== 0) {
    console.error(result.stderr || 'Failed to read staged files.')
    process.exit(1)
  }
  return result.stdout
    .split('\0')
    .map((file) => file.trim())
    .filter((file) => file.length > 0 && existsSync(file))
}

function runPreCommit() {
  const files = stagedFiles()
  if (files.length === 0) return

  const lintable = files.filter(
    (file) => lintablePattern.test(file) && !ignoredPrefixPattern.test(file),
  )
  if (lintable.length > 0) {
    console.log(`[pre-commit] Linting ${lintable.length} staged file(s)...`)
    runNodeBin('eslint', 'eslint', lintable)
  }

  const srcFiles = lintable.filter((file) => file.startsWith('src/'))
  if (srcFiles.length > 0) {
    console.log(
      `[pre-commit] Running Vitest tests related to ${srcFiles.length} staged src file(s)...`,
    )
    runNodeBin('vitest', 'vitest', [
      'related',
      '--run',
      '--passWithNoTests',
      ...srcFiles,
    ])
  }

  const schemaChanged = files.some(
    (file) =>
      file.startsWith('drizzle/') || file.startsWith('src/db/schema/'),
  )
  if (schemaChanged) {
    console.log('[pre-commit] Checking Drizzle migrations...')
    runNodeBin('drizzle-kit', 'drizzle-kit', ['check'])
  }
}

function runPrePush() {
  console.log('[pre-push] Running full CI checks (lint, tsc, db:check, test)...')
  runNodeBin('eslint', 'eslint', [])
  runNodeBin('@typescript/native', 'tsc', ['--noEmit'])
  runNodeBin('drizzle-kit', 'drizzle-kit', ['check'])
  runNodeBin('vitest', 'vitest', ['run'])
}

const mode = process.argv[2]
if (mode === 'pre-commit') {
  runPreCommit()
} else if (mode === 'pre-push') {
  runPrePush()
} else {
  console.error('Usage: node scripts/git-hooks.mjs <pre-commit|pre-push>')
  process.exit(1)
}
