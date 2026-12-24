import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const here = p => fileURLToPath(new URL(p, import.meta.url))
const run = (args, env = {}) => spawnSync(process.execPath, [here('../cli.js'), ...args], { encoding: 'utf8', env: { ...process.env, GITHUB_ACTIONS: '', ...env } })

test('exit codes: 0 passes, 1 fails, 2 is misuse', () => {
  assert.equal(run([here('fixtures/passes.css')]).status, 0)
  assert.equal(run([here('fixtures/fails.css')]).status, 1)
  assert.equal(run([]).status, 2)
  assert.equal(run([here('../ui/preview.js')]).status, 2)
})

test('--fix writes a file that then passes', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'theme-')), 'globals.css')
  copyFileSync(here('fixtures/fails.css'), file)
  assert.equal(run([file, '--fix']).status, 0)
  assert.equal(run([file]).status, 0)
})

test('on GitHub, each failure points at the line to change', () => {
  const file = here('fixtures/fails.css'), out = run([file], { GITHUB_ACTIONS: 'true' }).stdout
  const line = readFileSync(file, 'utf8').split('\n').findIndex(l => l.includes('--muted-foreground')) + 1
  assert.match(out, new RegExp(`::error file=.*fails\\.css,line=${line},title=Contrast 4\\.34 to 1 in light mode::muted-foreground on muted needs 4\\.5\\. Set --muted-foreground to oklch\\(0\\.546 0 0\\)\\.`))
})
