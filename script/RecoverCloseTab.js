///<reference path="../types/_DOpusDefinitions.d.ts" />
//@ts-check
// RecoverCloseTab
// (c) 2024 nyable

// This is a script for Directory Opus.
// See https://www.gpsoft.com.au/endpoints/redirect.php?page=scripts for development information.
var CACHE_KEY = 'CLOSED_TAB_CACHE_LIST_V2'
var LEGACY_CACHE_KEY = 'CLOSED_TAB_CACHE_LIST'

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
  initData.version = "1.3"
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

  // 旧版缓存只清理一次，不参与读取或格式转换
  try {
    if (initData.vars.Exists(LEGACY_CACHE_KEY)) {
      initData.vars.Delete(LEGACY_CACHE_KEY)
    }
  } catch (e) {
    // 清理失败不影响新缓存
  }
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
 * 获取关闭标签页缓存；不存在时返回空 Vector
 * @returns {DOpusVector<string>}
 */
function getCache() {
  if (!Script.vars.Exists(CACHE_KEY)) {
    return DOpus.create().vector()
  }

  var value = Script.vars.Get(CACHE_KEY)
  if (!value || typeof value === 'string' || typeof value.length !== 'number') {
    return DOpus.create().vector()
  }

  // 读取时也应用最大缓存数，避免降低配置后旧条目一直保留
  if (trimCache(value, false) > 0) {
    saveCache(value)
  }

  return value
}

/**
 * 保存缓存并同步持久化设置
 * @param {DOpusVector<string>} value
 */
function saveCache(value) {
  Script.vars.Set(CACHE_KEY, value)
  Script.Vars(CACHE_KEY).persist = !!Script.config[CONFIG_CACHE_PERSIST]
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
 * 解析 V2 缓存条目；不兼容旧格式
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

  if (entry.type === 'tab') {
    if (typeof entry.path !== 'string' || !entry.path) {
      return null
    }
    return {
      type: 'tab',
      path: entry.path,
      right: !!entry.right,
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
      left: entry.left,
      right: entry.right,
      active: active,
      dual: dual,
      time: parseTime(entry.time)
    }
  }

  return null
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
 * @param {string[]} left
 * @param {string[]} right
 * @returns {{side: string, index: number, path: string}|null}
 */
function findActiveTab(lister, left, right) {
  var tab = lister.activeTab
  if (!tab || !tab.path) {
    return null
  }

  var path = String(tab.path)

  var side = tab.right ? 'right' : 'left'
  var paths = side === 'right' ? right : left
  var index = -1

  for (var i = 0; i < paths.length; i++) {
    if (paths[i] === path) {
      index = i
      break
    }
  }

  if (index < 0) {
    index = paths.length - 1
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
  return noFocusRecoveredTab() ? ' NEWTAB=nofocus' : ' NEWTAB'
}

/**
 * 双窗格布局参数
 * @param {number} dual
 * @returns {string}
 */
function layoutSuffix(dual) {
  if (dual === 1) {
    return '=vert'
  }
  if (dual === 2) {
    return '=horiz'
  }
  return ''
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

  // 官方文档使用 newlisters；类型声明中为 newListers，两者兼容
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
  var count = collectionCount(tabs)

  if (count < 1) {
    return false
  }

  // 先按原索引校验路径；路径一致时优先保留重复路径中的原位置
  var target = null
  var targetIndex = -1
  var indexedTab = null
  if (active.index >= 0 && active.index < count) {
    indexedTab = tabs[active.index]
  }
  if (indexedTab && indexedTab.path
    && String(indexedTab.path) === active.path) {
    target = indexedTab
    targetIndex = active.index
  }

  // 恢复过程中标签顺序可能变化，再按路径查找
  if (!target && active.path) {
    for (var i = 0; i < count; i++) {
      var tab = tabs[i]
      if (tab && tab.path && String(tab.path) === active.path) {
        target = tab
        targetIndex = i
        break
      }
    }
  }

  if (!target && indexedTab) {
    target = indexedTab
    targetIndex = active.index
  }

  if (!target) {
    DOpus.output('[lister]未找到活动标签页', true)
    return false
  }

  var command = DOpus.create().command()
  command.setSourceTab(target)
  var line = 'GO TABSELECT=$' + target
  DOpus.output('[lister]Activate command: ' + line)

  if (command.runCommand(line)) {
    return true
  }

  // 少数情况下 $Tab 语法不可用，退回到索引
  var fallback = DOpus.create().command()
  fallback.setSourceTab(target)
  return !!fallback.runCommand('GO TABSELECT=' + targetIndex)
}

/**
 * 恢复单个标签页
 * @param {DOpusCommand} cmd
 * @param {{type: string, path: string, right: boolean, time: number}} entry
 * @returns {boolean}
 */
function restoreTabEntry(cmd, entry) {
  var line = 'GO "' + entry.path + '"' + newTabSuffix()
    + (entry.right ? ' OPENINRIGHT' : ' OPENINLEFT')
  DOpus.output('[tab]Run command: ' + line)
  return !!cmd.runCommand(line)
}

/**
 * 恢复整个 Lister
 * @param {DOpusCommand} cmd
 * @param {{type: string, left: string[], right: string[], active: {side: string, index: number, path: string}|null, dual: number, time: number}} entry
 * @returns {boolean}
 */
function restoreListerEntry(cmd, entry) {
  var left = entry.left
  var right = entry.right

  if (left.length === 0 && right.length === 0) {
    return false
  }

  var openCmd = DOpus.create().command()
  var firstLeftUsed = left.length > 0
  var openLine

  if (firstLeftUsed) {
    openLine = 'GO "' + left[0] + '" NEW=nodual'
  } else {
    openLine = 'GO "' + right[0] + '" NEW=nodual OPENINRIGHT' + layoutSuffix(entry.dual)
  }

  DOpus.output('[lister]Begin command: ' + openLine)
  if (!openCmd.runCommand(openLine)) {
    return false
  }

  var newLister = getNewLister(openCmd)
  if (!newLister) {
    DOpus.output('[lister]无法获取新建的 Lister', true)
    return false
  }
  newLister.update()

  var ok = true
  var leftStart = firstLeftUsed ? 1 : 0
  var rightStart = 0

  // 第一条右侧路径：创建右侧窗格及第一个右侧标签页
  if (left.length > 0 && right.length > 0) {
    var rightCmd = DOpus.create().command()
    var leftSource = getSideTab(newLister, 'left')
    if (leftSource) {
      rightCmd.setSourceTab(leftSource)
    }

    var rightLine = 'GO "' + right[0] + '"' + newTabSuffix()
      + ' OPENINRIGHT' + layoutSuffix(entry.dual)
    DOpus.output('[lister]Right command: ' + rightLine)
    if (!rightCmd.runCommand(rightLine)) {
      ok = false
    }
    newLister.update()
    rightStart = 1
  } else if (left.length === 0) {
    rightStart = 1
  }

  // 恢复剩余的左侧标签页
  for (var i = leftStart; i < left.length; i++) {
    var leftCmd = DOpus.create().command()
    var leftTab = getSideTab(newLister, 'left')
    if (leftTab) {
      leftCmd.setSourceTab(leftTab)
    }

    var leftLine = 'GO "' + left[i] + '"' + newTabSuffix() + ' OPENINLEFT'
    DOpus.output('[lister]Left tab: ' + leftLine)
    if (!leftCmd.runCommand(leftLine)) {
      ok = false
    }
    newLister.update()
  }

  // 恢复剩余的右侧标签页
  for (var j = rightStart; j < right.length; j++) {
    var rightTabCmd = DOpus.create().command()
    var rightTab = getSideTab(newLister, 'right')
    if (rightTab) {
      rightTabCmd.setSourceTab(rightTab)
    }

    var rightTabLine = 'GO "' + right[j] + '"' + newTabSuffix()
      + ' OPENINRIGHT' + layoutSuffix(entry.dual)
    DOpus.output('[lister]Right tab: ' + rightTabLine)
    if (!rightTabCmd.runCommand(rightTabLine)) {
      ok = false
    }
    newLister.update()
  }

  // 恢复活动标签页；NO_FOCUS_RECOVERED_TAB 为 true 时不抢焦点
  if (!noFocusRecoveredTab() && entry.active) {
    if (!activateRestoredTab(newLister, entry.active)) {
      // 活动标签恢复失败不应把整个窗口标记为失败
      DOpus.output('[lister]活动标签页恢复失败，但窗口标签页已恢复', true)
    }
  }

  return ok
}

/**
 * 恢复一个缓存条目
 * @param {DOpusCommand} cmd
 * @param {any} entry
 * @returns {boolean}
 */
function restoreCacheEntry(cmd, entry) {
  if (entry.type === 'tab') {
    return restoreTabEntry(cmd, entry)
  }
  if (entry.type === 'lister') {
    return restoreListerEntry(cmd, entry)
  }

  DOpus.output('未知缓存类型: ' + entry.type, true)
  return false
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
  cache.erase(index)
  saveCache(cache)

  if (!entry) {
    DOpus.output('缓存数据无效，已移除', true)
    return
  }

  DOpus.output('恢复缓存 [' + (index - cacheSize) + ']: ' + entry.type)

  var restored = false
  try {
    restored = restoreCacheEntry(cmd, entry)
  } catch (e) {
    // @ts-ignore
    DOpus.output('恢复失败: ' + e.message, true)
  }

  if (restored) {
    DOpus.output('✓ 已恢复')
  } else {
    DOpus.output('✗ 恢复失败，缓存条目已移除', true)
  }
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
 * 获取勾选的缓存索引，按从大到小排序，避免删除时索引偏移
 * @param {any} checked
 * @param {number} cacheSize
 * @returns {number[]}
 */
function getCheckedCacheIndices(checked, cacheSize) {
  var indices = []
  if (!checked || typeof checked.length !== 'number') {
    return indices
  }

  for (var displayIndex = 0; displayIndex < checked.length && displayIndex < cacheSize; displayIndex++) {
    if (checked[displayIndex]) {
      indices.push(cacheSize - 1 - displayIndex)
    }
  }

  for (var i = 0; i < indices.length - 1; i++) {
    for (var j = i + 1; j < indices.length; j++) {
      if (indices[j] > indices[i]) {
        var tmp = indices[i]
        indices[i] = indices[j]
        indices[j] = tmp
      }
    }
  }

  return indices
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

  if (!entry) {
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
  return indexLabel + ' [' + type + '] ' + detail + (time ? '  ' + time : '')
}

/**
 * 恢复勾选的缓存条目
 * @param {DOpusScriptCommandData} cmdData
 * @param {DOpusVector<string>} cache
 * @param {number[]} indices
 */
function restoreSelectedEntries(cmdData, cache, indices) {
  var cmd = cmdData.func.command
  var success = 0
  var failed = 0

  for (var i = 0; i < indices.length; i++) {
    var index = indices[i]
    var entry = parseCacheEntry(cache[index])
    cache.erase(index)
    saveCache(cache)

    if (!entry) {
      DOpus.output('  ✗ 无效缓存，已移除', true)
      failed++
      continue
    }

    var restored = false
    try {
      restored = restoreCacheEntry(cmd, entry)
    } catch (e) {
      // @ts-ignore
      DOpus.output('  ✗ 恢复失败: ' + e.message, true)
    }

    if (restored) {
      success++
    } else {
      failed++
    }
  }

  DOpus.output('\n管理器恢复: 成功 ' + success + '，失败 ' + failed, failed > 0)
}

/**
 * 删除勾选的缓存条目
 * @param {DOpusVector<string>} cache
 * @param {number[]} indices
 */
function deleteSelectedEntries(cache, indices) {
  for (var i = 0; i < indices.length; i++) {
    cache.erase(indices[i])
  }
  saveCache(cache)
  DOpus.output('✓ 已删除 ' + indices.length + ' 条缓存')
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
    for (var displayIndex = 0; displayIndex < cache.length; displayIndex++) {
      var cacheIndex = cache.length - 1 - displayIndex
      choices.push(formatCacheChoice(parseCacheEntry(cache[cacheIndex]), cacheIndex, cache.length))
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
      var restoreIndices = getCheckedCacheIndices(dlg.list, cache.length)
      if (restoreIndices.length === 0) {
        DOpus.dlg().request('请先勾选至少一项', '确定')
        continue
      }
      restoreSelectedEntries(cmdData, cache, restoreIndices)
    } else if (result === 2) {
      var deleteIndices = getCheckedCacheIndices(dlg.list, cache.length)
      if (deleteIndices.length === 0) {
        DOpus.dlg().request('请先勾选至少一项', '确定')
        continue
      }
      deleteSelectedEntries(cache, deleteIndices)
    } else if (result === 3) {
      var confirm = DOpus.dlg().request('确定清除全部 ' + cache.length + ' 条缓存吗？', '清除|取消')
      if (confirm) {
        clearAllTabCache()
        DOpus.output('✓ 已清除全部关闭标签页缓存')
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

  var path = String(tab.path)
  if (!path) {
    return
  }

  var value = getCache()
  trimCache(value, true)
  value.push_back(JSON.stringify({
    type: 'tab',
    path: path,
    right: !!tab.right,
    time: new Date().getTime()
  }))
  saveCache(value)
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

  var value = getCache()
  trimCache(value, true)
  value.push_back(JSON.stringify({
    type: 'lister',
    left: left,
    right: right,
    active: findActiveTab(lister, left, right),
    dual: getListerDual(lister, right.length > 0),
    time: new Date().getTime()
  }))
  saveCache(value)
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
