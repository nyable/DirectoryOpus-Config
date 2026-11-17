import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'

const script = readFileSync(new URL('../script/YtDlpInvoke.js', import.meta.url), 'utf8')

function createContext(options = {}) {
  const logs = []
  const context = {
    DOpus: {
      output(message) {
        logs.push(String(message))
      },
      fsUtil() {
        return {
          getTempDirPath() {
            return 'C:\\Temp\\ytdlp\\abc'
          },
          exists() {
            return options.exists !== false
          },
          pathType() {
            return options.pathType || 'filesys'
          }
        }
      },
      dlg() {
        return { request: () => 1 }
      }
    }
  }
  vm.createContext(context)
  vm.runInContext(script.replace(/^\uFEFF/, ''), context)
  return { context, logs }
}

test('CreateTempPaths uses the auto-cleanup temp directory', () => {
  const { context } = createContext()
  const paths = context.CreateTempPaths({})
  assert.deepEqual(
    { outPath: paths.outPath, errPath: paths.errPath, fallback: paths.fallback },
    {
      outPath: 'C:\\Temp\\ytdlp\\abc\\out.txt',
      errPath: 'C:\\Temp\\ytdlp\\abc\\err.txt',
      fallback: false
    }
  )
})

test('GetOutputDirectory accepts a local filesystem tab', () => {
  const { context } = createContext({ pathType: 'filesys' })
  const result = context.GetOutputDirectory({
    func: { sourceTab: { path: 'C:\\Downloads' } }
  })
  assert.equal(result, 'C:\\Downloads')
})

test('GetOutputDirectory rejects virtual tabs', () => {
  const { context } = createContext({ pathType: 'ftp' })
  const result = context.GetOutputDirectory({
    func: { sourceTab: { path: 'ftp://example.com/files' } }
  })
  assert.equal(result, null)
})
