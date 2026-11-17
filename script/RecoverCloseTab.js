///<reference path="../types/_DOpusDefinitions.d.ts" />
//@ts-check
// RecoverCloseTab
// (c) 2024 nyable

// This is a script for Directory Opus.
// See https://www.gpsoft.com.au/endpoints/redirect.php?page=scripts for development information.
var CACHE_KEY = 'CLOSED_TAB_CACHE_LIST_V2'
var LEGACY_CACHE_KEY = 'CLOSED_TAB_CACHE_LIST'
// V2 存储位置保持不变，按条目补齐 schema/id；运行期标记不持久化。
var RESTORE_LOCK_PREFIX = 'RECOVER_TAB_BUSY_'
var RESTORE_OWNER_KEY = 'RECOVER_TAB_OWNER'
var RESTORE_SLOT_KEY = 'RECOVER_TAB_SLOT'
var RESTORE_INITIAL_KEY = 'RECOVER_TAB_INITIAL'
var RESTORE_CLEANUP_KEY = 'RECOVER_TAB_CLEANUP'
// 标记只用于抑制脚本自己触发的 TabClose 事件；事件可能晚于 runCommand 返回。
var RESTORE_CLEANUP_TTL_MS = 10000

// 操作的最大缓存数
var CONFIG_MAX_CACHE_SIZE = 'MAX_CACHE_SIZE'
// 不聚焦恢复的标签页
var CONFIG_NO_FOCUS_RECOVERED_TAB = 'NO_FOCUS_RECOVERED_TAB'
// 持久化缓存
var CONFIG_CACHE_PERSIST = 'CACHE_PERSIST'
// 是否缓存窗口关闭
var CONFIG_ENABLE_LISTER_CACHE = 'ENABLE_LISTER_CACHE'
// 当CONFIG_ENABLE_LISTER_CACHE启用时,关闭的窗口中标签页最少需要多少个才进行缓存
var CONFIG_MIN_SIZE_LISTER_CACHE_START = 'MIN_SIZE_LISTER_CACHE_START'

/**
 * Called by Directory Opus to initialize the script
 * @param {DOpusScriptInitData} initData 
 */
function OnInit(initData) {
  initData.name = "RecoverCloseTab"
  initData.version = "2.0"
  initData.copyright = "(c) 2024 nyable"
  initData.url = "https://github.com/nyable/DirectoryOpus-Config/blob/main/script/RecoverCloseTab.js"
  initData.desc = "重新打开关闭的标签页或窗口"
  initData.default_enable = true
  initData.min_version = "13.0"

  var cmd = initData.addCommand()
  cmd.name = 'RecoverTab'
  cmd.method = 'OnRecoverTab'
  cmd.desc = '恢复关闭的标签页；默认最新，INDEX 支持 -1、-2、0 等'
  cmd.label = "RecoverTab"
  cmd.template = "INDEX/N"

  var clearCMD = initData.addCommand()
  clearCMD.name = 'ClearRecoverTabCache'
  clearCMD.method = 'OnClearRecoverTabCache'
  clearCMD.desc = '清除关闭标签页缓存'
  clearCMD.label = 'ClearRecoverTabCache'

  var guiCMD = initData.addCommand()
  guiCMD.name = 'OpenRecoverTabManager'
  guiCMD.method = 'OnOpenRecoverTabManager'
  guiCMD.desc = '打开关闭标签页缓存管理器'
  guiCMD.label = 'OpenRecoverTabManager'

  initData.config[CONFIG_MAX_CACHE_SIZE] = 20
  initData.config[CONFIG_NO_FOCUS_RECOVERED_TAB] = true
  initData.config[CONFIG_CACHE_PERSIST] = false
  initData.config[CONFIG_ENABLE_LISTER_CACHE] = false
  initData.config[CONFIG_MIN_SIZE_LISTER_CACHE_START] = 2

  var configDescMap = DOpus.create().map()
  configDescMap.set(CONFIG_MAX_CACHE_SIZE, '最大缓存数（最小 1）')
  configDescMap.set(CONFIG_NO_FOCUS_RECOVERED_TAB, '不聚焦恢复的标签页')
  configDescMap.set(CONFIG_CACHE_PERSIST, '缓存持久化')
  configDescMap.set(CONFIG_ENABLE_LISTER_CACHE, '是否缓存关闭的窗口')
  configDescMap.set(CONFIG_MIN_SIZE_LISTER_CACHE_START, '缓存窗口所需最少标签页数量（最小 1）')

  initData.config_desc = configDescMap

  // OnInit 不删除用户数据；V2 缓存首次读取时原位升级。
}

/**
 * 启动时同步缓存上限与持久化设置
 * @param {DOpusStartupData} startupData
 */
function OnStartup(startupData) {
  if (!Script.vars.Exists(CACHE_KEY)) {
    return
  }

  var cache = getCache()
  saveCache(cache)
}

/**
 * 配置变更后同步缓存上限与持久化设置
 * @param {DOpusConfigChangeData} changeData
 */
function OnScriptConfigChange(changeData) {
  if (!Script.vars.Exists(CACHE_KEY)) {
    return
  }

  // getCache 会应用新的 MAX_CACHE_SIZE，saveCache 会同步 CACHE_PERSIST
  var cache = getCache()
  saveCache(cache)
}

/**
 * 返回独立快照，绝不把共享 Vector 暴露给界面或恢复流程。
 * 为 V2 条目补齐稳定身份，损坏数据保留为可删除的无效条目。
 * @returns {DOpusVector<string>}
 */
function getCache() {
  if (!Script.vars.Exists(CACHE_KEY)) {
    return DOpus.create().vector()
  }

  var stored = Script.vars.Get(CACHE_KEY)
  var value = DOpus.create().vector()
  var seen = {}
  var changed = false
  var count = collectionCount(stored)
  if (typeof stored === 'string') {
    count = 1
  }
  for (var i = 0; i < count; i++) {
    var raw = typeof stored === 'string' ? stored : String(stored[i])
    var entry = parseCacheEntry(raw)
    if (!entry) {
      entry = { type: 'invalid', raw: raw, time: 0 }
    }
    if (!entry.id || seen['$' + entry.id]) {
      entry.id = createEntryId()
    }
    seen['$' + entry.id] = true
    entry.schema = 3
    var normalized = JSON.stringify(entry)
    value.push_back(normalized)
    changed = changed || normalized !== raw
  }
  changed = trimCache(value, false) > 0 || changed
  if (changed) {
    saveCache(value)
  }
  return value
}

/**
 * 保存缓存并同步持久化设置
 * @param {DOpusVector<string>} value
 */
function saveCache(value) {
  // Set 保存的是 COM 引用；写入副本，迁移/裁剪后返回的快照也不能共享存储。
  var stored = DOpus.create().vector()
  for (var i = 0; i < value.length; i++) {
    stored.push_back(value[i])
  }
  Script.vars.Set(CACHE_KEY, stored)
  Script.Vars(CACHE_KEY).persist = !!Script.config[CONFIG_CACHE_PERSIST]
}

/** @returns {string} */
function createEntryId() {
  return new Date().getTime().toString(36) + '-'
    + Math.random().toString(36).slice(2) + '-' + Math.random().toString(36).slice(2)
}

/** @param {any} entry */
function appendCacheEntry(entry) {
  var cache = getCache()
  entry.id = createEntryId()
  entry.schema = 3
  trimCache(cache, true)
  cache.push_back(JSON.stringify(entry))
  saveCache(cache)
}

/** @param {DOpusVector<string>} cache @param {string} id @returns {number} */
function findCacheId(cache, id) {
  for (var i = 0; i < cache.length; i++) {
    var entry = parseCacheEntry(cache[i])
    if (entry && entry.id === id) {
      return i
    }
  }
  return -1
}

/**
 * 每次提交前重读；删除、清空或裁剪掉的记录不得复活。
 * 本函数内不运行命令、不显示对话框，缩短读改写区间。
 * @param {string} id @param {any} replacement @returns {boolean}
 */
function updateCacheEntry(id, replacement) {
  var cache = getCache()
  var index = findCacheId(cache, id)
  if (index < 0) {
    return false
  }
  if (replacement) {
    cache[index] = JSON.stringify(replacement)
  } else {
    cache.erase(index)
  }
  saveCache(cache)
  return true
}

/** @param {string[]} ids @returns {number} */
function deleteCacheIds(ids) {
  var count = 0
  for (var i = 0; i < ids.length; i++) {
    if (updateCacheEntry(ids[i], null)) {
      count++
    }
  }
  return count
}

/**
 * 读取并校验最大缓存数
 * @returns {number}
 */
function getMaxCacheSize() {
  var size = parseInt(Script.config[CONFIG_MAX_CACHE_SIZE], 10)
  if (!isFinite(size) || size < 1) {
    size = 1
  }
  return size
}

/**
 * 裁剪缓存
 * @param {DOpusVector<string>} value
 * @param {boolean} keepRoom 为 true 时保留一个空位，供写入新条目使用
 * @returns {number} 删除的条目数
 */
function trimCache(value, keepRoom) {
  var maxSize = getMaxCacheSize()
  var limit = keepRoom ? maxSize - 1 : maxSize
  var removed = 0

  while (value.length > limit) {
    value.erase(0)
    removed++
  }

  return removed
}

/**
 * 读取并校验窗口缓存所需的最少标签页数量
 * @returns {number}
 */
function getMinListerSize() {
  var size = parseInt(Script.config[CONFIG_MIN_SIZE_LISTER_CACHE_START], 10)
  if (!isFinite(size) || size < 1) {
    size = 1
  }
  return size
}

/**
 * 读取集合长度
 * @param {any} collection
 * @returns {number}
 */
function collectionCount(collection) {
  if (!collection) {
    return 0
  }
  if (typeof collection.count === 'number') {
    return isFinite(collection.count) ? collection.count : 0
  }
  if (typeof collection.length === 'number') {
    return isFinite(collection.length) ? collection.length : 0
  }
  return 0
}

/**
 * 判断值是否为字符串数组
 * @param {any} value
 * @returns {boolean}
 */
function isStringArray(value) {
  if (!value || typeof value === 'string' || typeof value.length !== 'number') {
    return false
  }
  for (var i = 0; i < value.length; i++) {
    if (typeof value[i] !== 'string' || !value[i]) {
      return false
    }
  }
  return true
}

/**
 * 转换缓存时间
 * @param {any} value
 * @returns {number}
 */
function parseTime(value) {
  var time = Number(value)
  return isFinite(time) ? time : 0
}

/**
 * 解析 V2/V3 条目。进度只在恢复器中校验；损坏进度不可当作首次恢复。
 * @param {string} raw
 * @returns {any}
 */
function parseCacheEntry(raw) {
  var entry
  try {
    entry = JSON.parse(raw)
  } catch (e) {
    return null
  }

  if (!entry || typeof entry !== 'object') {
    return null
  }

  var identity = typeof entry.id === 'string' ? entry.id : ''
  if (entry.type === 'invalid' && typeof entry.raw === 'string') {
    return { type: 'invalid', id: identity, schema: 3, raw: entry.raw, time: 0 }
  }

  if (entry.type === 'tab') {
    if (typeof entry.path !== 'string' || !entry.path) {
      return null
    }
    return {
      type: 'tab',
      id: identity,
      schema: 3,
      path: entry.path,
      right: !!entry.right,
      progress: entry.progress || null,
      time: parseTime(entry.time)
    }
  }

  if (entry.type === 'lister') {
    if (!isStringArray(entry.left) || !isStringArray(entry.right)) {
      return null
    }

    var total = entry.left.length + entry.right.length
    if (total === 0) {
      return null
    }

    var active = null
    if (entry.active
      && (entry.active.side === 'left' || entry.active.side === 'right')
      && typeof entry.active.index === 'number'
      && isFinite(entry.active.index)) {
      active = {
        side: entry.active.side,
        index: Math.floor(entry.active.index),
        path: typeof entry.active.path === 'string' ? entry.active.path : ''
      }
    }

    var dual = 0
    if (entry.dual === 1 || entry.dual === 2) {
      dual = entry.dual
    }
    if (entry.right.length > 0 && dual === 0) {
      dual = 1
    }

    return {
      type: 'lister',
      id: identity,
      schema: 3,
      left: entry.left,
      right: entry.right,
      active: active,
      visible: parseVisibleTabs(entry.visible, entry.left, entry.right),
      progress: entry.progress || null,
      dual: dual,
      time: parseTime(entry.time)
    }
  }

  return null
}

/** @param {any} value @param {string[]} left @param {string[]} right */
function parseVisibleTabs(value, left, right) {
  var visible = { left: -1, right: -1 }
  if (value) {
    if (typeof value.left === 'number' && value.left >= 0
      && value.left < left.length && value.left === Math.floor(value.left)) {
      visible.left = value.left
    }
    if (typeof value.right === 'number' && value.right >= 0
      && value.right < right.length && value.right === Math.floor(value.right)) {
      visible.right = value.right
    }
  }
  return visible
}

/**
 * 收集标签页路径
 * @param {any} tabs
 * @returns {string[]}
 */
function collectTabPaths(tabs) {
  var paths = []
  var count = collectionCount(tabs)

  for (var i = 0; i < count; i++) {
    var tab = tabs[i]
    if (!tab || !tab.path) {
      continue
    }
    var path = String(tab.path)
    if (path) {
      paths.push(path)
    }
  }

  return paths
}

/**
 * 获取 Lister 当前活动标签页的位置
 * @param {DOpusLister} lister
 * @returns {{side: string, index: number, path: string}|null}
 */
function findActiveTab(lister) {
  var tab = lister.activeTab
  if (!tab || !tab.path) {
    return null
  }

  var path = String(tab.path)

  var side = tab.right ? 'right' : 'left'
  var tabs = getListerTabs(lister, side)
  var index = -1
  var validIndex = 0
  for (var i = 0; i < collectionCount(tabs); i++) {
    var candidate = tabs[i]
    if (!candidate || !candidate.path || !String(candidate.path)) {
      continue
    }
    // COM 包装对象可能不同，默认值是 Tab 的句柄，而非路径。
    if (String(candidate) === String(tab)) {
      index = validIndex
      break
    }
    validIndex++
  }
  if (index < 0) {
    return null
  }

  return {
    side: side,
    index: index,
    path: path
  }
}

/** @param {any} tabs @returns {number} */
function findVisibleTab(tabs) {
  var index = 0
  for (var i = 0; i < collectionCount(tabs); i++) {
    var tab = tabs[i]
    if (!tab || !tab.path || !String(tab.path)) {
      continue
    }
    if (tab.visible) {
      return index
    }
    index++
  }
  return -1
}

/**
 * 获取 Lister 双窗格布局
 * @param {DOpusLister} lister
 * @param {boolean} hasRight
 * @returns {number}
 */
function getListerDual(lister, hasRight) {
  var dual = Number(lister.dual)
  if (!isFinite(dual) || (dual !== 1 && dual !== 2)) {
    dual = 0
  }
  if (hasRight && dual === 0) {
    dual = 1
  }
  return dual
}

/**
 * 解析缓存索引
 * 负数表示从末尾倒数；正数超出范围时沿用旧行为，取最后一项
 * @param {number} cacheSize
 * @param {any} rawIndex
 * @returns {number|null}
 */
function resolveCacheIndex(cacheSize, rawIndex) {
  var index = parseInt(rawIndex, 10)
  if (!isFinite(index)) {
    return null
  }

  if (index < 0) {
    index = cacheSize + index
  } else if (index >= cacheSize) {
    index = cacheSize - 1
  }

  if (index < 0 || index >= cacheSize) {
    return null
  }

  return index
}

/**
 * 是否不聚焦恢复的标签页
 * @returns {boolean}
 */
function noFocusRecoveredTab() {
  return !!Script.config[CONFIG_NO_FOCUS_RECOVERED_TAB]
}

/**
 * 新标签页参数；官方文档中不聚焦使用 NEWTAB=nofocus，默认激活使用无值 NEWTAB
 * @returns {string}
 */
function newTabSuffix() {
  return noFocusRecoveredTab() ? ' NEWTAB=nofocus,nofindexisting' : ' NEWTAB=nofindexisting'
}

/**
 * 获取新建的 Lister
 * @param {DOpusCommand} command
 * @returns {DOpusLister|null}
 */
function getNewLister(command) {
  var result = /** @type {any} */ (command.results)
  if (!result) {
    return null
  }

  // 官方文档和类型声明均为 newlisters；保留 newListers 兼容旧类型/旧版本
  var listers = result.newlisters
  if (collectionCount(listers) < 1) {
    listers = result.newListers
  }
  if (collectionCount(listers) < 1) {
    return null
  }

  return listers[0]
}

/**
 * 获取 Lister 某一侧的标签页集合
 * @param {DOpusLister} lister
 * @param {string} side
 * @returns {any}
 */
function getListerTabs(lister, side) {
  var anyLister = /** @type {any} */ (lister)
  return side === 'right' ? anyLister.tabsright : anyLister.tabsleft
}

/**
 * 获取指定侧的 Tab
 * @param {DOpusLister} lister
 * @param {string} side
 * @returns {DOpusTab|null}
 */
function getSideTab(lister, side) {
  var tabs = getListerTabs(lister, side)
  if (collectionCount(tabs) < 1) {
    return null
  }
  return tabs[0]
}

/**
 * 恢复活动标签页
 * @param {DOpusLister} lister
 * @param {{side: string, index: number, path: string}} active
 * @returns {boolean}
 */
function activateRestoredTab(lister, active) {
  var tabs = getListerTabs(lister, active.side)
  var target = active.index >= 0 && active.index < collectionCount(tabs) ? tabs[active.index] : null
  if (!target || !samePath(String(target.path), active.path)) {
    return false
  }
  var command = createCommand(target)
  if (!command.runCommand('GO TABSELECT=$' + target)) {
    return false
  }
  lister.update()
  target.update()
  return !!target.visible
}

/**
 * 恢复单个标签页
 * @param {DOpusCommand} cmd
 * @param {any} entry
 * @returns {any}
 */
function restoreTabEntry(cmd, entry) {
  var progress = entry.progress
  if (progress) {
    if (typeof progress.token === 'string' && progress.token) {
      for (var p = 0; p < collectionCount(DOpus.listers); p++) {
        var confirmed = findSlotTab(DOpus.listers[p], progress.token, 'tab')
        if (confirmed && samePath(String(confirmed.path), entry.path)
          && !!confirmed.right === !!entry.right) {
          return recoveryResult('success', 1, 0, '已核实上次创建的标签，无需重复打开')
        }
      }
    }
    return recoveryResult('uncertain', 0, 1, '上次执行结果未确认，请先检查已打开的标签；不会自动重复创建')
  }
  var source = cmd.sourceTab || /** @type {any} */ (cmd).sourcetab
  if (!source) {
    return recoveryResult('failed', 0, 1, '没有可用的源标签页，请从 Lister 中执行')
  }
  var lister = source.lister
  var side = entry.right ? 'right' : 'left'
  var token = createEntryId()
  entry.progress = { token: token, state: 'opening' }
  checkpoint(entry)
  var result = openVerifiedTab(lister, source, entry.path, side, -1, token, 'tab', false)
  if (result.state === 'success') {
    return recoveryResult('success', 1, 0, '')
  }
  if (result.state === 'failed') {
    entry.progress = null
    checkpoint(entry)
  }
  return recoveryResult(result.state, 0, 1, result.message)
}

/**
 * 恢复整个 Lister
 * @param {DOpusCommand} cmd
 * @param {any} entry
 * @returns {any}
 */
function restoreListerEntry(cmd, entry) {
  if (!entry.left.length) {
    return recoveryResult('failed', 0, entry.right.length, '缓存缺少左侧路径，保留记录以便检查')
  }
  var lister = null
  var progress = entry.progress
  if (progress) {
    if (typeof progress.token !== 'string' || !progress.token
      || !progress.slots || typeof progress.slots !== 'object' || progress.state !== 'restoring') {
      return recoveryResult('uncertain', 0, 0, '恢复进度无效，禁止自动重建窗口')
    }
    lister = findOwnedLister(progress.token)
    if (!lister) {
      return recoveryResult('uncertain', 0, 0, '恢复目标窗口已关闭或 Opus 已重启，请检查后删除该记录；不会重复新建窗口')
    }
  } else {
    progress = { token: createEntryId(), state: 'opening', slots: {} }
    entry.progress = progress
    checkpoint(entry)
    var openCmd = createCommand(null)
    var dual = entry.right.length ? (entry.dual === 2 ? 'dualhoriz' : 'dualvert') : 'nodual'
    var before = snapshotListers()
    var ran = openCmd.runCommand('GO NEW=' + dual)
    lister = getNewLister(openCmd)
    if (!lister) {
      if (!ran && sameListerSnapshot(before, snapshotListers())) {
        entry.progress = null
        checkpoint(entry)
        return recoveryResult('failed', 0, 0, '新建窗口失败，缓存已保留')
      }
      return recoveryResult('uncertain', 0, 0, '无法确认新建窗口，缓存已保留，禁止盲目重试')
    }
    lister.vars.Set(RESTORE_OWNER_KEY, progress.token)
    lister.update()
    markInitialTabs(lister, progress.token)
    progress.state = 'restoring'
    checkpoint(entry)
  }

  var restored = 0
  var failed = 0
  var uncertain = false
  var sides = ['left', 'right']
  for (var s = 0; s < sides.length; s++) {
    var side = sides[s]
    var paths = entry[side]
    for (var i = 0; i < paths.length; i++) {
      var slot = side + ':' + i
      var target = findSlotTab(lister, progress.token, slot)
      if (target && samePath(String(target.path), paths[i]) && !!target.right === (side === 'right')) {
        progress.slots[slot] = 'done'
        restored++
        continue
      }
      // 已确认过或执行中断的标签不可按路径猜测、也不可再次创建。
      if (progress.slots[slot] && progress.slots[slot] !== 'failed') {
        uncertain = true
        failed++
        continue
      }
      progress.slots[slot] = 'opening'
      checkpoint(entry)
      var source = getSideTab(lister, side) || getSideTab(lister, 'left')
      var result = openVerifiedTab(lister, source, paths[i], side, i, progress.token, slot, true)
      progress.slots[slot] = result.state === 'success' ? 'done' : result.state
      checkpoint(entry)
      if (result.state === 'success') {
        restored++
      } else {
        failed++
        uncertain = uncertain || result.state === 'uncertain'
        DOpus.output('[lister] ' + slot + ': ' + result.message, true)
      }
    }
  }
  var clean = cleanupInitialTabs(lister, entry, progress.token)
  if (failed || !clean) {
    return recoveryResult(uncertain ? 'uncertain' : 'partial', restored, failed,
      '进度已保存；重试只补未创建的标签，已恢复标签请勿移动或关闭')
  }
  checkpoint(entry)
  var stateOK = restoreWindowState(lister, entry, progress.token)
  return recoveryResult(stateOK ? 'success' : 'partial', restored, 0,
    stateOK ? '' : '标签已恢复，布局或活动标签未确认；重试不会重复创建标签')
}

/** @param {any} source @returns {DOpusCommand} */
function createCommand(source) {
  var command = DOpus.create().command()
  if (source) {
    command.setSourceTab(source)
  }
  command.setQualifiers('none')
  command.setModifier('nodeselect')
  command.setModifier('noexpandenv')
  return command
}

/** @param {string} a @param {string} b @returns {boolean} */
function samePath(a, b) {
  // 不对 FTP、虚拟路径做大小写折叠或移除分隔符。
  return a === b
}

/** @param {string} state @param {number} restored @param {number} failed @param {string} message */
function recoveryResult(state, restored, failed, message) {
  return { state: state, restored: restored, failed: failed, message: message }
}

/** @param {any} entry */
function checkpoint(entry) {
  if (!updateCacheEntry(entry.id, entry)) {
    throw new Error('缓存已被删除或裁剪，停止后续恢复，不重新写回')
  }
}

/** @returns {string[]} */
function snapshotListers() {
  var ids = []
  for (var i = 0; i < collectionCount(DOpus.listers); i++) {
    ids.push(String(DOpus.listers[i]))
  }
  return ids.sort()
}

/** @param {string[]} a @param {string[]} b @returns {boolean} */
function sameListerSnapshot(a, b) {
  return a.join('|') === b.join('|')
}

/** @param {string} token @returns {DOpusLister|null} */
function findOwnedLister(token) {
  for (var i = 0; i < collectionCount(DOpus.listers); i++) {
    var lister = DOpus.listers[i]
    if (lister.vars.Exists(RESTORE_OWNER_KEY) && lister.vars.Get(RESTORE_OWNER_KEY) === token) {
      lister.update()
      return lister
    }
  }
  return null
}

/** @param {DOpusLister} lister @returns {any[]} */
function snapshotTabs(lister) {
  lister.update()
  var tabs = []
  var sides = ['left', 'right']
  for (var s = 0; s < sides.length; s++) {
    var collection = getListerTabs(lister, sides[s])
    for (var i = 0; i < collectionCount(collection); i++) {
      tabs.push(collection[i])
    }
  }
  return tabs
}

/** @param {any[]} tabs @param {any} tab @returns {boolean} */
function containsTab(tabs, tab) {
  for (var i = 0; i < tabs.length; i++) {
    if (String(tabs[i]) === String(tab)) {
      return true
    }
  }
  return false
}

/** @param {DOpusLister} lister @param {string} token */
function markInitialTabs(lister, token) {
  var tabs = snapshotTabs(lister)
  for (var i = 0; i < tabs.length; i++) {
    tabs[i].vars.Set(RESTORE_INITIAL_KEY, JSON.stringify({ token: token, path: String(tabs[i].path) }))
  }
}

/** @param {DOpusLister} lister @param {string} token @param {string} slot @returns {any} */
function findSlotTab(lister, token, slot) {
  var tabs = snapshotTabs(lister)
  for (var i = 0; i < tabs.length; i++) {
    if (tabs[i].vars.Exists(RESTORE_SLOT_KEY)
      && tabs[i].vars.Get(RESTORE_SLOT_KEY) === token + '|' + slot) {
      tabs[i].update()
      return tabs[i]
    }
  }
  return null
}

/**
 * 必须观察到属于目标窗口的新 Tab，且路径和所在侧正确才确认成功。
 * 即使命令失败，也要检查是否已经产生副作用，避免重试重复创建。
 * @param {DOpusLister} lister @param {any} source @param {string} path
 * @param {string} side @param {number} position @param {string} token
 * @param {string} slot @param {boolean} background @returns {any}
 */
function openVerifiedTab(lister, source, path, side, position, token, slot, background) {
  if (!source || /["\r\n]/.test(path)) {
    return { state: 'failed', message: '缺少源标签或路径包含不支持的命令字符' }
  }
  var before = snapshotTabs(lister)
  var command = createCommand(source)
  var line = 'GO PATH="' + path + '"'
    + (background ? ' NEWTAB=nofocus,nofindexisting' : newTabSuffix())
    + (side === 'right' ? ' OPENINRIGHT' : ' OPENINLEFT')
    + ' TABPOS=' + (position < 0 ? 'last' : position)
  DOpus.output('[restore] ' + line)
  var ran = command.runCommand(line)
  var after = snapshotTabs(lister)
  var added = []
  for (var i = 0; i < after.length; i++) {
    if (!containsTab(before, after[i])) {
      after[i].update()
      added.push(after[i])
    }
  }
  var results = /** @type {any} */ (command.results)
  var newTabs = results && (results.newtabs || results.newTabs)
  var target = null
  for (var j = 0; j < added.length; j++) {
    var tab = added[j]
    if (samePath(String(tab.path), path) && !!tab.right === (side === 'right')) {
      if (target) {
        return { state: 'uncertain', message: '创建了多个匹配标签，保留缓存等待检查' }
      }
      target = tab
    }
  }
  if (target && containsTabCollection(newTabs, target)) {
    target.vars.Set(RESTORE_SLOT_KEY, token + '|' + slot)
    return { state: 'success', message: '', tab: target }
  }
  if (!ran && added.length === 0 && collectionCount(newTabs) === 0) {
    return { state: 'failed', message: '命令未创建标签，可重试' }
  }
  return { state: 'uncertain', message: '标签创建或路径未确认，请检查目标窗口；不会自动重复创建' }
}

/** @param {any} collection @param {any} tab @returns {boolean} */
function containsTabCollection(collection, tab) {
  for (var i = 0; i < collectionCount(collection); i++) {
    if (String(collection[i]) === String(tab)) {
      return true
    }
  }
  return false
}

/** @param {any} tab @returns {string} */
function cleanupMarkerKey(tab) {
  return RESTORE_CLEANUP_KEY + '_' + tab
}

/** @param {any} tab */
function setCleanupMarker(tab) {
  var marker = {
    t: new Date().getTime(),
    p: tab.path ? String(tab.path) : '',
    r: !!tab.right
  }
  Script.vars.Set(cleanupMarkerKey(tab), JSON.stringify(marker))
}

/**
 * @param {any} marker
 * @param {string} path
 * @param {boolean} right
 * @param {number} now
 * @returns {boolean}
 */
function cleanupMarkerMatches(marker, path, right, now) {
  if (!marker || typeof marker !== 'object') {
    return false
  }
  var time = Number(marker.t)
  if (!isFinite(time) || now - time > RESTORE_CLEANUP_TTL_MS) {
    return false
  }
  return samePath(String(marker.p || ''), String(path)) && !!marker.r === !!right
}

/**
 * 清理脚本自己留下、但 OnCloseTab 没有消费掉的过期标记。
 * 测试和旧环境可能没有 Enumerator，或者 Script.vars 不可枚举，失败时忽略。
 */
function clearExpiredCleanupMarkers() {
  try {
    if (typeof Enumerator === 'undefined') {
      return
    }
    var now = new Date().getTime()
    var enumerator = new Enumerator(Script.vars)
    var names = []
    for (; !enumerator.atEnd(); enumerator.moveNext()) {
      names.push(String(enumerator.item()))
    }
    for (var i = 0; i < names.length; i++) {
      if (names[i].indexOf(RESTORE_CLEANUP_KEY + '_') !== 0) {
        continue
      }
      var marker = null
      try {
        marker = JSON.parse(String(Script.vars.Get(names[i])))
      } catch (e) {
        marker = null
      }
      if (!marker || typeof marker !== 'object' || !isFinite(Number(marker.t))
        || now - Number(marker.t) > RESTORE_CLEANUP_TTL_MS) {
        Script.vars.Delete(names[i])
      }
    }
  } catch (e) {
    // 枚举失败不影响恢复流程，OnCloseTab 仍会按 TTL 判断。
  }
}

/** @param {DOpusLister} lister @param {any} entry @param {string} token @returns {boolean} */
function cleanupInitialTabs(lister, entry, token) {
  clearExpiredCleanupMarkers()
  var tabs = snapshotTabs(lister)
  var ok = true
  for (var i = 0; i < tabs.length; i++) {
    var tab = tabs[i]
    if (!tab.vars.Exists(RESTORE_INITIAL_KEY)) {
      continue
    }
    var initial = JSON.parse(String(tab.vars.Get(RESTORE_INITIAL_KEY)))
    if (initial.token !== token) {
      continue
    }
    tab.update()
    if (!samePath(String(tab.path), initial.path)) {
      // 用户已在默认标签中导航，不再把它当作可丢弃的占位标签。
      ok = false
      continue
    }
    var side = tab.right ? 'right' : 'left'
    var safe = false
    for (var j = 0; j < entry[side].length; j++) {
      var restored = findSlotTab(lister, token, side + ':' + j)
      if (restored && !!restored.right === (side === 'right')
        && samePath(String(restored.path), entry[side][j])) {
        safe = true
        break
      }
    }
    if (!safe) {
      ok = false
      continue
    }
    // 仅当前关闭命令抑制此句柄的事件；不访问已经销毁的 Tab.vars。
    // 标记不能在这里立即删除：OnCloseTab 可能晚于 runCommand 返回才触发。
    checkpoint(entry)
    setCleanupMarker(tab)
    var command = createCommand(tab)
    command.runCommand('GO TABCLOSE=' + tab + ',force')
    if (containsTab(snapshotTabs(lister), tab)) {
      ok = false
    }
  }
  return ok
}

/** @param {DOpusLister} lister @param {any} entry @param {string} token @returns {boolean} */
function restoreWindowState(lister, entry, token) {
  var source = getSideTab(lister, 'left')
  if (!source) {
    return false
  }
  var layout = entry.dual === 2 ? 'horiz' : entry.dual === 1 ? 'vert' : 'off'
  createCommand(source).runCommand('SET DUAL=' + layout)
  lister.update()
  var ok = Number(lister.dual) === entry.dual
  var sides = ['left', 'right']
  for (var s = 0; s < sides.length; s++) {
    var side = sides[s]
    var tabs = getListerTabs(lister, side)
    if (collectionCount(tabs) !== entry[side].length) {
      ok = false
    }
    for (var i = 0; i < entry[side].length; i++) {
      var target = findSlotTab(lister, token, side + ':' + i)
      if (!target || !tabs[i] || String(tabs[i]) !== String(target)
        || !samePath(String(target.path), entry[side][i]) || !!target.right !== (side === 'right')) {
        ok = false
      }
    }
    var selected = entry.visible && entry.visible[side]
    if (typeof selected === 'number' && selected >= 0) {
      ok = activateRestoredTab(lister, { side: side, index: selected, path: entry[side][selected] }) && ok
    }
  }
  if (entry.active) {
    ok = activateRestoredTab(lister, entry.active) && ok
    createCommand(source).runCommand('SET SOURCE=' + entry.active.side)
    lister.update()
    var active = findSlotTab(lister, token, entry.active.side + ':' + entry.active.index)
    ok = !!active && String(lister.activeTab) === String(active) && ok
  }
  return ok
}

/**
 * 恢复一个缓存条目
 * @param {DOpusCommand} cmd
 * @param {any} entry
 * @returns {any}
 */
function restoreCacheEntry(cmd, entry) {
  if (entry.type === 'tab') {
    return restoreTabEntry(cmd, entry)
  }
  if (entry.type === 'lister') {
    return restoreListerEntry(cmd, entry)
  }

  DOpus.output('未知缓存类型: ' + entry.type, true)
  return recoveryResult('failed', 0, 0, '无效缓存，请在管理器中删除')
}

/** @param {DOpusCommand} command @param {string} id @returns {any} */
function recoverCacheId(command, id) {
  var lock = RESTORE_LOCK_PREFIX + id
  if (Script.vars.Exists(lock)) {
    return recoveryResult('skipped', 0, 0, '该记录正在恢复')
  }
  Script.vars.Set(lock, true)
  var entry = null
  try {
    var cache = getCache()
    var index = findCacheId(cache, id)
    if (index < 0) {
      return recoveryResult('skipped', 0, 0, '记录已被删除或裁剪')
    }
    entry = parseCacheEntry(cache[index])
    var result = restoreCacheEntry(command, entry)
    if (result.state === 'success') {
      updateCacheEntry(id, null)
    }
    return result
  } catch (e) {
    // 执行前已写入 opening。异常时保留该状态，禁止未经核对的再次创建。
    return recoveryResult('uncertain', 0, 0, '恢复中断，缓存及进度已保留: ' + String(e))
  } finally {
    Script.vars.Delete(lock)
  }
}

/** @param {any} result */
function logRecoveryResult(result) {
  var text = result.state === 'success' ? '✓ 已恢复' : '恢复状态: ' + result.state
  DOpus.output(text + '（确认 ' + result.restored + '，未完成 ' + result.failed + '）'
    + (result.message ? ' ' + result.message : ''), result.state !== 'success' && result.state !== 'skipped')
}

/**
 * 恢复标签页
 * @param {DOpusScriptCommandData} cmdData
 */
function OnRecoverTab(cmdData) {
  var args = cmdData.func.args
  var cmd = cmdData.func.command
  var cache = getCache()
  var cacheSize = cache.length

  if (cacheSize === 0) {
    DOpus.output('没有可恢复的标签页')
    return
  }

  var rawIndex = -1
  if (args.got_arg.index && args.index !== '') {
    rawIndex = Number(args.index)
  }

  var index = resolveCacheIndex(cacheSize, rawIndex)
  if (index === null) {
    DOpus.output('索引超出范围: ' + rawIndex + '（有效范围: -' + cacheSize + ' ~ ' + (cacheSize - 1) + '）', true)
    return
  }

  var entry = parseCacheEntry(cache[index])
  logRecoveryResult(recoverCacheId(cmd, entry.id))
}

/**
 * 清除所有缓存
 * @param {DOpusScriptCommandData} cmdData 
 */
function OnClearRecoverTabCache(cmdData) {
  var cache = getCache()
  var count = cache.length
  clearAllTabCache()

  if (count > 0) {
    DOpus.output('✓ 已清除 ' + count + ' 条关闭标签页缓存')
  } else {
    DOpus.output('缓存为空')
  }
}

/**
 * 界面只保存稳定 ID；缓存长度变化不影响用户选中的条目。
 * @param {any} checked
 * @param {string[]} displayedIds
 * @returns {string[]}
 */
function getCheckedCacheIds(checked, displayedIds) {
  var ids = []
  if (!checked || typeof checked.length !== 'number') {
    return ids
  }
  for (var displayIndex = 0; displayIndex < checked.length && displayIndex < displayedIds.length; displayIndex++) {
    if (checked[displayIndex]) {
      ids.push(displayedIds[displayIndex])
    }
  }
  return ids
}

/**
 * 格式化显示时间
 * @param {number} time
 * @returns {string}
 */
function formatRelativeTime(time) {
  var ms = Number(time)
  if (!isFinite(ms) || ms <= 0) {
    return ''
  }

  var diff = new Date().getTime() - ms
  if (diff < 0) {
    diff = 0
  }

  if (diff < 60000) {
    return '刚刚'
  }
  if (diff < 3600000) {
    return Math.floor(diff / 60000) + ' 分钟前'
  }
  if (diff < 86400000) {
    return Math.floor(diff / 3600000) + ' 小时前'
  }

  var date = new Date(ms)
  return date.getFullYear() + '-'
    + pad2(date.getMonth() + 1) + '-'
    + pad2(date.getDate()) + ' '
    + pad2(date.getHours()) + ':'
    + pad2(date.getMinutes())
}

/**
 * 补零
 * @param {number} value
 * @returns {string}
 */
function pad2(value) {
  return value < 10 ? '0' + value : String(value)
}

/**
 * 格式化缓存列表项
 * @param {any} entry
 * @param {number} cacheIndex
 * @param {number} cacheSize
 * @returns {string}
 */
function formatCacheChoice(entry, cacheIndex, cacheSize) {
  var indexLabel = '[' + (cacheIndex - cacheSize) + ']'

  if (!entry || entry.type === 'invalid') {
    return indexLabel + ' [无效缓存]'
  }

  var type = entry.type === 'lister' ? 'LISTER' : 'TAB'
  var detail
  if (entry.type === 'lister') {
    var total = entry.left.length + entry.right.length
    var firstPath = entry.left.length > 0 ? entry.left[0] : entry.right[0]
    detail = total + ' tabs  ' + (firstPath || '')
  } else {
    detail = entry.path
  }

  var time = formatRelativeTime(entry.time)
  return indexLabel + ' [' + type + '] ' + detail
    + (entry.progress ? '  [未完成/需检查]' : '') + (time ? '  ' + time : '')
}

/**
 * 恢复勾选的缓存条目
 * @param {DOpusScriptCommandData} cmdData
 * @param {string[]} ids
 */
function restoreSelectedEntries(cmdData, ids) {
  var cmd = cmdData.func.command
  var success = 0
  var failed = 0

  for (var i = 0; i < ids.length; i++) {
    var result = recoverCacheId(cmd, ids[i])
    logRecoveryResult(result)
    if (result.state === 'success') {
      success++
    } else {
      failed++
    }
  }

  DOpus.output('\n管理器恢复: 成功 ' + success + '，失败 ' + failed, failed > 0)
}

/**
 * 删除勾选的缓存条目
 * @param {string[]} ids
 */
function deleteSelectedEntries(ids) {
  DOpus.output('✓ 已删除 ' + deleteCacheIds(ids) + ' 条缓存（已消失的条目跳过）')
}

/**
 * 打开缓存管理器
 * @param {DOpusScriptCommandData} cmdData
 */
function OnOpenRecoverTabManager(cmdData) {
  while (true) {
    var cache = getCache()
    var maxSize = getMaxCacheSize()
    var choices = []
    var displayedIds = []
    for (var displayIndex = 0; displayIndex < cache.length; displayIndex++) {
      var cacheIndex = cache.length - 1 - displayIndex
      var entry = parseCacheEntry(cache[cacheIndex])
      choices.push(formatCacheChoice(entry, cacheIndex, cache.length))
      displayedIds.push(entry.id)
    }

    var dlg = cmdData.func.dlg()
    dlg.message = '当前 ' + cache.length + '/' + maxSize + ' 条'
    dlg.title = '标签缓存管理器'
    dlg.sort = false
    dlg.detach = false

    if (cache.length === 0) {
      dlg.buttons = '关闭'
      dlg.show()
      return
    }

    dlg.buttons = '恢复勾选|删除勾选|全部清除|取消'
    dlg.choices = choices
    dlg.list = 0

    var result = dlg.show()
    if (!result || result > 3) {
      return
    }

    if (result === 1) {
      var restoreIds = getCheckedCacheIds(dlg.list, displayedIds)
      if (restoreIds.length === 0) {
        DOpus.dlg().request('请先勾选至少一项', '确定')
        continue
      }
      restoreSelectedEntries(cmdData, restoreIds)
    } else if (result === 2) {
      var deleteIds = getCheckedCacheIds(dlg.list, displayedIds)
      if (deleteIds.length === 0) {
        DOpus.dlg().request('请先勾选至少一项', '确定')
        continue
      }
      deleteSelectedEntries(deleteIds)
    } else if (result === 3) {
      var confirm = DOpus.dlg().request('确定清除当前列表中的 ' + displayedIds.length + ' 条缓存吗？之后新增的记录将保留。', '清除|取消')
      if (confirm) {
        deleteSelectedEntries(displayedIds)
        return
      }
    }
  }
}

/**
 * 关闭标签页时写入缓存
 * @param {DOpusCloseTabData} closeTabData
 */
function OnCloseTab(closeTabData) {
  var tab = closeTabData.tab
  if (!tab) {
    return
  }

  var path = tab.path ? String(tab.path) : ''
  if (!path) {
    return
  }

  var markerKey = cleanupMarkerKey(tab)
  if (Script.vars.Exists(markerKey)) {
    var marker = null
    try {
      marker = JSON.parse(String(Script.vars.Get(markerKey)))
    } catch (e) {
      marker = null
    }
    if (marker === true || cleanupMarkerMatches(marker, path, !!tab.right, new Date().getTime())) {
      Script.vars.Delete(markerKey)
      return
    }
    // 过期或句柄被复用：删除陈旧标记，按正常关闭记录。
    Script.vars.Delete(markerKey)
  }

  appendCacheEntry({
    type: 'tab',
    path: path,
    right: !!tab.right,
    time: new Date().getTime()
  })
}

/**
 * 关闭窗口时写入缓存
 * @param {DOpusCloseListerData} closeListerData
 */
function OnCloseLister(closeListerData) {
  if (!Script.config[CONFIG_ENABLE_LISTER_CACHE]) {
    return
  }

  var lister = closeListerData.lister
  if (!lister) {
    return
  }

  try {
    lister.update()
  } catch (e) {
    // 某些关闭阶段可能不支持 Update，继续读取现有快照
  }

  var left = collectTabPaths(getListerTabs(lister, 'left'))
  var right = collectTabPaths(getListerTabs(lister, 'right'))
  if (left.length + right.length < getMinListerSize()) {
    return
  }

  appendCacheEntry({
    type: 'lister',
    left: left,
    right: right,
    active: findActiveTab(lister),
    visible: {
      left: findVisibleTab(getListerTabs(lister, 'left')),
      right: findVisibleTab(getListerTabs(lister, 'right'))
    },
    dual: getListerDual(lister, right.length > 0),
    time: new Date().getTime()
  })
}

/**
 * 清除所有缓存
 */
function clearAllTabCache() {
  if (Script.vars.Exists(CACHE_KEY)) {
    Script.vars.Delete(CACHE_KEY)
  }
  if (Script.vars.Exists(LEGACY_CACHE_KEY)) {
    Script.vars.Delete(LEGACY_CACHE_KEY)
  }
}
