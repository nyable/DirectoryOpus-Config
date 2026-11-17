import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'

const script = readFileSync(new URL('../rename/RenameWithDateTime.js', import.meta.url), 'utf8')

function createContext() {
  const logs = []
  const context = {
    DOpus: {
      output(message) {
        logs.push(String(message))
      },
      create() {
        return {
          date() {
            return { format: () => '20260212' }
          },
          vector(...items) {
            return items
          }
        }
      }
    }
  }
  vm.createContext(context)
  vm.runInContext(script.replace(/^\uFEFF/, ''), context)
  return { context, logs }
}

test('patternToRegex: supports single-letter numeric tokens', () => {
  const { context } = createContext()
  assert.equal(context.patternToRegex('yyyy-M-d'), '\\d{4}-\\d{1,2}-\\d{1,2}')
})

test('patternToRegex: strips A#/D#/T# prefixes', () => {
  const { context } = createContext()
  assert.equal(context.patternToRegex('A#yyyyMMdd_HHmmss'), '\\d{4}\\d{2}\\d{2}_\\d{2}\\d{2}\\d{2}')
  assert.equal(context.patternToRegex('D#yyyy'), '\\d{4}')
})

test('patternToRegex: text tokens disable automatic replacement', () => {
  const { context } = createContext()
  assert.equal(context.patternToRegex('ddd yyyy-MM-dd'), null)
  assert.equal(context.patternToRegex('MMMM'), null)
})

test('normalizeChoice: accepts number, Vector and label', () => {
  const { context } = createContext()
  const labels = ['A', 'B']
  assert.equal(context.normalizeChoice(1, labels), 1)
  assert.equal(context.normalizeChoice([1, 'A', 'B'], labels), 1)
  assert.equal(context.normalizeChoice('B', labels), 1)
  assert.equal(context.normalizeChoice('1', labels), 1)
})

test('formatHasUnsafeFlag: N and millisecond M disable auto-replace', () => {
  const { context } = createContext()
  assert.equal(context.formatHasUnsafeFlag('Nyyyy-MM-dd'), true)
  assert.equal(context.formatHasUnsafeFlag('A#MHH:mm:ss'), true)
  assert.equal(context.formatHasUnsafeFlag('A#Iyyyy-MM-dd'), false)
  assert.equal(context.formatHasUnsafeFlag('A#MMdd'), false)
})

test('OnGetNewName: replaces a suffix date without leaving separators', () => {
  const { context } = createContext()
  const result = context.OnGetNewName({
    item: { name_stem: 'test_20250101', ext: '.txt' },
    custom: {
      DATE_FORMAT: 0,
      POSITION: 0,
      SEPARATOR: '_',
      AUTO_REPLACE: true,
      CUSTOM_FORMAT: ''
    }
  })
  assert.equal(result, 'test_20260212.txt')
})

test('OnGetNewName: replaces a prefix date', () => {
  const { context } = createContext()
  const result = context.OnGetNewName({
    item: { name_stem: '20250101_test', ext: '.txt' },
    custom: {
      DATE_FORMAT: 0,
      POSITION: 1,
      SEPARATOR: '_',
      AUTO_REPLACE: true,
      CUSTOM_FORMAT: ''
    }
  })
  assert.equal(result, '20260212_test.txt')
})

test('OnGetNewName: text token keeps the old stem and warns once', () => {
  const { context, logs } = createContext()
  const custom = {
    DATE_FORMAT: 7,
    POSITION: 0,
    SEPARATOR: '_',
    AUTO_REPLACE: true,
    CUSTOM_FORMAT: 'ddd yyyy-MM-dd'
  }
  const first = context.OnGetNewName({
    item: { name_stem: 'test_20250101', ext: '.txt' },
    custom
  })
  const second = context.OnGetNewName({
    item: { name_stem: 'other_20250101', ext: '.txt' },
    custom
  })
  assert.equal(first, 'test_20250101_20260212.txt')
  assert.equal(second, 'other_20250101_20260212.txt')
  assert.equal(logs.filter(line => line.includes('文本 token')).length, 1)
})

test('OnGetNewName: empty stem does not leave a leading separator', () => {
  const { context } = createContext()
  const result = context.OnGetNewName({
    item: { name_stem: '_20250101', ext: '.txt' },
    custom: {
      DATE_FORMAT: 0,
      POSITION: 0,
      SEPARATOR: '_',
      AUTO_REPLACE: true,
      CUSTOM_FORMAT: ''
    }
  })
  assert.equal(result, '20260212.txt')
})
