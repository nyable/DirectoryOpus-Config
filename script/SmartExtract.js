///<reference path="../types/_DOpusDefinitions.d.ts" />
//@ts-check
// SmartExtract
// (c) 2024 nyable

/**
 * 智能解压 - 自动避免无意义的文件夹嵌套
 * 
 * 配置项:
 * - WRAP_SINGLE_FILE: 单个文件是否创建文件夹
 * - RENAME_FOLDER_TO_ARCHIVE: 单个文件夹是否重命名为压缩包名
 * - FORCE_UNNEST: 强制取消嵌套（单个文件夹时始终直接解压）
 * - IGNORE_METADATA: 判断嵌套时是否忽略系统元数据
 */

// 配置项
var CONFIG_WRAP_SINGLE_FILE = 'WRAP_SINGLE_FILE'
var CONFIG_RENAME_FOLDER = 'RENAME_FOLDER_TO_ARCHIVE'
var CONFIG_FORCE_UNNEST = 'FORCE_UNNEST'
var CONFIG_IGNORE_METADATA = 'IGNORE_METADATA'

// Windows ERROR_NO_MORE_FILES：枚举正常结束时也可能返回，不能当作读取失败
var ERROR_NO_MORE_FILES = 18
// 冲突预检查最多读取的根项目数，避免超大压缩包拖慢启动
var MAX_ROOT_SCAN = 200

/**
 * Called by Directory Opus to initialize the script
 * @param {DOpusScriptInitData} initData 
 */
function OnInit(initData) {
  initData.name = "SmartExtract"
  initData.version = "2.7"
  initData.copyright = "(c) 2024 nyable"
  initData.desc = "智能解压 - 自动避免无意义的文件夹嵌套"
  initData.default_enable = true
  initData.min_version = "12.0"

  var cmd = initData.addCommand()
  cmd.name = 'SmartExtract'
  cmd.method = 'OnSmartExtract'
  cmd.desc = initData.desc
  cmd.label = "SmartExtract"
  cmd.template = "SOURCE/M"

  // 配置选项
  initData.config[CONFIG_WRAP_SINGLE_FILE] = true
  initData.config[CONFIG_RENAME_FOLDER] = false
  initData.config[CONFIG_FORCE_UNNEST] = false
  initData.config[CONFIG_IGNORE_METADATA] = false

  var configDesc = DOpus.create().map()
  configDesc.set(CONFIG_WRAP_SINGLE_FILE, '单个文件是否创建文件夹包裹')
  configDesc.set(CONFIG_RENAME_FOLDER, '单个文件夹是否重命名为压缩包名（存在同名目录时回退为子文件夹解压）')
  configDesc.set(CONFIG_FORCE_UNNEST, '强制取消嵌套（单个文件夹时始终直接解压）')
  configDesc.set(CONFIG_IGNORE_METADATA, '判断嵌套时忽略 __MACOSX、.DS_Store 等系统元数据（仅影响判断，解压时仍可能出现）')
  initData.config_desc = configDesc
}

/**
 * 获取当前配置快照，确保日志与实际执行使用同一组设置
 * @returns {{wrapSingleFile: boolean, renameFolder: boolean, forceUnnest: boolean, ignoreMetadata: boolean}}
 */
function getConfig() {
  return {
    wrapSingleFile: !!Script.config[CONFIG_WRAP_SINGLE_FILE],
    renameFolder: !!Script.config[CONFIG_RENAME_FOLDER],
    forceUnnest: !!Script.config[CONFIG_FORCE_UNNEST],
    ignoreMetadata: !!Script.config[CONFIG_IGNORE_METADATA]
  }
}

/**
 * 把布尔配置格式化为日志文本
 * @param {boolean} value
 * @returns {string}
 */
function formatToggle(value) {
  return value ? '开' : '关'
}

/**
 * 格式化文件系统错误码，并保留错误码本身便于排查
 * @param {number} code
 * @returns {string}
 */
function formatFsError(code) {
  var message = ''
  try {
    message = DOpus.fsUtil().getErrorMsg(code)
  } catch (e) {
    // 非系统错误码可能没有对应的本地化文本
  }
  return (message ? message + ' ' : '') + '(错误码 ' + code + ')'
}

/**
 * 输出本次解压使用的配置
 * @param {{wrapSingleFile: boolean, renameFolder: boolean, forceUnnest: boolean, ignoreMetadata: boolean}} config
 */
function logConfig(config) {
  DOpus.output('⚙ 设置: 单文件包裹=' + formatToggle(config.wrapSingleFile)
    + ' | 根文件夹重命名=' + formatToggle(config.renameFolder)
    + ' | 强制取消嵌套=' + formatToggle(config.forceUnnest)
    + ' | 忽略元数据=' + formatToggle(config.ignoreMetadata))
}

/**
 * 主函数 - 处理用户选择的压缩包
 * @param {DOpusScriptCommandData} cmdData 
 */
function OnSmartExtract(cmdData) {
  var cmd = cmdData.func.command
  var sources = collectSourcePaths(cmdData)

  if (sources.length === 0) {
    DOpus.output('请选择至少一个压缩包', true)
    return
  }

  var config = getConfig()
  DOpus.output('📦 处理 ' + sources.length + ' 个选中项')
  logConfig(config)

  var success = 0
  var skipped = 0
  var failed = 0

  for (var i = 0; i < sources.length; i++) {
    var status = 'failed'
    try {
      status = processArchive(cmd, sources[i], i + 1, sources.length, config)
    } catch (e) {
      // @ts-ignore
      DOpus.output('  ✗ 处理失败: ' + sources[i] + ' - ' + e.message, true)
    }

    if (status === 'ok') {
      success++
    } else if (status === 'skipped') {
      skipped++
    } else {
      failed++
    }
  }

  DOpus.output('\n完成: 成功 ' + success + '，跳过 ' + skipped + '，失败 ' + failed, failed > 0)
}

/**
 * 将 DOpusPath 安全转换为字符串。
 * 注意：不要调用 path.toString()，部分 DOpus 上下文会报
 * “对象不支持 toString 属性或方法”，应使用 String(path)。
 * @param {any} value
 * @returns {string}
 */
function pathToString(value) {
  return (value === null || value === undefined) ? '' : String(value)
}

/**
 * 把 Item / Path / 字符串统一转换为路径字符串
 * @param {any} value
 * @returns {string}
 */
function itemPath(value) {
  if (typeof value === 'string') {
    return value
  }
  try {
    if (value && value.realpath) {
      return pathToString(value.realpath)
    }
  } catch (e) {
    // 非 Item 对象可能不支持 realpath，继续尝试字符串化
  }
  return pathToString(value)
}

/**
 * 获取本次要处理的路径列表
 * @param {DOpusScriptCommandData} cmdData
 * @returns {string[]}
 */
function collectSourcePaths(cmdData) {
  var args = cmdData.func.args
  var source = args.got_arg.source
    ? args.source
    : (cmdData.func.sourcetab ? cmdData.func.sourcetab.selected : null)
  var paths = []

  if (!source) {
    return paths
  }

  if (typeof source === 'string') {
    if (source) {
      paths.push(source)
    }
    return paths
  }

  var count = null
  try {
    if (typeof source.count === 'number') {
      count = source.count
    } else if (typeof source.length === 'number') {
      count = source.length
    }
  } catch (e) {
    // COM 对象可能不支持 count/length，此时按单个路径处理
    count = null
  }

  if (count === null) {
    var singlePath = itemPath(source)
    if (singlePath) {
      paths.push(singlePath)
    }
    return paths
  }

  for (var i = 0; i < count; i++) {
    var path = itemPath(source[i])
    if (path) {
      paths.push(path)
    }
  }

  return paths
}

/**
 * 处理单个压缩包
 * @param {DOpusCommand} cmd 
 * @param {string} archivePath 
 * @param {number} index
 * @param {number} total
 * @param {{wrapSingleFile: boolean, renameFolder: boolean, forceUnnest: boolean, ignoreMetadata: boolean}} [config]
 * @returns {'ok'|'skipped'|'failed'}
 */
function processArchive(cmd, archivePath, index, total, config) {
  config = config || getConfig()

  var item = DOpus.fsUtil().getItem(archivePath)
  if (!item) {
    DOpus.output('✗ 文件不存在: ' + archivePath, true)
    return 'failed'
  }

  if (item.is_dir) {
    DOpus.output('\n跳过文件夹: ' + item.name)
    return 'skipped'
  }

  var isArchive = true
  try {
    isArchive = !!item.inGroup('Archives')
  } catch (e) {
    // 某些来源的 Item 可能不支持 InGroup，此时不做过滤
  }

  if (!isArchive) {
    DOpus.output('\n跳过非压缩包: ' + item.name)
    return 'skipped'
  }

  var zipPath = pathToString(item.realpath)
  var zipName = item.name_stem_m || item.name_stem
  var parentPath = pathToString(item.path)

  if (!zipPath || !parentPath) {
    DOpus.output('  ✗ 无法获取文件路径: ' + item.name, true)
    return 'failed'
  }

  DOpus.output('\n处理 (' + index + '/' + total + '): ' + item.name)

  // 分析压缩包结构
  var structure = analyzeArchive(zipPath, config.ignoreMetadata)
  if (structure === null) {
    return 'skipped'
  }
  if (!structure) {
    return 'failed'
  }

  // 决定解压策略，并在写入前检查真实目标路径，避免静默覆盖/合并
  var strategy = determineStrategy(structure, zipName, config)
  var conflict = detectStrategyConflict(strategy, parentPath, zipName, structure)
  var conflictPolicy = 'ask'

  if (conflict.hasConflict) {
    var choice = promptExtractConflict(conflict.paths)
    if (choice === 1) {
      conflictPolicy = 'replace'
      DOpus.output('  ⚠ 用户选择覆盖已存在的项目')
    } else if (choice === 2) {
      var uniqueName = makeUniqueFolderName(parentPath, zipName)
      var uniquePath = joinPath(parentPath, uniqueName)
      if (!createDestinationFolder(cmd, uniquePath)) {
        DOpus.output('  ✗ 无法创建新文件夹: ' + uniquePath, true)
        return 'failed'
      }
      strategy = {
        action: 'direct',
        needRename: false,
        oldName: '',
        newName: '',
        destinationPath: uniquePath,
        description: '检测到冲突 → 解压到新文件夹 "' + uniqueName + '"'
      }
      conflictPolicy = 'skip'
    } else {
      DOpus.output('  - 用户取消，跳过: ' + item.name)
      return 'skipped'
    }
  }

  // 执行解压
  return executeStrategy(cmd, zipPath, parentPath, strategy, conflictPolicy) ? 'ok' : 'failed'
}

/**
 * 判断根条目是否为常见的系统元数据
 * @param {string} name 
 * @returns {boolean}
 */
function isMetadataName(name) {
  var lower = String(name).toLowerCase()
  return lower === '__macosx'
    || lower === '.ds_store'
    || lower === 'thumbs.db'
    || lower === 'desktop.ini'
    || lower.indexOf('._') === 0
}

/**
 * 分析压缩包结构
 * @param {string} archivePath 
 * @param {boolean} ignoreMetadata 
 * @returns {{rootCount: number, hasRootFolder: boolean, isSingleFile: boolean, rootItemName: string}|null|undefined}
 */
function analyzeArchive(archivePath, ignoreMetadata) {
  /** @type {DOpusFolderEnum|null} */
  var dirEnum = null

  try {
    dirEnum = DOpus.fsUtil().readDir(archivePath)

    var rootItems = []
    var metadataCount = 0

    // 收集所有根项目名称用于解压前冲突检查；最多读取 MAX_ROOT_SCAN 个。
    while (rootItems.length < MAX_ROOT_SCAN && !dirEnum.complete) {
      var item = (/** @type {DOpusItem} */ (dirEnum.next()))
      if (!item) {
        break
      }

      if (ignoreMetadata && isMetadataName(item.name)) {
        metadataCount++
        continue
      }

      rootItems.push({
        name: String(item.name),
        is_dir: !!item.is_dir
      })
    }

    var count = rootItems.length

    if (count === 0) {
      // 枚举正常结束也可能返回 ERROR_NO_MORE_FILES(18)，不能当作读取失败。
      // 只有完全没有读到根条目时才根据错误码区分空包、加密包或损坏包；
      // 已读到条目时继续解压，真实失败由解压命令报告。
      var readError = Number(dirEnum.error) || 0
      if (readError && readError !== ERROR_NO_MORE_FILES) {
        DOpus.output('  ✗ 读取失败: ' + formatFsError(readError), true)
        return
      }

      if (metadataCount > 0) {
        DOpus.output('  ⚠ 压缩包仅包含系统元数据')
      } else {
        DOpus.output('  ⚠ 压缩包为空')
      }
      return null
    }

    var isSingleItem = (count === 1)
    var hasRootFolder = isSingleItem && rootItems[0].is_dir
    var isSingleFile = isSingleItem && !rootItems[0].is_dir
    var rootItemName = isSingleItem ? rootItems[0].name : ''
    var rootNames = []
    for (var rootIndex = 0; rootIndex < rootItems.length; rootIndex++) {
      rootNames.push(rootItems[rootIndex].name)
    }

    return {
      rootCount: count,
      hasRootFolder: hasRootFolder,
      isSingleFile: isSingleFile,
      rootItemName: rootItemName,
      rootNames: rootNames
    }
  } catch (e) {
    // @ts-ignore
    DOpus.output('  ✗ 读取失败: ' + e.message, true)
    return
  } finally {
    if (dirEnum) {
      try {
        dirEnum.close()
      } catch (e) {
        // 关闭枚举器失败不影响主流程
      }
    }
  }
}

/**
 * 拼接目录与名称
 * @param {string} parentPath
 * @param {string} name
 * @returns {string}
 */
function joinPath(parentPath, name) {
  var path = DOpus.fsUtil().newPath(parentPath)
  path.add(name)
  return pathToString(path)
}

/**
 * 转义 DOpus 重命名模式中的特殊字符，避免文件名被当成通配符
 * @param {string} value
 * @returns {string}
 */
function escapeRenamePattern(value) {
  return String(value).replace(/([#?|~()\[\]*'])/g, "'$1")
}

/**
 * 检查 Command.files 中是否有失败项
 * @param {DOpusCommand} cmd
 * @returns {boolean}
 */
function commandFileFailed(cmd) {
  try {
    var files = (/** @type {DOpusVector<DOpusItem>} */ (cmd.files))
    if (files && files.count > 0) {
      var file = files[0]
      return !!(file && file.failed)
    }
  } catch (e) {
    // 某些上下文下 files 可能不是可索引集合，忽略即可
  }
  return false
}

/**
 * 避免重命名已存在的目录；有冲突时回退到子文件夹解压
 * @param {{action: string, needRename: boolean, oldName: string, newName: string, description: string}} strategy
 * @param {string} parentPath
 * @returns {{action: string, needRename: boolean, oldName: string, newName: string, description: string}}
 */
function adjustStrategyForConflicts(strategy, parentPath) {
  if (!strategy.needRename) {
    return strategy
  }

  var oldPath = joinPath(parentPath, strategy.oldName)
  var targetPath = joinPath(parentPath, strategy.newName)
  var hasConflict = false

  try {
    var fsUtil = DOpus.fsUtil()
    hasConflict = fsUtil.exists(oldPath) || fsUtil.exists(targetPath)
  } catch (e) {
    // 无法检查时继续按原策略执行
  }

  if (hasConflict) {
    DOpus.output('  ⚠ 目标名称已存在，改为解压到子文件夹以避免重命名已有目录')
    return {
      action: 'sub',
      needRename: false,
      oldName: '',
      newName: '',
      description: '检测到同名目录 → 解压到文件夹'
    }
  }

  return strategy
}

/**
 * 决定解压策略
 * @param {{rootCount: number, hasRootFolder: boolean, isSingleFile: boolean, rootItemName: string}} structure 
 * @param {string} zipName 
 * @param {{wrapSingleFile: boolean, renameFolder: boolean, forceUnnest: boolean, ignoreMetadata: boolean}} [config]
 * @returns {{action: string, needRename: boolean, oldName: string, newName: string, description: string}}
 */
function determineStrategy(structure, zipName, config) {
  config = config || getConfig()
  var wrapSingleFile = config.wrapSingleFile
  var renameFolder = config.renameFolder
  var forceUnnest = config.forceUnnest

  // 情况1: 单个文件
  if (structure.isSingleFile) {
    if (wrapSingleFile) {
      return {
        action: 'sub',
        needRename: false,
        oldName: '',
        newName: '',
        description: '单个文件 "' + structure.rootItemName + '" → 解压到文件夹'
      }
    } else {
      return {
        action: 'direct',
        needRename: false,
        oldName: '',
        newName: '',
        description: '单个文件 "' + structure.rootItemName + '" → 直接解压'
      }
    }
  }

  // 情况2: 单个文件夹
  if (structure.hasRootFolder) {
    var folderName = structure.rootItemName
    var isSameName = (folderName.toLowerCase() === zipName.toLowerCase())

    if (isSameName) {
      // 同名文件夹 → 直接解压
      return {
        action: 'direct',
        needRename: false,
        oldName: '',
        newName: '',
        description: '同名根文件夹 "' + zipName + '" → 直接解压'
      }
    } else if (forceUnnest) {
      // 强制取消嵌套：不同名文件夹
      if (renameFolder) {
        // 重命名为压缩包名
        return {
          action: 'direct',
          needRename: true,
          oldName: folderName,
          newName: zipName,
          description: '强制取消嵌套: "' + folderName + '" → 重命名为 "' + zipName + '"'
        }
      } else {
        // 保持原文件夹名，直接解压
        return {
          action: 'direct',
          needRename: false,
          oldName: '',
          newName: '',
          description: '强制取消嵌套: "' + folderName + '" → 直接解压'
        }
      }
    } else if (renameFolder) {
      // 不强制取消嵌套，但需要重命名
      return {
        action: 'direct',
        needRename: true,
        oldName: folderName,
        newName: zipName,
        description: '根文件夹 "' + folderName + '" → 重命名为 "' + zipName + '"'
      }
    } else {
      // 不强制取消嵌套，也不重命名 → 解压到同名文件夹
      return {
        action: 'sub',
        needRename: false,
        oldName: '',
        newName: '',
        description: '根文件夹 "' + folderName + '" 保持原名 → 解压到 "' + zipName + '/" 内'
      }
    }
  }

  // 情况3: 多个根项目
  return {
    action: 'sub',
    needRename: false,
    oldName: '',
    newName: '',
    description: '多个根项目 → 解压到文件夹'
  }
}

/**
 * 检查目标路径是否存在，读取失败按不存在处理。
 * @param {string} path
 * @returns {boolean}
 */
function safeExists(path) {
  try {
    return !!DOpus.fsUtil().exists(path)
  } catch (e) {
    return false
  }
}

/**
 * @param {string} value
 * @returns {string}
 */
function escapeCommandArg(value) {
  return String(value).replace(/"/g, '""')
}

/**
 * 按策略列出真正会被写入的目标路径。
 * @param {{action: string, needRename: boolean, oldName: string, newName: string, destinationPath?: string}} strategy
 * @param {string} parentPath
 * @param {string} zipName
 * @param {{rootNames?: string[], rootItemName?: string}} structure
 * @returns {{hasConflict: boolean, paths: string[]}}
 */
function detectStrategyConflict(strategy, parentPath, zipName, structure) {
  var paths = []

  if (strategy.destinationPath) {
    return { hasConflict: false, paths: [] }
  }

  if (strategy.action === 'sub') {
    paths.push(joinPath(parentPath, zipName))
  } else if (strategy.needRename) {
    if (strategy.oldName) {
      paths.push(joinPath(parentPath, strategy.oldName))
    }
    if (strategy.newName) {
      paths.push(joinPath(parentPath, strategy.newName))
    }
  } else if (structure && structure.rootNames && structure.rootNames.length > 0) {
    for (var i = 0; i < structure.rootNames.length; i++) {
      paths.push(joinPath(parentPath, structure.rootNames[i]))
    }
  } else if (structure && structure.rootItemName) {
    paths.push(joinPath(parentPath, structure.rootItemName))
  }

  var conflicts = []
  for (var j = 0; j < paths.length; j++) {
    if (safeExists(paths[j])) {
      conflicts.push(paths[j])
    }
  }

  return {
    hasConflict: conflicts.length > 0,
    paths: conflicts
  }
}

/**
 * 三按钮冲突提示。返回 1=覆盖，2=新文件夹，0=取消。
 * @param {string[]} paths
 * @returns {number}
 */
function promptExtractConflict(paths) {
  var message = '目标位置已存在同名项目：\n' + paths.join('\n') + '\n\n请选择处理方式。'
  try {
    var result = DOpus.dlg().request(message, '覆盖并继续|解压到新文件夹|取消', 'SmartExtract 冲突')
    return Number(result) || 0
  } catch (e) {
    return 0
  }
}

/**
 * @param {string} parentPath
 * @param {string} baseName
 * @returns {string}
 */
function makeUniqueFolderName(parentPath, baseName) {
  var name = String(baseName)
  var index = 2
  while (index < 1000) {
    var candidate = name + ' (' + index + ')'
    if (!safeExists(joinPath(parentPath, candidate))) {
      return candidate
    }
    index++
  }
  return name + ' (' + new Date().getTime() + ')'
}

/**
 * 用 CreateFolder 的完整路径形式创建目录；不依赖 CREATEFOLDER + EXTRACT 的未文档化组合。
 * @param {DOpusCommand} cmd
 * @param {string} folderPath
 * @returns {boolean}
 */
function createDestinationFolder(cmd, folderPath) {
  cmd.clearFiles()
  cmd.clearFailed()
  try {
    cmd.setModifier('noexpandenv')
  } catch (e) {
    // 旧版本不支持该修饰符时忽略
  }
  var result = cmd.runCommand('CreateFolder NAME="' + escapeCommandArg(folderPath) + '"')
  return !!result && safeExists(folderPath)
}

/**
 * 执行解压策略
 * @param {DOpusCommand} cmd 
 * @param {string} archivePath 
 * @param {string} parentPath 
 * @param {{action: string, needRename: boolean, oldName: string, newName: string, description: string, destinationPath?: string}} strategy
 * @param {string} [conflictPolicy] ask/replace/skip
 * @returns {boolean}
 */
function executeStrategy(cmd, archivePath, parentPath, strategy, conflictPolicy) {
  DOpus.output('  ' + strategy.description)

  var destinationPath = strategy.destinationPath || parentPath

  // 用 Command.files + SetDest 代替 HERE：HERE 在脚本 Command 中不生效，
  // 且显式路径容易把 []、() 等字符当成通配符。
  cmd.clearFiles()
  cmd.clearFailed()
  if (cmd.addFile(archivePath) < 1) {
    DOpus.output('  ✗ 无法添加解压源文件', true)
    return false
  }
  cmd.setDest(destinationPath)

  var extractCmd = 'COPY EXTRACT'
  if (strategy.action === 'sub' && !strategy.destinationPath) {
    extractCmd += '=sub'
  }
  extractCmd += ' QUEUE=none'
  if (conflictPolicy === 'replace') {
    extractCmd += ' WHENEXISTS=replace,merge'
  } else if (conflictPolicy === 'skip') {
    extractCmd += ' WHENEXISTS=skip'
  } else if (conflictPolicy === 'ask') {
    extractCmd += ' WHENEXISTS=ask'
  }

  var result = cmd.runCommand(extractCmd)
  if (!result || commandFileFailed(cmd)) {
    DOpus.output('  ✗ 解压失败', true)
    return false
  }

  DOpus.output('  ✓ 解压成功')

  // 如果需要重命名
  if (!strategy.needRename) {
    return true
  }

  var oldPath = joinPath(parentPath, strategy.oldName)
  var oldExists = true
  try {
    oldExists = DOpus.fsUtil().exists(oldPath)
  } catch (e) {
    // 无法检查时直接尝试重命名
  }

  if (!oldExists) {
    DOpus.output('  ✗ 未找到解压出的根文件夹: ' + oldPath, true)
    return false
  }

  // 用 Command.files 指定待重命名文件夹，避免 FROM 路径被当作通配符。
  cmd.clearFiles()
  cmd.clearFailed()
  if (cmd.addFile(oldPath) < 1) {
    DOpus.output('  ✗ 无法添加待重命名文件夹', true)
    return false
  }

  // 防止压缩包名中的 %VAR% 在 TO 参数里被展开
  try {
    cmd.setModifier('noexpandenv')
  } catch (e) {
    // 旧版本不支持该修饰符时忽略
  }

  var renameCmd = 'RENAME PATTERN="*" TO="' + escapeRenamePattern(strategy.newName) + '" TYPE=dirs WHENEXISTS=ask NOFILEINFO'
  DOpus.output('  执行重命名...')

  var renameResult = cmd.runCommand(renameCmd)
  if (!renameResult) {
    DOpus.output('  ✗ 重命名失败', true)
    return false
  }

  // RunCommand 返回值只表示命令执行过，必须再检查文件系统结果。
  var targetPath = joinPath(parentPath, strategy.newName)
  var renamed = false
  try {
    var fsUtil = DOpus.fsUtil()
    renamed = fsUtil.exists(targetPath) && !fsUtil.exists(oldPath)
  } catch (e) {
    // 无法检查时以命令返回值和失败标记作为兜底
    renamed = true
  }

  if (commandFileFailed(cmd) || !renamed) {
    DOpus.output('  ✗ 重命名失败', true)
    return false
  }

  DOpus.output('  ✓ 重命名成功')
  return true
}
