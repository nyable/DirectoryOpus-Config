import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'

const script = readFileSync(new URL('../rename/RenameToHash.js', import.meta.url), 'utf8')

function createContext(options = {}) {
  const calls = []
  const logs = []
  const context = {
    DOpus: {
      output(message) {
        logs.push(String(message))
      },
      fsUtil() {
        return {
          hash(path, type) {
            calls.push({ path, type })
            if (options.hashError) throw options.hashError
            return options.hashValue === undefined ? 'ABCDEF' : options.hashValue
          }
        }
      }
    }
  }
  vm.createContext(context)
  vm.runInContext(script.replace(/^\uFEFF/, ''), context)
  return { context, calls, logs }
}

function rename(context, hashType, extra = {}) {
  return context.OnGetNewName({
    item: { name: 'file.txt', name_stem: 'file', ext: '.txt', realpath: 'C:\\file.txt', is_dir: false },
    custom: {
      HASH_TYPE: hashType,
      KEEP_EXT: true,
      UPPERCASE: false,
      ...extra
    }
  })
}

test('dropdown index, Vector and label all select the same algorithm', () => {
  for (const value of [4, [4, 'MD5', 'SHA1', 'SHA256', 'SHA512', 'BLAKE3', 'CRC32'], 'BLAKE3']) {
    const { context, calls } = createContext()
    assert.equal(rename(context, value), 'abcdef.txt')
    assert.equal(calls[0].type, 'blake3')
  }
})

test('out-of-range dropdown index falls back to MD5', () => {
  const { context, calls } = createContext()
  assert.equal(rename(context, 99), 'abcdef.txt')
  assert.equal(calls[0].type, 'md5')
})

test('uppercase and keepExt are normalized as booleans', () => {
  const { context } = createContext()
  assert.equal(rename(context, 0, { UPPERCASE: 'yes', KEEP_EXT: false }), 'ABCDEF')
})

test('hash error returns the original name and logs a readable message', () => {
  const { context, logs } = createContext({ hashError: new Error('boom') })
  assert.equal(rename(context, 0), 'file.txt')
  assert.ok(logs.some(line => line.includes('boom')))
})
