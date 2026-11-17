import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'

const script = readFileSync(new URL('../script/FileHashCompare.js', import.meta.url), 'utf8')

function createContext() {
  const context = { DOpus: {} }
  vm.createContext(context)
  vm.runInContext(script.replace(/^\uFEFF/, ''), context)
  return context
}

test('escapeTsvCell prefixes spreadsheet formulas', () => {
  const context = createContext()
  assert.equal(context.escapeTsvCell('=SUM(A1:A2)'), "'=SUM(A1:A2)")
  assert.equal(context.escapeTsvCell('+1'), "'+1")
  assert.equal(context.escapeTsvCell('-1'), "'-1")
  assert.equal(context.escapeTsvCell('@cmd'), "'@cmd")
})

test('escapeTsvCell quotes tabs, newlines and quotes', () => {
  const context = createContext()
  assert.equal(context.escapeTsvCell('a\tb'), '"a\tb"')
  assert.equal(context.escapeTsvCell('a\nb'), '"a\nb"')
  assert.equal(context.escapeTsvCell('a"b'), '"a""b"')
})

test('escapeTsvCell leaves normal names unchanged', () => {
  const context = createContext()
  assert.equal(context.escapeTsvCell('normal file.txt'), 'normal file.txt')
  assert.equal(context.escapeTsvCell(null), '')
})
