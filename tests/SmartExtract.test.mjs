import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'

const script = readFileSync(new URL('../script/SmartExtract.js', import.meta.url), 'utf8')

function makePath(base) {
  return {
    value: String(base),
    add(name) {
      this.value = this.value.replace(/[\\/]+$/, '') + '/' + String(name)
      return this
    },
    toString() {
      return this.value
    }
  }
}

function makeEnumerator({ items = [], error = 0, completeAfterLast = false } = {}) {
  let index = 0
  let complete = false
  let closed = false
  return {
    get complete() {
      return complete
    },
    get error() {
      return typeof error === 'function' ? error() : error
    },
    next() {
      if (index >= items.length) {
        complete = true
        return null
      }
      const item = items[index++]
      if (completeAfterLast && index >= items.length) complete = true
      return item
    },
    close() {
      closed = true
    },
    wasClosed() {
      return closed
    }
  }
}

function createContext(options = {}) {
  const logs = []
  const existing = new Set(options.existing || [])
  const readDirCalls = []
  const fsUtil = {
    readDir(path) {
      readDirCalls.push(String(path))
      if (options.readDirError) throw options.readDirError
      return options.makeEnumerator ? options.makeEnumerator(path) : makeEnumerator()
    },
    getErrorMsg(code) {
      if (options.getErrorMsg) return options.getErrorMsg(code)
      return '错误 ' + code
    },
    newPath(base) {
      return makePath(base)
    },
    exists(path) {
      return existing.has(String(path))
    }
  }

  const context = {
    Script: { config: {} },
    DOpus: {
      output(message, isError) {
        logs.push({ message: String(message), isError: !!isError })
      },
      fsUtil() {
        return fsUtil
      },
      dlg() {
        return {
          request() {
            return options.request ? options.request.apply(null, arguments) : 1
          }
        }
      }
    }
  }

  vm.createContext(context)
  vm.runInContext(script, context)
  return { context, logs, existing, readDirCalls, fsUtil }
}

function makeCommand(options = {}) {
  const commands = []
  const files = []
  Object.defineProperty(files, 'count', { get: () => files.length })
  const cmd = {
    files,
    clearFiles() {
      files.length = 0
    },
    clearFailed() {
      for (const file of files) file.failed = false
    },
    addFile(path) {
      files.push({ path: String(path), failed: false })
      return files.length
    },
    setDest() {},
    setModifier() {},
    runCommand(line) {
      commands.push(String(line))
      return options.onRun ? options.onRun(String(line), cmd) : 1
    }
  }
  return { cmd, commands }
}

const folder = { name: 'E10_流程图增强_单应用模块化', is_dir: true }
const file1 = { name: 'a.txt', is_dir: false }
const file2 = { name: 'b.txt', is_dir: false }
const metadata = { name: '__MACOSX', is_dir: true }

test('analyzeArchive: 单根条目 + error 18 视为正常结束', () => {
  for (const completeAfterLast of [false, true]) {
    const enumerator = makeEnumerator({ items: [folder], error: 18, completeAfterLast })
    const { context, logs } = createContext({ makeEnumerator: () => enumerator })
    const result = context.analyzeArchive('C:/playground/测试.zip', false)

    assert.equal(result.rootCount, 1)
    assert.equal(result.hasRootFolder, true)
    assert.equal(result.isSingleFile, false)
    assert.equal(result.rootItemName, folder.name)
    assert.equal(logs.length, 0)
    assert.equal(enumerator.wasClosed(), true)
  }
})

test('analyzeArchive: 字符串 "18" 也视为正常结束', () => {
  const enumerator = makeEnumerator({ items: [folder], error: '18' })
  const { context } = createContext({ makeEnumerator: () => enumerator })
  const result = context.analyzeArchive('C:/playground/测试.zip', false)

  assert.equal(result.rootCount, 1)
  assert.equal(result.hasRootFolder, true)
})

test('analyzeArchive: 多根条目 + 残留 error 18 仍正常识别', () => {
  const enumerator = makeEnumerator({ items: [file1, file2], error: 18 })
  const { context, logs } = createContext({ makeEnumerator: () => enumerator })
  const result = context.analyzeArchive('C:/playground/测试.zip', false)

  assert.equal(result.rootCount, 2)
  assert.equal(result.hasRootFolder, false)
  assert.equal(logs.length, 0)
})

test('analyzeArchive: 已读到条目时忽略残留的其他错误码', () => {
  const enumerator = makeEnumerator({ items: [folder], error: 5 })
  const { context, logs } = createContext({ makeEnumerator: () => enumerator })
  const result = context.analyzeArchive('C:/playground/测试.zip', false)

  assert.equal(result.rootCount, 1)
  assert.equal(result.hasRootFolder, true)
  assert.equal(logs.length, 0)
})

test('analyzeArchive: 空包 + error 18 跳过', () => {
  const enumerator = makeEnumerator({ items: [], error: 18 })
  const { context, logs } = createContext({ makeEnumerator: () => enumerator })
  const result = context.analyzeArchive('C:/playground/empty.zip', false)

  assert.equal(result, null)
  assert.equal(logs.length, 1)
  assert.match(logs[0].message, /压缩包为空/)
  assert.equal(logs[0].isError, false)
})

test('analyzeArchive: 空包 + error 0 跳过', () => {
  const enumerator = makeEnumerator({ items: [], error: 0 })
  const { context, logs } = createContext({ makeEnumerator: () => enumerator })
  const result = context.analyzeArchive('C:/playground/empty.zip', false)

  assert.equal(result, null)
  assert.match(logs[0].message, /压缩包为空/)
})

test('analyzeArchive: 零条目 + 非结束错误码报告读取失败', () => {
  const enumerator = makeEnumerator({ items: [], error: 5 })
  const { context, logs } = createContext({ makeEnumerator: () => enumerator })
  const result = context.analyzeArchive('C:/playground/broken.zip', false)

  assert.equal(result, undefined)
  assert.equal(logs.length, 1)
  assert.match(logs[0].message, /读取失败/)
  assert.match(logs[0].message, /错误码 5/)
  assert.equal(logs[0].isError, true)
})

test('analyzeArchive: 负的 Opus 错误码也能格式化', () => {
  const enumerator = makeEnumerator({ items: [], error: -12 })
  const { context, logs } = createContext({
    makeEnumerator: () => enumerator,
    getErrorMsg() {
      throw new Error('no localized text')
    }
  })
  const result = context.analyzeArchive('C:/playground/broken.zip', false)

  assert.equal(result, undefined)
  assert.match(logs[0].message, /错误码 -12/)
})

test('analyzeArchive: 仅系统元数据且忽略元数据时跳过', () => {
  const enumerator = makeEnumerator({ items: [metadata], error: 18 })
  const { context, logs } = createContext({ makeEnumerator: () => enumerator })
  const result = context.analyzeArchive('C:/playground/junk.zip', true)

  assert.equal(result, null)
  assert.match(logs[0].message, /仅包含系统元数据/)
})

test('analyzeArchive: 忽略元数据后只剩一个真实根条目', () => {
  const enumerator = makeEnumerator({ items: [metadata, folder], error: 18 })
  const { context } = createContext({ makeEnumerator: () => enumerator })
  const result = context.analyzeArchive('C:/playground/content.zip', true)

  assert.equal(result.rootCount, 1)
  assert.equal(result.hasRootFolder, true)
  assert.equal(result.rootItemName, folder.name)
})

test('analyzeArchive: 不忽略元数据时元数据算作一个根条目', () => {
  const enumerator = makeEnumerator({ items: [metadata, folder], error: 18 })
  const { context } = createContext({ makeEnumerator: () => enumerator })
  const result = context.analyzeArchive('C:/playground/content.zip', false)

  assert.equal(result.rootCount, 2)
  assert.equal(result.hasRootFolder, false)
})

test('analyzeArchive: readDir 异常时报告读取失败', () => {
  const { context, logs } = createContext({ readDirError: new Error('boom') })
  const result = context.analyzeArchive('C:/playground/broken.zip', false)

  assert.equal(result, undefined)
  assert.match(logs[0].message, /读取失败/)
  assert.match(logs[0].message, /boom/)
})

test('formatFsError: 保留原始错误码和本地化文本', () => {
  const { context } = createContext({ getErrorMsg: code => '本地化错误 ' + code })

  assert.equal(context.formatFsError(-12), '本地化错误 -12 (错误码 -12)')
})

test('formatFsError: 没有本地化文本时仍保留错误码', () => {
  const { context } = createContext({
    getErrorMsg() {
      throw new Error('no text')
    }
  })

  assert.equal(context.formatFsError(-12), '(错误码 -12)')
})

test('escapeRenamePattern: 转义重命名通配符', () => {
  const { context } = createContext()

  assert.equal(context.escapeRenamePattern('普通名称'), '普通名称')
  assert.equal(
    context.escapeRenamePattern("测试[1] (x)#a'b"),
    "测试'[1'] '(x')'#a''b"
  )
})

test('determineStrategy: 强制取消嵌套且不重命名时直接解压', () => {
  const { context } = createContext()
  const structure = {
    rootCount: 1,
    hasRootFolder: true,
    isSingleFile: false,
    rootItemName: folder.name
  }
  const strategy = context.determineStrategy(structure, '测试', {
    wrapSingleFile: true,
    renameFolder: false,
    forceUnnest: true,
    ignoreMetadata: true
  })

  assert.equal(strategy.action, 'direct')
  assert.equal(strategy.needRename, false)
})

test('determineStrategy: 强制取消嵌套并重命名时使用压缩包名', () => {
  const { context } = createContext()
  const structure = {
    rootCount: 1,
    hasRootFolder: true,
    isSingleFile: false,
    rootItemName: folder.name
  }
  const strategy = context.determineStrategy(structure, '测试', {
    wrapSingleFile: true,
    renameFolder: true,
    forceUnnest: true,
    ignoreMetadata: true
  })

  assert.equal(strategy.action, 'direct')
  assert.equal(strategy.needRename, true)
  assert.equal(strategy.oldName, folder.name)
  assert.equal(strategy.newName, '测试')
})

test('adjustStrategyForConflicts: 旧目录存在时回退为子文件夹解压', () => {
  const { context } = createContext({ existing: ['/playground/Old'] })
  const strategy = {
    action: 'direct',
    needRename: true,
    oldName: 'Old',
    newName: 'New',
    description: 'rename'
  }
  const result = context.adjustStrategyForConflicts(strategy, '/playground')

  assert.equal(result.action, 'sub')
  assert.equal(result.needRename, false)
})

test('adjustStrategyForConflicts: 目标目录存在时回退为子文件夹解压', () => {
  const { context } = createContext({ existing: ['/playground/New'] })
  const strategy = {
    action: 'direct',
    needRename: true,
    oldName: 'Old',
    newName: 'New',
    description: 'rename'
  }
  const result = context.adjustStrategyForConflicts(strategy, '/playground')

  assert.equal(result.action, 'sub')
  assert.equal(result.needRename, false)
})

test('adjustStrategyForConflicts: 没有冲突时保持原策略', () => {
  const { context } = createContext()
  const strategy = {
    action: 'direct',
    needRename: true,
    oldName: 'Old',
    newName: 'New',
    description: 'rename'
  }
  const result = context.adjustStrategyForConflicts(strategy, '/playground')

  assert.equal(result.action, 'direct')
  assert.equal(result.needRename, true)
})

test('executeStrategy: 解压成功返回 true', () => {
  const { context, logs } = createContext()
  const { cmd, commands } = makeCommand({ onRun: () => 1 })
  const ok = context.executeStrategy(cmd, 'C:/playground/测试.zip', '/playground', {
    action: 'direct',
    needRename: false,
    oldName: '',
    newName: '',
    description: 'direct'
  })

  assert.equal(ok, true)
  assert.deepEqual(commands, ['COPY EXTRACT QUEUE=none'])
  assert.equal(logs.some(log => log.message.includes('解压成功')), true)
})

test('executeStrategy: sub 模式使用 EXTRACT=sub', () => {
  const { context } = createContext()
  const { cmd, commands } = makeCommand({ onRun: () => 1 })
  const ok = context.executeStrategy(cmd, 'C:/playground/测试.zip', '/playground', {
    action: 'sub',
    needRename: false,
    oldName: '',
    newName: '',
    description: 'sub'
  })

  assert.equal(ok, true)
  assert.deepEqual(commands, ['COPY EXTRACT=sub QUEUE=none'])
})

test('executeStrategy: 解压命令返回 0 时报失败', () => {
  const { context, logs } = createContext()
  const { cmd } = makeCommand({ onRun: () => 0 })
  const ok = context.executeStrategy(cmd, 'C:/playground/测试.zip', '/playground', {
    action: 'direct',
    needRename: false,
    oldName: '',
    newName: '',
    description: 'direct'
  })

  assert.equal(ok, false)
  assert.equal(logs.some(log => log.message.includes('解压失败')), true)
})

test('executeStrategy: 解压文件被标记 failed 时报失败', () => {
  const { context, logs } = createContext()
  const { cmd } = makeCommand({
    onRun(line, command) {
      if (line.startsWith('COPY')) command.files[0].failed = true
      return 1
    }
  })
  const ok = context.executeStrategy(cmd, 'C:/playground/测试.zip', '/playground', {
    action: 'direct',
    needRename: false,
    oldName: '',
    newName: '',
    description: 'direct'
  })

  assert.equal(ok, false)
  assert.equal(logs.some(log => log.message.includes('解压失败')), true)
})

test('executeStrategy: 重命名实际成功时返回 true', () => {
  const { context, existing, logs } = createContext()
  const { cmd, commands } = makeCommand({
    onRun(line) {
      if (line.startsWith('COPY')) {
        existing.add('/playground/Old')
        return 1
      }
      if (line.startsWith('RENAME')) {
        existing.delete('/playground/Old')
        existing.add('/playground/New')
        return 1
      }
      return 1
    }
  })
  const ok = context.executeStrategy(cmd, 'C:/playground/测试.zip', '/playground', {
    action: 'direct',
    needRename: true,
    oldName: 'Old',
    newName: 'New',
    description: 'rename'
  })

  assert.equal(ok, true)
  assert.equal(existing.has('/playground/New'), true)
  assert.equal(existing.has('/playground/Old'), false)
  assert.equal(logs.some(log => log.message.includes('重命名成功')), true)

  const renameLine = commands.find(line => line.startsWith('RENAME'))
  assert.match(renameLine, /^RENAME PATTERN="\*" TO="New" TYPE=dirs WHENEXISTS=ask NOFILEINFO$/)
  assert.equal(renameLine.includes('FROM='), false)
})

test('executeStrategy: 命令返回非零但重命名未发生时必须报失败', () => {
  const { context, existing, logs } = createContext()
  const { cmd } = makeCommand({
    onRun(line) {
      if (line.startsWith('COPY')) existing.add('/playground/Old')
      return 1
    }
  })
  const ok = context.executeStrategy(cmd, 'C:/playground/测试.zip', '/playground', {
    action: 'direct',
    needRename: true,
    oldName: 'Old',
    newName: 'New',
    description: 'rename'
  })

  assert.equal(ok, false)
  assert.equal(existing.has('/playground/Old'), true)
  assert.equal(existing.has('/playground/New'), false)
  assert.equal(logs.some(log => log.message.includes('重命名失败')), true)
})

test('executeStrategy: 重命名文件被标记 failed 时报失败', () => {
  const { context, existing, logs } = createContext()
  const { cmd } = makeCommand({
    onRun(line, command) {
      if (line.startsWith('COPY')) {
        existing.add('/playground/Old')
        return 1
      }
      if (line.startsWith('RENAME')) {
        command.files[0].failed = true
        existing.delete('/playground/Old')
        existing.add('/playground/New')
        return 1
      }
      return 1
    }
  })
  const ok = context.executeStrategy(cmd, 'C:/playground/测试.zip', '/playground', {
    action: 'direct',
    needRename: true,
    oldName: 'Old',
    newName: 'New',
    description: 'rename'
  })

  assert.equal(ok, false)
  assert.equal(logs.some(log => log.message.includes('重命名失败')), true)
})

test('executeStrategy: 解压后找不到原根文件夹时报失败', () => {
  const { context, logs } = createContext()
  const { cmd } = makeCommand({ onRun: () => 1 })
  const ok = context.executeStrategy(cmd, 'C:/playground/测试.zip', '/playground', {
    action: 'direct',
    needRename: true,
    oldName: 'Old',
    newName: 'New',
    description: 'rename'
  })

  assert.equal(ok, false)
  assert.equal(logs.some(log => log.message.includes('未找到解压出的根文件夹')), true)
})

test('executeStrategy: 特殊字符名称使用转义后的 TO', () => {
  const { context, existing } = createContext()
  const newName = "测试[1] (x)#a'b"
  const { cmd, commands } = makeCommand({
    onRun(line) {
      if (line.startsWith('COPY')) {
        existing.add('/playground/Old')
        return 1
      }
      if (line.startsWith('RENAME')) {
        existing.delete('/playground/Old')
        existing.add('/playground/' + newName)
        return 1
      }
      return 1
    }
  })
  const ok = context.executeStrategy(cmd, 'C:/playground/测试.zip', '/playground', {
    action: 'direct',
    needRename: true,
    oldName: 'Old',
    newName: newName,
    description: 'rename'
  })

  assert.equal(ok, true)
  const renameLine = commands.find(line => line.startsWith('RENAME'))
  assert.equal(
    renameLine,
    "RENAME PATTERN=\"*\" TO=\"测试'[1'] '(x')'#a''b\" TYPE=dirs WHENEXISTS=ask NOFILEINFO"
  )
})

test('executeStrategy: setModifier 不可用时仍能重命名', () => {
  const { context, existing } = createContext()
  const { cmd } = makeCommand({
    onRun(line) {
      if (line.startsWith('COPY')) {
        existing.add('/playground/Old')
        return 1
      }
      if (line.startsWith('RENAME')) {
        existing.delete('/playground/Old')
        existing.add('/playground/New')
        return 1
      }
      return 1
    }
  })
  cmd.setModifier = () => {
    throw new Error('unsupported')
  }
  const ok = context.executeStrategy(cmd, 'C:/playground/测试.zip', '/playground', {
    action: 'direct',
    needRename: true,
    oldName: 'Old',
    newName: 'New',
    description: 'rename'
  })

  assert.equal(ok, true)
})

test('detectStrategyConflict: sub checks the archive-named folder', () => {
  const { context } = createContext({ existing: ['/playground/测试'] })
  const result = context.detectStrategyConflict(
    { action: 'sub', needRename: false, oldName: '', newName: '' },
    '/playground',
    '测试',
    { rootNames: [] }
  )
  assert.equal(result.hasConflict, true)
  assert.equal(result.paths.join('|'), '/playground/测试')
})

test('detectStrategyConflict: direct checks every root name', () => {
  const { context } = createContext({ existing: ['/playground/b.txt'] })
  const result = context.detectStrategyConflict(
    { action: 'direct', needRename: false, oldName: '', newName: '' },
    '/playground',
    '测试',
    { rootNames: ['a.txt', 'b.txt'] }
  )
  assert.equal(result.hasConflict, true)
  assert.equal(result.paths.join('|'), '/playground/b.txt')
})

test('detectStrategyConflict: an explicit destination skips preflight', () => {
  const { context } = createContext({ existing: ['/playground/测试'] })
  const result = context.detectStrategyConflict(
    { action: 'direct', needRename: false, oldName: '', newName: '', destinationPath: '/playground/测试 (2)' },
    '/playground',
    '测试',
    { rootNames: ['a.txt'] }
  )
  assert.equal(result.hasConflict, false)
})

test('executeStrategy: replace and skip policies produce explicit WHENEXISTS', () => {
  const { context } = createContext()
  const replace = makeCommand({ onRun: () => 1 })
  context.executeStrategy(replace.cmd, 'C:/playground/测试.zip', '/playground', {
    action: 'direct', needRename: false, oldName: '', newName: '', description: 'direct'
  }, 'replace')
  assert.deepEqual(replace.commands, ['COPY EXTRACT QUEUE=none WHENEXISTS=replace,merge'])

  const skip = makeCommand({ onRun: () => 1 })
  context.executeStrategy(skip.cmd, 'C:/playground/测试.zip', '/playground', {
    action: 'direct', needRename: false, oldName: '', newName: '', description: 'direct'
  }, 'skip')
  assert.deepEqual(skip.commands, ['COPY EXTRACT QUEUE=none WHENEXISTS=skip'])
})

test('makeUniqueFolderName: finds the next free suffix', () => {
  const { context } = createContext({ existing: ['/playground/测试 (2)', '/playground/测试 (3)'] })
  assert.equal(context.makeUniqueFolderName('/playground', '测试'), '测试 (4)')
})

test('createDestinationFolder: verifies the folder exists after CreateFolder', () => {
  const { context, existing } = createContext()
  const { cmd, commands } = makeCommand({
    onRun(line) {
      if (line === 'CreateFolder NAME="/playground/新建"') existing.add('/playground/新建')
      return 1
    }
  })
  assert.equal(context.createDestinationFolder(cmd, '/playground/新建'), true)
  assert.deepEqual(commands, ['CreateFolder NAME="/playground/新建"'])
})

test('promptExtractConflict: returns the selected three-button index', () => {
  const { context } = createContext({ request: () => 2 })
  assert.equal(context.promptExtractConflict(['/playground/a']), 2)
})
