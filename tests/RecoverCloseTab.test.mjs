import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'

const script = readFileSync(new URL('../script/RecoverCloseTab.js', import.meta.url), 'utf8')

function vector(items = []) {
  const value = [...items]
  Object.defineProperties(value, {
    count: { get: () => value.length },
    erase: { value: index => {
      assert.ok(index >= 0 && index < value.length, 'invalid Vector index')
      value.splice(index, 1)
    } },
    push_back: { value: item => value.push(item) }
  })
  return value
}

function vars() {
  const data = new Map()
  const metadata = new Map()
  const value = name => {
    if (!metadata.has(name)) metadata.set(name, { persist: false })
    return metadata.get(name)
  }
  value.Exists = name => data.has(name)
  value.Get = name => data.get(name)
  value.Set = (name, item) => data.set(name, item)
  value.Delete = name => { data.delete(name); metadata.delete(name) }
  return value
}

function environment(options = {}) {
  let nextHandle = 1
  let context
  const listers = vector()
  const commands = []
  const logs = []
  const failures = new Set()
  const uncertainPaths = new Set()
  let failWindow = false
  let missingWindowResult = false
  let closeDenied = false
  let missingTabResult = false
  let onCommand = null
  let source

  function newTab(lister, side, path, position) {
    const handle = String(nextHandle++)
    const tab = {
      path, right: side === 'right', lister, visible: false, vars: vars(),
      update() {}, toString: () => handle
    }
    const tabs = lister['tabs' + side]
    tabs.splice(position === undefined ? tabs.length : Math.min(position, tabs.length), 0, tab)
    if (!tabs.some(item => item.visible)) tab.visible = true
    return tab
  }

  function newLister(dual = 0, initial = ['DEFAULT', 'EXTRA']) {
    const handle = String(nextHandle++)
    const lister = {
      dual, tabsleft: vector(), tabsright: vector(), vars: vars(),
      update() {}, toString: () => handle
    }
    listers.push(lister)
    for (const path of initial) newTab(lister, 'left', path)
    if (dual) {
      newTab(lister, 'right', 'RIGHT_DEFAULT')
      newTab(lister, 'right', 'RIGHT_EXTRA')
    }
    lister.activeTab = lister.tabsleft[0]
    return lister
  }

  function command() {
    return {
      results: {}, sourceTab: null,
      setSourceTab(tab) { this.sourceTab = tab },
      setQualifiers(value) { assert.equal(value, 'none') },
      setModifier() {},
      runCommand(line) {
        commands.push(line)
        this.results = {}
        if (onCommand) onCommand(line, this)
        if (line.startsWith('GO NEW=')) {
          if (failWindow) return 0
          const dual = line.includes('dualhoriz') ? 2 : line.includes('dualvert') ? 1 : 0
          const lister = newLister(dual)
          if (!missingWindowResult) this.results.newlisters = vector([lister])
          return 1
        }
        const tab = this.sourceTab
        assert.ok(tab, 'commands must be explicitly bound to a source tab')
        const lister = tab.lister
        const path = /^GO PATH="([^"]*)"/.exec(line)?.[1]
        if (path !== undefined) {
          if (failures.has(path)) return 0
          const side = line.includes('OPENINRIGHT') ? 'right' : 'left'
          if (side === 'right' && !lister.dual) {
            lister.dual = 1
            newTab(lister, 'right', 'AUTO_DUAL_DEFAULT')
          }
          const positionArg = /TABPOS=(\w+)/.exec(line)?.[1]
          // Simulate the global "open next to active" preference unless overridden.
          const position = positionArg === 'last' ? undefined
            : positionArg !== undefined ? Number(positionArg)
              : Math.max(0, lister['tabs' + side].findIndex(item => item.visible)) + 1
          const created = newTab(lister, side, uncertainPaths.has(path) ? 'UNCONFIRMED' : path, position)
          if (!missingTabResult) this.results.newtabs = vector([created])
          if (!line.includes('nofocus')) {
            for (const item of lister['tabs' + side]) item.visible = item === created
            lister.activeTab = created
          }
          return 1
        }
        const close = /^GO TABCLOSE=([^,]+),force$/.exec(line)
        if (close) {
          const tabs = [...lister.tabsleft, ...lister.tabsright]
          const target = tabs.find(item => String(item) === close[1])
          assert.ok(target)
          context.OnCloseTab({ tab: target })
          if (options.closeOtherDuringCleanup) {
            context.OnCloseTab({ tab: source.tabsleft[0] })
          }
          if (closeDenied) return 0
          const sideTabs = target.right ? lister.tabsright : lister.tabsleft
          sideTabs.splice(sideTabs.indexOf(target), 1)
          if (!sideTabs.some(item => item.visible) && sideTabs.length) sideTabs[0].visible = true
          // A destroyed Tab's properties must not be read after closing it.
          target.vars = new Proxy({}, { get() { throw Error('closed Tab.vars accessed') } })
          return 1
        }
        const select = /^GO TABSELECT=\$(.+)$/.exec(line)
        if (select) {
          const target = [...lister.tabsleft, ...lister.tabsright].find(item => String(item) === select[1])
          if (!target) return 0
          for (const item of target.right ? lister.tabsright : lister.tabsleft) item.visible = item === target
          return 1
        }
        if (line.startsWith('SET DUAL=')) {
          lister.dual = line.endsWith('horiz') ? 2 : line.endsWith('vert') ? 1 : 0
          return 1
        }
        if (line.startsWith('SET SOURCE=')) {
          const tabs = line.endsWith('right') ? lister.tabsright : lister.tabsleft
          lister.activeTab = tabs.find(item => item.visible)
          return 1
        }
        throw Error('unhandled command: ' + line)
      }
    }
  }

  const scriptVars = vars()
  context = vm.createContext({
    Script: { vars: scriptVars, Vars: scriptVars, config: {
      MAX_CACHE_SIZE: 20, CACHE_PERSIST: false, NO_FOCUS_RECOVERED_TAB: true,
      ENABLE_LISTER_CACHE: true, MIN_SIZE_LISTER_CACHE_START: 2
    } },
    DOpus: {
      create: () => ({ vector, command }), listers,
      output: (message, error) => logs.push({ message, error }),
      dlg: () => ({ request: () => 1 })
    }
  })
  vm.runInContext(script, context)
  source = newLister(0, ['SOURCE'])
  const input = command()
  input.setSourceTab(source.tabsleft[0])
  const entries = () => Array.from(context.getCache(), raw => JSON.parse(raw))
  const appendTab = path => context.OnCloseTab({ tab: newTab(source, 'left', path) })
  const appendWindow = (left = ['A', 'B'], right = [], active = null) => context.appendCacheEntry({
    type: 'lister', left, right, active, visible: { left: left.length - 1, right: right.length - 1 },
    dual: right.length ? 2 : 0, time: Date.now()
  })
  const recover = id => context.recoverCacheId(input, id || entries()[0].id)
  return {
    context, entries, appendTab, appendWindow, recover, input, listers, source, commands, logs,
    failures, uncertainPaths, newTab, newLister,
    set failWindow(value) { failWindow = value },
    set missingWindowResult(value) { missingWindowResult = value },
    set closeDenied(value) { closeDenied = value },
    set missingTabResult(value) { missingTabResult = value },
    set onCommand(value) { onCommand = value }
  }
}

test('V2 migration preserves entries, IDs, duplicate paths and persistence', () => {
  const e = environment()
  e.context.Script.config.CACHE_PERSIST = true
  e.context.Script.vars.Set(e.context.CACHE_KEY, vector([
    JSON.stringify({ type: 'tab', path: 'A', time: 1 }),
    JSON.stringify({ type: 'lister', left: ['A', 'A'], right: [], time: 2 }),
    'broken JSON'
  ]))
  const first = e.entries()
  assert.equal(first.length, 3)
  assert.equal(first[1].left.length, 2)
  assert.equal(first[2].type, 'invalid')
  assert.equal(first[2].raw, 'broken JSON')
  assert.equal(new Set(first.map(item => item.id)).size, 3)
  assert.deepEqual(e.entries(), first)
  assert.equal(e.context.Script.vars(e.context.CACHE_KEY).persist, true)
  const snapshot = e.context.getCache()
  snapshot.erase(0)
  assert.equal(e.entries().length, 3)
})

test('duplicate IDs repaired and max capacity applied on read and append', () => {
  const e = environment()
  e.context.Script.vars.Set(e.context.CACHE_KEY, vector(['A', 'B'].map(path => JSON.stringify({ type: 'tab', path, id: 'same' }))))
  assert.notEqual(e.entries()[0].id, e.entries()[1].id)
  e.context.Script.config.MAX_CACHE_SIZE = 1
  assert.deepEqual(e.entries().map(item => item.path), ['B'])
  e.appendTab('C')
  assert.deepEqual(e.entries().map(item => item.path), ['C'])
})

test('first migration read and trimming read also return detached snapshots', () => {
  const e = environment()
  e.context.Script.vars.Set(e.context.CACHE_KEY, vector([
    JSON.stringify({ type: 'tab', path: 'A' }), JSON.stringify({ type: 'tab', path: 'B' })
  ]))
  const migrated = e.context.getCache()
  migrated.erase(0)
  assert.equal(e.entries().length, 2)
  e.context.Script.config.MAX_CACHE_SIZE = 1
  const trimmed = e.context.getCache()
  trimmed.erase(0)
  assert.deepEqual(e.entries().map(entry => entry.path), ['B'])
})

test('index resolution preserves compatibility and rejects out of range negatives', () => {
  const { context: c } = environment()
  assert.equal(c.resolveCacheIndex(3, -1), 2)
  assert.equal(c.resolveCacheIndex(3, -3), 0)
  assert.equal(c.resolveCacheIndex(3, -4), null)
  assert.equal(c.resolveCacheIndex(3, 99), 2)
  assert.equal(c.resolveCacheIndex(0, -1), null)
})

test('active and visible indices distinguish tabs with the same path', () => {
  const e = environment()
  const lister = e.newLister(0, ['A', 'B', 'A'])
  lister.activeTab = lister.tabsleft[2]
  lister.tabsleft[0].visible = false
  lister.tabsleft[2].visible = true
  e.context.OnCloseLister({ lister })
  assert.equal(e.entries()[0].active.index, 2)
  assert.equal(e.entries()[0].visible.left, 2)
})

test('single-tab complete failure preserves a retryable record', () => {
  const e = environment()
  e.appendTab('A')
  e.failures.add('A')
  assert.equal(e.recover().state, 'failed')
  assert.equal(e.entries().length, 1)
  assert.equal(e.entries()[0].progress, null)
  e.failures.clear()
  assert.equal(e.recover().state, 'success')
  assert.equal(e.entries().length, 0)
})

test('single-tab success is verified and focus configuration is respected', () => {
  const e = environment()
  e.appendTab('A')
  assert.equal(e.recover().state, 'success')
  assert.equal(e.source.activeTab.path, 'SOURCE')
  assert.match(e.commands.at(-1), /NEWTAB=nofocus,nofindexisting.*TABPOS=last/)
  e.context.Script.config.NO_FOCUS_RECOVERED_TAB = false
  e.appendTab('B')
  assert.equal(e.recover().state, 'success')
  assert.equal(e.source.activeTab.path, 'B')
})

test('unconfirmed single-tab creation is retained and not blindly retried', () => {
  const e = environment()
  e.appendTab('A')
  e.uncertainPaths.add('A')
  assert.equal(e.recover().state, 'uncertain')
  const count = e.commands.length
  assert.equal(e.recover().state, 'uncertain')
  assert.equal(e.commands.length, count)
})

test('failed new-window creation keeps retryable cache', () => {
  const e = environment()
  e.appendWindow()
  e.failWindow = true
  assert.equal(e.recover().state, 'failed')
  assert.equal(e.entries()[0].progress, null)
  e.failWindow = false
  assert.equal(e.recover().state, 'success')
})

test('window creation with missing results cannot create another window on retry', () => {
  const e = environment()
  e.appendWindow()
  e.missingWindowResult = true
  assert.equal(e.recover().state, 'uncertain')
  const count = e.listers.length
  assert.equal(e.recover().state, 'uncertain')
  assert.equal(e.listers.length, count)
})

test('window restore removes defaults, keeps order and restores both visible tabs and source', () => {
  const e = environment()
  e.appendWindow(['A', 'B', 'A', 'D'], ['R', 'S', 'T'], { side: 'left', index: 2, path: 'A' })
  assert.equal(e.recover().state, 'success')
  const target = e.listers.at(-1)
  assert.deepEqual(target.tabsleft.map(tab => tab.path), ['A', 'B', 'A', 'D'])
  assert.deepEqual(target.tabsright.map(tab => tab.path), ['R', 'S', 'T'])
  assert.equal(target.dual, 2)
  assert.equal(target.activeTab, target.tabsleft[2])
  assert.equal(target.tabsright[2].visible, true)
  assert.equal(e.entries().length, 0, 'internal cleanup must not enter close cache')
})

test('partial window retry uses the same window and only fills failed slots in order', () => {
  const e = environment()
  e.appendWindow(['A', 'B', 'C'])
  e.failures.add('B')
  assert.equal(e.recover().state, 'partial')
  const id = e.entries()[0].id
  const count = e.listers.length
  assert.deepEqual(e.listers.at(-1).tabsleft.map(tab => tab.path), ['A', 'C'])
  e.failures.clear()
  assert.equal(e.recover(id).state, 'success')
  assert.equal(e.listers.length, count)
  assert.deepEqual(e.listers.at(-1).tabsleft.map(tab => tab.path), ['A', 'B', 'C'])
  assert.equal(e.commands.filter(line => line.startsWith('GO PATH="A"')).length, 1)
})

test('closed partial target never triggers a second window', () => {
  const e = environment()
  e.appendWindow()
  e.failures.add('B')
  assert.equal(e.recover().state, 'partial')
  e.listers.pop()
  const count = e.commands.length
  assert.equal(e.recover().state, 'uncertain')
  assert.equal(e.commands.length, count)
})

test('interrupted commands persist opening state and release the runtime guard', () => {
  const e = environment()
  e.appendWindow()
  e.onCommand = line => { if (line.startsWith('GO PATH=')) throw Error('COM failure') }
  assert.equal(e.recover().state, 'uncertain')
  const entry = e.entries()[0]
  assert.equal(entry.progress.slots['left:0'], 'opening')
  assert.equal(e.context.Script.vars.Exists(e.context.RESTORE_LOCK_PREFIX + entry.id), false)
  e.onCommand = null
  assert.equal(e.recover().state, 'uncertain')
  assert.equal(e.commands.filter(line => line.startsWith('GO PATH="A"')).length, 1)
})

test('cleanup refusal retains progress and retry does not duplicate restored tabs', () => {
  const e = environment()
  e.appendWindow()
  e.closeDenied = true
  assert.equal(e.recover().state, 'partial')
  e.closeDenied = false
  assert.equal(e.recover().state, 'success')
  assert.equal(e.commands.filter(line => line.startsWith('GO PATH=')).length, 2)
})

test('cleanup suppresses only its target, unrelated user closes are cached', () => {
  const e = environment({ closeOtherDuringCleanup: true })
  e.appendWindow()
  assert.equal(e.recover().state, 'success')
  assert.ok(e.entries().length > 0)
  assert.ok(e.entries().every(entry => entry.type === 'tab' && entry.path === 'SOURCE'))
})

test('deleting cache during restore never resurrects it or continues subsequent slots', () => {
  const e = environment()
  e.appendWindow()
  e.onCommand = line => { if (line.startsWith('GO PATH=')) e.context.clearAllTabCache() }
  assert.equal(e.recover().state, 'uncertain')
  assert.equal(e.entries().length, 0)
  assert.equal(e.commands.filter(line => line.startsWith('GO PATH=')).length, 1)
})

test('manager deletion uses displayed ID despite capacity shift while open', () => {
  const e = environment()
  e.context.Script.config.MAX_CACHE_SIZE = 3
  for (const path of ['A', 'B', 'C']) e.appendTab(path)
  let shown = 0
  e.context.OnOpenRecoverTabManager({ func: { dlg: () => ({ show() {
    if (shown++) return 0
    e.appendTab('D')
    this.list = [false, true, false] // The displayed middle entry was B.
    return 2
  } }) } })
  assert.deepEqual(e.entries().map(item => item.path), ['C', 'D'])
})

test('manager stale deletion cannot resurrect externally cleared cache', () => {
  const e = environment()
  for (const path of ['A', 'B', 'C']) e.appendTab(path)
  let shown = 0
  e.context.OnOpenRecoverTabManager({ func: { dlg: () => ({ show() {
    if (shown++) return 0
    e.context.clearAllTabCache()
    e.appendTab('NEW')
    this.list = [true, false, false]
    return 2
  } }) } })
  assert.deepEqual(e.entries().map(item => item.path), ['NEW'])
})

test('manager clear applies only to confirmed snapshot and preserves later entries', () => {
  const e = environment()
  e.appendTab('OLD')
  e.context.OnOpenRecoverTabManager({ func: { dlg: () => ({ show() {
    e.appendTab('NEW')
    return 3
  } }) } })
  assert.deepEqual(e.entries().map(item => item.path), ['NEW'])
})

test('batch restores fixed IDs even when another close event appends a new cache entry', () => {
  const e = environment()
  e.appendTab('A')
  e.appendTab('B')
  const ids = e.entries().map(item => item.id).reverse()
  let appended = false
  e.onCommand = line => {
    if (!appended && line.startsWith('GO PATH=')) {
      appended = true
      e.appendTab('NEW')
    }
  }
  e.context.restoreSelectedEntries({ func: { command: e.input } }, ids)
  assert.deepEqual(e.entries().map(item => item.path), ['NEW'])
})

test('reentrant recovery of the same entry is skipped', () => {
  const e = environment()
  e.appendTab('A')
  const id = e.entries()[0].id
  e.onCommand = () => assert.equal(e.recover(id).state, 'skipped')
  assert.equal(e.recover(id).state, 'success')
})

test('unsupported command characters are retained, never executed', () => {
  const e = environment()
  e.appendTab('A"\nGO NEW')
  assert.equal(e.recover().state, 'failed')
  assert.equal(e.commands.length, 0)
  assert.equal(e.entries().length, 1)
})

test('newtab results are required; unrelated or untracked changes cannot be claimed', () => {
  const e = environment()
  e.appendTab('A')
  e.missingTabResult = true
  assert.equal(e.recover().state, 'uncertain')
  assert.equal(e.entries().length, 1)
})

test('modified restored tab is not duplicated when retrying a partial window', () => {
  const e = environment()
  e.appendWindow()
  e.failures.add('B')
  assert.equal(e.recover().state, 'partial')
  e.listers.at(-1).tabsleft[0].path = 'USER_NAVIGATION'
  e.failures.clear()
  assert.equal(e.recover().state, 'uncertain')
  assert.equal(e.commands.filter(line => line.startsWith('GO PATH="A"')).length, 1)
  assert.equal(e.entries().length, 1)
})

test('user navigation in a default tab prevents destructive cleanup', () => {
  const e = environment()
  e.appendWindow()
  let changed = false
  e.onCommand = line => {
    if (!changed && line.startsWith('GO PATH=')) {
      changed = true
      e.listers.at(-1).tabsleft.find(tab => tab.path === 'DEFAULT').path = 'USER_FOLDER'
    }
  }
  assert.equal(e.recover().state, 'partial')
  assert.ok(e.listers.at(-1).tabsleft.some(tab => tab.path === 'USER_FOLDER'))
})

test('new unknown tabs in restore target are not cleaned up', () => {
  const e = environment()
  e.appendWindow()
  let added = false
  e.onCommand = line => {
    if (!added && line.startsWith('GO PATH=')) {
      added = true
      e.newTab(e.listers.at(-1), 'left', 'USER_TAB')
    }
  }
  assert.equal(e.recover().state, 'partial')
  assert.ok(e.listers.at(-1).tabsleft.some(tab => tab.path === 'USER_TAB'))
})

test('right-side single-tab recovery opens the right side', () => {
  const e = environment()
  e.context.appendCacheEntry({ type: 'tab', path: 'R', right: true })
  assert.equal(e.recover().state, 'success')
  assert.equal(e.source.tabsright.at(-1).path, 'R')
})

test('vertical dual window restores right source and left visible tab', () => {
  const e = environment()
  e.context.appendCacheEntry({ type: 'lister', left: ['A', 'B'], right: ['R', 'S'], dual: 1,
    visible: { left: 1, right: 1 }, active: { side: 'right', index: 0, path: 'R' } })
  assert.equal(e.recover().state, 'success')
  const target = e.listers.at(-1)
  assert.equal(target.dual, 1)
  assert.equal(target.activeTab, target.tabsright[0])
  assert.equal(target.tabsleft[1].visible, true)
})

test('legacy V2 window without visible state remains recoverable', () => {
  const e = environment()
  e.context.Script.vars.Set(e.context.CACHE_KEY, vector([JSON.stringify({
    type: 'lister', left: ['A', 'B'], right: [], dual: 0,
    active: { side: 'left', index: 1, path: 'B' }
  })]))
  assert.equal(e.recover().state, 'success')
  assert.equal(e.listers.at(-1).activeTab.path, 'B')
})

test('invalid cache remains removable and clear command removes legacy storage explicitly', () => {
  const e = environment()
  e.context.Script.vars.Set(e.context.CACHE_KEY, vector(['bad']))
  e.context.Script.vars.Set(e.context.LEGACY_CACHE_KEY, 'old')
  assert.equal(e.recover().state, 'failed')
  e.context.deleteSelectedEntries([e.entries()[0].id])
  assert.equal(e.entries().length, 0)
  assert.equal(e.context.Script.vars.Exists(e.context.LEGACY_CACHE_KEY), true)
  e.context.clearAllTabCache()
  assert.equal(e.context.Script.vars.Exists(e.context.LEGACY_CACHE_KEY), false)
})

test('malformed window progress cannot silently restart restoration', () => {
  const e = environment()
  e.context.appendCacheEntry({ type: 'lister', left: ['A'], right: [], progress: { token: 'x' } })
  assert.equal(e.recover().state, 'uncertain')
  assert.equal(e.commands.length, 0)
})

test('recovery without source tab retains cache without running commands', () => {
  const e = environment()
  e.appendTab('A')
  e.input.sourceTab = null
  assert.equal(e.recover().state, 'failed')
  assert.equal(e.entries().length, 1)
  assert.equal(e.commands.length, 0)
})

test('persisted partial progress after restart is retained without creating a new window', () => {
  const first = environment()
  first.appendWindow()
  first.failures.add('B')
  assert.equal(first.recover().state, 'partial')
  const restarted = environment()
  restarted.context.Script.vars.Set(restarted.context.CACHE_KEY,
    vector(first.entries().map(entry => JSON.stringify(entry))))
  assert.equal(restarted.recover().state, 'uncertain')
  assert.equal(restarted.commands.length, 0)
  assert.equal(restarted.entries()[0].left.length, 2)
})

test('negative invalid index does not consume a record', () => {
  const e = environment()
  e.appendTab('A')
  e.context.OnRecoverTab({ func: { command: e.input, args: { got_arg: { index: true }, index: -2 } } })
  assert.equal(e.entries().length, 1)
  assert.equal(e.commands.length, 0)
})

test('literal environment-variable-looking paths are not expanded by restore commands', () => {
  const e = environment()
  e.appendTab('C:\\literal%TEMP%folder')
  assert.equal(e.recover().state, 'success')
  assert.match(e.commands[0], /literal%TEMP%folder/)
})

test('cleanup marker suppresses a late OnCloseTab event within TTL', () => {
  const e = environment()
  const target = e.source.tabsleft[0]
  e.context.setCleanupMarker(target)
  e.context.OnCloseTab({ tab: target })
  assert.equal(e.entries().length, 0)
})

test('expired cleanup marker does not suppress a later user close', () => {
  const e = environment()
  const target = e.source.tabsleft[0]
  e.context.Script.vars.Set(
    e.context.cleanupMarkerKey(target),
    JSON.stringify({ t: Date.now() - 20000, p: 'SOURCE', r: false })
  )
  e.context.OnCloseTab({ tab: target })
  assert.equal(e.entries().length, 1)
})

test('cleanup marker with a reused handle but different path does not suppress', () => {
  const e = environment()
  const target = e.source.tabsleft[0]
  e.context.setCleanupMarker(target)
  target.path = 'DIFFERENT'
  e.context.OnCloseTab({ tab: target })
  assert.equal(e.entries().length, 1)
})
