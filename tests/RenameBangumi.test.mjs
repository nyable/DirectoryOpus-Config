import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'

const script = readFileSync(new URL('../rename/ReNameBangumi.js', import.meta.url), 'utf8')

function createContext() {
  const logs = []
  const context = {
    DOpus: {
      output(message) {
        logs.push(String(message))
      }
    }
  }
  vm.createContext(context)
  vm.runInContext(script.replace(/^\uFEFF/, ''), context)
  return { context, logs }
}

function rename(context, stem, ext, season = '1') {
  return context.OnGetNewName({
    item: { name_stem: stem, name: stem + ext, ext },
    custom: { M_SEASON: season }
  })
}

test('README example has no leading space and no zero padding', () => {
  const { context } = createContext()
  assert.equal(
    rename(context, '[XXX组] K-ON!! [01][Ma10p_1080p][x265_flac_2aac]', '.ass'),
    'K-ON!! - S1E1.ass'
  )
})

test('Chinese episode marker uses the selected season', () => {
  const { context } = createContext()
  assert.equal(rename(context, '进击的巨人 第05话', '.mkv', '2'), '进击的巨人 - S2E5.mkv')
})

test('plain numeric episode keeps a separating space', () => {
  const { context } = createContext()
  assert.equal(rename(context, 'Title 05', '.mkv', '3'), 'Title - S3E5.mkv')
})

test('invalid season falls back to 1 and logs a warning', () => {
  const { context, logs } = createContext()
  assert.equal(rename(context, 'Title 05', '.mkv', 'bad'), 'Title - S1E5.mkv')
  assert.equal(logs.filter(line => line.includes('无效')).length, 1)
})

test('existing SxxExx is replaced globally', () => {
  const { context } = createContext()
  assert.equal(rename(context, 'Show - S1E01 - S1E02', '.mkv', '4'), 'Show - S4E01 - S4E02.mkv')
})
