import { readFileSync, writeFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { experiments } from './registry'

// The learning site reads apps/web/experiments.json to link its lessons to these labs.
// After a change of the registry run: UPDATE_EXPERIMENTS=1 pnpm --filter @system-design/web test manifest
const file = new URL('../../experiments.json', import.meta.url)

it('experiments.json lists exactly the registered experiments', () => {
  const rows = experiments.entries.map(({ metadata: m }) => ({ id: m.id, title: m.title, summary: m.summary, minutes: m.estimatedMinutes, kind: m.kind }))
  if (process.env.UPDATE_EXPERIMENTS) writeFileSync(file, `${JSON.stringify(rows, null, 1)}\n`)
  expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(rows)
})
