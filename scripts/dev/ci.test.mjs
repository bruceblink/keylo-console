import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { browserTestOnly, ciChecks, readMatrixChanges, uiChecks } from './ci.mjs'

const change = (path, status = 'M') => ({ path, status })
const browser = change('apps/admin/src/components/admin-components.browser.test.tsx')
const e2e = change('apps/admin/e2e/departments.spec.ts', 'A')

await test('only browser or E2E test edits can omit backend work', () => {
  for (const changes of [[browser], [browser, e2e, change('docs/testing.md')], [e2e]]) {
    assert.equal(browserTestOnly(changes), true)
    assert.deepEqual(ciChecks(changes), {
      full: false,
      units: false,
      tools: false,
      buildNative: false,
      native: false,
      pdf: false,
      matrixNative: false,
    })
  }
})

await test('unknown, deleted, setup, fixture, production, configuration, shared changes and missing diff stay full', () => {
  for (const changes of [
    undefined,
    [],
    [change('docs/testing.md')],
    [change(browser.path, 'D')],
    [browser, change('apps/admin/e2e/auth.setup.spec.ts')],
    [browser, change('apps/admin/e2e/fixtures/mock-api.ts')],
    [browser, change('apps/admin/src/components/data-table.tsx')],
    [browser, change('libs/contract/src/domains/users/index.ts')],
    [browser, change('apps/admin/playwright.config.ts')],
    [browser, change('apps/admin/vitest.browser.config.ts')],
    [browser, change('.github/workflows/ci.yml')],
    [browser, change('unknown.txt')],
  ]) {
    assert.equal(browserTestOnly(changes), false)
    const plan = ciChecks(changes)
    assert.equal(plan.units, true)
    assert.equal(plan.buildNative, true)
    assert.equal(plan.pdf, true)
  }
})

await test('malformed CI diff fails closed and valid null-delimited diff retains status', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'console-ci-test-'))
  try {
    const path = join(dir, 'changes')
    await writeFile(path, 'M\0' + browser.path + '\0A\0' + e2e.path + '\0')
    assert.deepEqual(await readMatrixChanges(path), [browser, e2e])
    await Promise.all(
      ['M\0', 'M\0' + browser.path, 'R100\0x\0y\0', ''].map(async (invalid, index) => {
        const invalidPath = join(dir, 'invalid-' + index)
        await writeFile(invalidPath, invalid)
        const changes = await readMatrixChanges(invalidPath)
        assert.equal(changes, undefined)
        assert.equal(ciChecks(changes).units, true)
      }),
    )
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

await test('CI selection or workflow changes require the complete browser and end-to-end suite', async () => {
  const expected = [
    ['--filter', '@likanug-console/admin', 'test:browser'],
    ['--filter', '@likanug-console/admin', 'test:e2e'],
  ]
  const plans = await Promise.all([
    uiChecks(undefined),
    uiChecks([change('.github/workflows/ci.yml')]),
    uiChecks([change('scripts/dev/ci.mjs')]),
    uiChecks([change('scripts/dev/ci.test.mjs')]),
  ])
  plans.forEach((plan) => assert.deepEqual(plan, expected))
})
