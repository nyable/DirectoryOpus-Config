///<reference path="../types/_DOpusDefinitions.d.ts" />
//@ts-check
// YtDlpInvoke
// (c) 2024 nyable

var SCRIPT_NAME = 'YtDlpInvoke'
var SCRIPT_VERSION = '2.1'

var MODE_BEST = 'best'
var MODE_CUSTOM = 'custom'
var MODE_AUDIO = 'audio'

// 格式查询只需要读取文本输出，一分钟足够；避免网络异常时永久等待
var FORMAT_QUERY_TIMEOUT_MS = 60000
var FORMAT_QUERY_SOCKET_TIMEOUT = 15
var COOKIE_FILE_PATTERN = /_cookies\.txt$/i
var GENERIC_COOKIE_FILE = 'cookies.txt'

// 格式选择窗口：原生 ListView，使用真实列避免比例字体下空格对齐错位
var FORMAT_DIALOG_XML = [
  '<resources>',
  '  <resource name="ytdlpFormatDialog" type="dialog">',
  '    <dialog fontsize="9" height="420" lang="english" resize="yes" title="格式选择 (1/2)" width="680">',
  '      <control halign="left" height="22" name="formatInfo" resize="w" title="选择要下载的格式（可多选）" type="static" valign="top" width="664" x="8" y="8" />',
  '      <control checkboxes="auto" fullrow="yes" height="346" name="formatList" resize="wh" type="listview" viewmode="details" width="664" x="8" y="38">',
  '        <columns>',
  '          <item text="格式 ID" />',
  '          <item text="EXT" />',
  '          <item text="画质" />',
  '          <item text="详情" />',
  '        </columns>',
  '      </control>',
  '      <control default="yes" height="18" name="btnNext" resize="xy" title="下一步" type="button" width="80" x="506" y="394" />',
  '      <control height="18" name="btnCancel" resize="xy" title="取消" type="button" width="80" x="592" y="394" />',
  '    </dialog>',
  '  </resource>',
  '</resources>'
].join('')

/**
 * @typedef {Object} YtDlpOptions
 * @property {boolean} writeSubs
 * @property {boolean} writeAutoSubs
 * @property {boolean} writeThumbnail
 * @property {boolean} embedThumbnail
 * @property {boolean} embedMetadata
 * @property {boolean} createSubfolder
 * @property {string} mergeFormat
 * @property {string} audioFormat
 * @property {string} proxy
 */

/**
 * @typedef {Object} YtDlpRequest
 * @property {string} appPath
 * @property {string} outputDir
 * @property {string} url
 * @property {string} mode
 * @property {boolean} useCookie
 * @property {string|null} cookieFile
 * @property {string[]} selectedFormats
 * @property {YtDlpOptions} options
 */

/**
 * @typedef {Object} YtDlpFormat
 * @property {string} id
 * @property {string} ext
 * @property {string} quality
 * @property {string} details
 * @property {string} line
 */

/**
 * @typedef {Object} ProcessResult
 * @property {number} returncode
 * @property {string} stdout
 * @property {string} stderr
 * @property {boolean} timedOut
 * @property {string} error
 */

/**
 * @typedef {Object} MainDialogResult
 * @property {string} url
 * @property {string} mode
 * @property {boolean} useCookie
 */

/**
 * 初始化脚本
 * @param {DOpusScriptInitData} initData
 */
function OnInit(initData) {
  initData.name = SCRIPT_NAME
  initData.version = SCRIPT_VERSION
  initData.copyright = '(c) 2024 nyable'
  initData.url = 'https://github.com/nyable/DirectoryOpus-Config/blob/main/script/YtDlpInvoke.js'
  initData.desc = '调用 yt-dlp 下载视频，支持自定义格式和 Cookie'
  initData.default_enable = true
  initData.min_version = '13.0'

  var configDesc = DOpus.create().map()

  initData.config.A_YtDlpPath = 'yt-dlp'
  configDesc.set('A_YtDlpPath', 'yt-dlp 可执行文件路径 (如果已在 PATH 中可直接填 yt-dlp)')

  initData.config.C_ExtraCookieDir = '/mydocuments'
  configDesc.set('C_ExtraCookieDir', '额外的 Cookie 搜索目录 (默认为文档目录)')

  initData.config.C_AutoCookie = false
  configDesc.set('C_AutoCookie', '是否自动扫描并启用 Cookie (默认关闭；开启后自动扫描并优先勾选)')

  initData.config.D_WriteSubs = false
  configDesc.set('D_WriteSubs', '默认启用: 下载字幕 (--write-subs)')

  initData.config.D_WriteAutoSubs = false
  configDesc.set('D_WriteAutoSubs', '默认启用: 下载自动字幕 (--write-auto-subs)')

  initData.config.D_WriteThumbnail = false
  configDesc.set('D_WriteThumbnail', '默认启用: 下载缩略图/封面 (--write-thumbnail)')

  initData.config.D_EmbedThumbnail = false
  configDesc.set('D_EmbedThumbnail', '默认启用: 嵌入缩略图 (--embed-thumbnail)')

  initData.config.D_EmbedMetadata = false
  configDesc.set('D_EmbedMetadata', '默认启用: 嵌入元数据 (--embed-metadata)')

  initData.config.D_CreateSubfolder = false
  configDesc.set('D_CreateSubfolder', '将文件保存到以标题命名的子目录中')

  initData.config.D_MergeFormat = ''
  configDesc.set('D_MergeFormat', '视频合并格式 (例如 mp4, mkv)，留空则使用默认')

  initData.config.D_AudioFormat = ''
  configDesc.set('D_AudioFormat', '音频下载格式 (例如 mp3, m4a)，留空则使用默认格式')

  initData.config.N_Proxy = ''
  configDesc.set('N_Proxy', '网络代理 (例如 http://127.0.0.1:7890)，留空不使用')

  initData.config_desc = configDesc

  var cmd = initData.addCommand()
  cmd.name = 'YtDlpDownload'
  cmd.method = 'OnYtDlpDownload'
  cmd.desc = '下载视频 (yt-dlp)'
  cmd.label = 'YtDlpDownload'
  cmd.template = ''
}

/**
 * 命令入口
 * @param {DOpusScriptCommandData} cmdData
 */
function OnYtDlpDownload(cmdData) {
  try {
    var request = CreateRequest(cmdData)
    if (!request) {
      return
    }
    ExecuteRequest(cmdData, request)
  } catch (e) {
    ShowError(cmdData, 'yt-dlp 下载脚本执行失败', GetErrorMessage(e))
  }
}

/**
 * 收集配置、URL 和 Cookie 信息
 * @param {DOpusScriptCommandData} cmdData
 * @returns {YtDlpRequest|null}
 */
function CreateRequest(cmdData) {
  var appPath = NormalizeAppPath(Script.config.A_YtDlpPath)
  if (!appPath) {
    ShowError(cmdData, 'yt-dlp 路径未配置', '请先在脚本管理中设置 A_YtDlpPath。')
    return null
  }
  if (!IsAppPathValid(appPath)) {
    ShowError(cmdData, 'yt-dlp 路径无效', '请检查 A_YtDlpPath：' + appPath)
    return null
  }

  var outputDir = GetOutputDirectory(cmdData)
  if (!outputDir) {
    return null
  }

  var globalOptions = GetGlobalOptions()
  if (!IsValidProxy(globalOptions.proxy)) {
    ShowError(cmdData, '代理地址格式不正确', '请检查 N_Proxy：' + RedactCredentials(globalOptions.proxy))
    return null
  }
  if (!IsSafeFormatName(globalOptions.mergeFormat) || !IsSafeFormatName(globalOptions.audioFormat)) {
    ShowError(cmdData, '格式配置包含不支持的字符', 'D_MergeFormat 和 D_AudioFormat 只能包含字母、数字、点、下划线和连字符。')
    return null
  }

  var autoCookie = !!Script.config.C_AutoCookie
  var extraCookieDir = Trim(Script.config.C_ExtraCookieDir)
  /** @type {string[]} */
  var cookieFiles = []
  if (autoCookie) {
    cookieFiles = FindAllCookieFiles(outputDir, extraCookieDir)
  }

  var mainResult = ShowMainDialog(cmdData, autoCookie, cookieFiles.length)
  if (!mainResult) {
    return null
  }

  var url = NormalizeUrl(mainResult.url)
  if (!url) {
    ShowError(cmdData, '未输入视频 URL', '请输入以 http:// 或 https:// 开头的完整链接。')
    return null
  }
  if (!IsValidUrl(url)) {
    ShowError(cmdData, 'URL 格式不正确', '请输入以 http:// 或 https:// 开头的完整链接。')
    return null
  }

  /** @type {YtDlpRequest} */
  var request = {
    appPath: appPath,
    outputDir: outputDir,
    url: url,
    mode: mainResult.mode,
    useCookie: mainResult.useCookie,
    cookieFile: null,
    selectedFormats: [],
    options: globalOptions
  }

  DOpus.output(Repeat('=', 60))
  DOpus.output('URL: ' + RedactCredentials(url))
  if (globalOptions.proxy) {
    DOpus.output('✓ 使用代理: ' + RedactCredentials(globalOptions.proxy))
  }

  if (mainResult.useCookie) {
    if (!autoCookie) {
      cookieFiles = FindAllCookieFiles(outputDir, extraCookieDir)
    }

    var bestCookie = SelectBestCookie(url, cookieFiles)
    if (bestCookie) {
      request.cookieFile = bestCookie
      DOpus.output('✓ 使用 Cookie: ' + bestCookie)
    } else if (cookieFiles.length) {
      DOpus.output('⚠ 找到 Cookie 文件，但没有与当前域名匹配的文件', true)
    } else {
      DOpus.output('⚠ 已勾选使用 Cookie，但没有找到 Cookie 文件', true)
    }
  }

  return request
}

/**
 * 根据模式执行格式选择和下载
 * @param {DOpusScriptCommandData} cmdData
 * @param {YtDlpRequest} request
 */
function ExecuteRequest(cmdData, request) {
  if (request.mode === MODE_CUSTOM) {
    DOpus.output('模式: 自定义格式选择')

    var formats = GetFormatInfo(request)
    if (!formats) {
      ShowError(cmdData, '无法获取视频格式', '请检查 URL、网络、Cookie 或代理设置。详细错误见脚本日志。')
      return
    }

    var selected = ShowFormatDialog(cmdData, formats)
    if (!selected) {
      DOpus.output('用户取消格式选择')
      return
    }
    request.selectedFormats = selected

    var options = ShowDownloadOptions(cmdData, request.options)
    if (!options) {
      DOpus.output('用户取消下载选项配置')
      return
    }
    request.options = options
  } else if (request.mode === MODE_AUDIO) {
    if (request.options.audioFormat) {
      DOpus.output('模式: 仅音频下载（' + request.options.audioFormat + '）')
    } else {
      DOpus.output('模式: 仅音频下载（默认格式）')
    }
  } else {
    DOpus.output('模式: 直接下载（最佳质量）')
  }

  var args = BuildDownloadArgs(request)
  RunDownloadCommand(cmdData, request.appPath, args)
}

/**
 * 通过 Opus 命令对象启动下载
 * 下载可能是异步的，这里只负责确认命令已被接受
 * @param {DOpusScriptCommandData} cmdData
 * @param {string} appPath
 * @param {string[]} args
 * @returns {boolean}
 */
function RunDownloadCommand(cmdData, appPath, args) {
  var commandLine = BuildCommandLine(appPath, args)
  var displayCommand = BuildDisplayCommand(appPath, args)

  DOpus.output('')
  DOpus.output(Repeat('=', 20) + '开始下载' + Repeat('=', 20))
  DOpus.output('执行命令: ' + displayCommand)
  DOpus.output(Repeat('=', 60))

  var command = cmdData.func.command
  try {
    command.setModifier('noexpandenv')
  } catch (e) {
    // 旧版本不支持该修饰符时忽略，命令仍可正常执行
  }

  var launched = 0
  try {
    launched = command.runCommand(commandLine)
  } catch (e) {
    ShowError(cmdData, '启动 yt-dlp 失败', GetErrorMessage(e))
    return false
  }

  if (!launched) {
    ShowError(cmdData, 'yt-dlp 启动失败', '请检查 A_YtDlpPath 配置，以及 yt-dlp 是否可以在命令行中执行。')
    return false
  }

  DOpus.output('✓ 已启动 yt-dlp')
  return true
}

/**
 * 主对话框
 * @param {DOpusScriptCommandData} cmdData
 * @param {boolean} autoCookie
 * @param {number} cookieCount
 * @returns {MainDialogResult|null}
 */
function ShowMainDialog(cmdData, autoCookie, cookieCount) {
  var dlg = cmdData.func.dlg()
  dlg.message = '📥 yt-dlp 视频下载工具\n\n' +
    '请输入视频 URL\n\n' +
    '• 直接下载：自动选择最佳质量\n' +
    '• 自定义格式：手动选择视频/音频格式\n' +
    '• 仅音频：仅下载音频并转换格式'
  dlg.title = 'yt-dlp 视频下载'
  dlg.buttons = '直接下载|自定义格式|仅音频|取消'
  dlg.icon = 'info'
  dlg.max = 512

  var option = /** @type {any} */ (dlg.options)[0]
  if (autoCookie) {
    if (cookieCount > 0) {
      option.label = '使用 cookies（自动扫描：找到 ' + cookieCount + ' 个文件）'
      option.state = true
    } else {
      option.label = '使用 cookies（自动扫描：未找到文件）'
      option.state = false
    }
  } else {
    option.label = '使用 cookies（勾选后扫描目录）'
    option.state = false
  }

  var ret = dlg.show()
  if (!ret) {
    return null
  }

  var mode = ''
  if (ret === 1) {
    mode = MODE_BEST
  } else if (ret === 2) {
    mode = MODE_CUSTOM
  } else if (ret === 3) {
    mode = MODE_AUDIO
  } else {
    return null
  }

  return {
    url: dlg.input ? String(dlg.input) : '',
    mode: mode,
    useCookie: !!option.state
  }
}

/**
 * 将 ListView 当前勾选状态缓存到以格式 ID 为键的对象中
 * @param {any} list
 * @param {Object.<string, number>} checkedById
 */
function CacheCheckedFormats(list, checkedById) {
  var i
  for (i = 0; i < list.count; i++) {
    var item = /** @type {any} */ (list.getItemAt(i))
    if (!item || typeof item.name !== 'string') {
      continue
    }
    checkedById[item.name] = item.checked
  }
}

/**
 * 格式选择对话框
 * @param {DOpusScriptCommandData} cmdData
 * @param {YtDlpFormat[]} formats
 * @returns {string[]|null}
 */
function ShowFormatDialog(cmdData, formats) {
  while (true) {
    var dlg = cmdData.func.dlg()
    dlg.template = FORMAT_DIALOG_XML
    dlg.title = '格式选择 (1/2)'
    dlg.icon = 'info'
    dlg.want_close = true

    try {
      dlg.create()
    } catch (e) {
      ShowError(cmdData, '无法创建格式选择窗口', GetErrorMessage(e))
      return null
    }

    try {
      // 恢复上次调整过的窗口大小和位置
      dlg.loadPosition(SCRIPT_NAME)
    } catch (eLoad) {
      // 没有保存过位置时忽略
    }

    var info = dlg.control('formatInfo')
    if (info) {
      info.label = '📹 选择要下载的格式（可多选） · 共 ' + formats.length + ' 个可用格式'
    }

    var list = /** @type {any} */ (dlg.control('formatList'))
    if (!list) {
      ShowError(cmdData, '格式选择窗口初始化失败', '找不到格式列表控件。')
      return null
    }

    var i
    for (i = 0; i < formats.length; i++) {
      // ListView 的 AddItem 支持一次传入主列和所有子列
      list.addItem(DOpus.create().vector(
        formats[i].id,
        formats[i].ext,
        formats[i].quality,
        formats[i].details
      ))
    }

    var columns = /** @type {any} */ (list.columns)
    columns.getColumnAt(0).width = 92
    columns.getColumnAt(1).width = 56
    columns.getColumnAt(2).width = 145
    columns.getColumnAt(3).width = Math.max(300, list.cx - 92 - 56 - 145 - 24)
    columns.getColumnAt(3).resize = true

    // 关闭前读取并缓存勾选状态，避免关闭后 ListView 控件引用失效
    /** @type {Object.<string, number>} */
    var checkedById = {}
    var accepted = false

    dlg.show()
    while (true) {
      var msg = dlg.getMsg()
      if (!msg.result) {
        break
      }

      if (msg.event === 'checked' && msg.control === 'formatList') {
        // 自动模式下控件状态已更新；遍历读取可避免依赖事件索引
        CacheCheckedFormats(list, checkedById)
      } else if (msg.event === 'click' && msg.control === 'btnNext') {
        // 在关闭前读取，避免对话框关闭后 ListView 控件失效
        CacheCheckedFormats(list, checkedById)
        accepted = true
        dlg.endDlg(1)
        break
      } else if (msg.event === 'click' && msg.control === 'btnCancel') {
        dlg.endDlg(0)
        break
      } else if (msg.event === 'close') {
        dlg.endDlg(0)
        break
      }
    }

    try {
      dlg.savePosition(SCRIPT_NAME)
    } catch (eSave) {
      // 保存窗口位置失败不影响格式选择
    }

    if (!accepted) {
      return null
    }

    var selected = []
    for (i = 0; i < formats.length; i++) {
      if (checkedById[formats[i].id] === 1) {
        selected.push(formats[i].id)
        DOpus.output('选择格式: ' + formats[i].id + ' - ' + formats[i].line)
      }
    }

    if (selected.length > 0) {
      return selected
    }

    ShowError(cmdData, '未选择任何格式', '请至少选择一个格式后再继续。')
  }
}

/**
 * 下载选项对话框
 * @param {DOpusScriptCommandData} cmdData
 * @param {YtDlpOptions} defaults
 * @returns {YtDlpOptions|null}
 */
function ShowDownloadOptions(cmdData, defaults) {
  var dlg = cmdData.func.dlg()
  dlg.message = '⚙️ 下载选项配置\n\n请选择需要的额外选项：'
  dlg.title = '下载选项 (2/2)'
  dlg.buttons = '开始下载|取消'
  dlg.icon = 'info'
  dlg.choices = [
    '下载字幕 (--write-subs)',
    '下载自动字幕 (--write-auto-subs)',
    '下载缩略图/封面 (--write-thumbnail)',
    '嵌入缩略图到文件 (--embed-thumbnail)',
    '嵌入元数据 (--embed-metadata)'
  ]
  dlg.list = [
    !!defaults.writeSubs,
    !!defaults.writeAutoSubs,
    !!defaults.writeThumbnail,
    !!defaults.embedThumbnail,
    !!defaults.embedMetadata
  ]

  var ret = dlg.show()
  if (!ret) {
    return null
  }

  var checked = /** @type {any} */ (dlg.list)
  var result = CopyOptions(defaults)
  result.writeSubs = !!(checked && checked[0])
  result.writeAutoSubs = !!(checked && checked[1])
  result.writeThumbnail = !!(checked && checked[2])
  result.embedThumbnail = !!(checked && checked[3])
  result.embedMetadata = !!(checked && checked[4])

  if (result.writeSubs) DOpus.output('✓ 启用: 下载字幕')
  if (result.writeAutoSubs) DOpus.output('✓ 启用: 下载自动字幕')
  if (result.writeThumbnail) DOpus.output('✓ 启用: 下载缩略图/封面')
  if (result.embedThumbnail) DOpus.output('✓ 启用: 嵌入缩略图')
  if (result.embedMetadata) DOpus.output('✓ 启用: 嵌入元数据')

  return result
}

/**
 * 构建下载参数
 * @param {YtDlpRequest} request
 * @returns {string[]}
 */
function BuildDownloadArgs(request) {
  var args = []
  var options = request.options

  args.push(request.url)

  if (request.mode === MODE_AUDIO) {
    args.push('-f', 'bestaudio')
    args.push('-x')
    if (options.audioFormat) {
      args.push('--audio-format', options.audioFormat)
    }
  } else {
    if (request.mode === MODE_CUSTOM) {
      args.push('-f', request.selectedFormats.join('+'))
    } else {
      args.push('-f', 'bestvideo+bestaudio/best')
    }

    if (options.writeSubs) args.push('--write-subs')
    if (options.writeAutoSubs) args.push('--write-auto-subs')
    if (options.writeThumbnail) args.push('--write-thumbnail')
    if (options.embedThumbnail) args.push('--embed-thumbnail')
    if (options.embedMetadata) args.push('--embed-metadata')
    if (options.mergeFormat) args.push('--merge-output-format', options.mergeFormat)
  }

  if (request.cookieFile) {
    args.push('--cookies', request.cookieFile)
  }
  if (options.proxy) {
    args.push('--proxy', options.proxy)
  }
  if (options.createSubfolder) {
    args.push('-o', '%(title)s/%(title)s.%(ext)s')
  }
  args.push('-P', request.outputDir)

  return args
}

/**
 * 构建格式查询参数
 * @param {YtDlpRequest} request
 * @returns {string[]}
 */
function BuildFormatArgs(request) {
  var args = [
    request.url,
    '-F',
    '--no-warnings',
    '--socket-timeout',
    String(FORMAT_QUERY_SOCKET_TIMEOUT)
  ]

  if (request.cookieFile) {
    args.push('--cookies', request.cookieFile)
  }
  if (request.options.proxy) {
    args.push('--proxy', request.options.proxy)
  }

  return args
}

/**
 * 调用 yt-dlp -F 并解析格式列表
 * @param {YtDlpRequest} request
 * @returns {YtDlpFormat[]|null}
 */
function GetFormatInfo(request) {
  DOpus.output('')
  DOpus.output(Repeat('=', 15) + '获取格式信息' + Repeat('=', 15))

  var args = BuildFormatArgs(request)
  DOpus.output('执行命令: ' + BuildDisplayCommand(request.appPath, args))
  DOpus.output(Repeat('=', 60))

  var result = RunProcess(request.appPath, args, FORMAT_QUERY_TIMEOUT_MS)
  if (result.error) {
    DOpus.output('❌ 无法启动 yt-dlp: ' + result.error, true)
    return null
  }
  if (result.timedOut) {
    DOpus.output('❌ 获取格式信息超时（' + Math.round(FORMAT_QUERY_TIMEOUT_MS / 1000) + ' 秒）', true)
    return null
  }

  var formats = ParseFormatList(result.stdout)
  if (!formats.length) {
    formats = ParseFormatList(result.stderr)
  }

  if (!formats.length) {
    DOpus.output('❌ 未能解析格式列表，yt-dlp 返回代码: ' + result.returncode, true)
    var detail = result.stderr || result.stdout
    if (detail) {
      DOpus.output(TailText(detail, 2000), true)
    }
    return null
  }

  if (result.returncode !== 0) {
    DOpus.output('⚠ yt-dlp 返回代码: ' + result.returncode + '，但已解析到格式列表', true)
  }

  DOpus.output('✓ 可用格式: ' + formats.length + ' 个')
  return formats
}

/**
 * 解析 yt-dlp -F 输出中的格式表格
 * @param {string} output
 * @returns {YtDlpFormat[]}
 */
function ParseFormatList(output) {
  var text = String(output || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  var lines = text.split('\n')
  var formats = []
  var started = false
  var i

  for (i = 0; i < lines.length; i++) {
    var line = StripAnsi(lines[i]).replace(/^\s+|\s+$/g, '')
    if (!line) {
      continue
    }

    if (!started) {
      // 兼容带有前置警告/信息的输出；格式表头以 ID + EXT 开头
      if (/^ID\s+EXT\b/i.test(line)) {
        started = true
      }
      continue
    }

    // 表头后的分隔线，以及输出末尾的 [info] / [download] 等行
    if (/^\[/.test(line)) {
      break
    }
    if (/^[\s\u2500-\u257F-]+$/.test(line)) {
      continue
    }
    if (/^ID\s+EXT\b/i.test(line)) {
      continue
    }

    var parts = line.split(/\s+/)
    if (parts.length < 2 || !/^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(parts[0])) {
      continue
    }

    var resolution = parts[2] || ''
    var quality = ''
    var detailStart = 2

    if (resolution === 'audio' && parts[3] === 'only') {
      quality = '仅音频'
      detailStart = 4
    } else if (/^\d+x\d+$/i.test(resolution)) {
      quality = resolution.replace(/x/i, '×')
      detailStart = 3
      if (/^\d+(\.\d+)?$/.test(parts[detailStart] || '')) {
        if (parts[detailStart] !== '0') {
          quality += ' @' + parts[detailStart] + 'fps'
        }
        detailStart++
      }
    } else if (resolution === 'unknown') {
      quality = '未知'
      detailStart = 3
    } else {
      quality = resolution || '—'
    }

    var details = parts.slice(detailStart).join(' ')
    details = details.replace(/[\u2502|]/g, ' · ')
    details = details.replace(/\s+/g, ' ').replace(/^ · | · $/g, '')

    formats.push({
      id: parts[0],
      ext: parts[1],
      quality: quality,
      details: details,
      line: line
    })
  }

  return formats
}

/**
 * 创建 stdout/stderr 的临时文件路径
 * 优先使用 DOpus 的临时文件 API（12.24+），旧版本回退到 %TEMP%
 * @param {any} shell WScript.Shell
 * @returns {{outPath: string, errPath: string}}
 */
function CreateTempPaths(shell) {
  try {
    var fsUtil = DOpus.fsUtil()
    // GetTempDirPath 返回的目录由 Opus 在 lifetime 后自动回收。
    var tempDir = String(fsUtil.getTempDirPath(60))
    if (tempDir && tempDir !== 'undefined' && tempDir !== 'null') {
      tempDir = tempDir.replace(/[\\\/]+$/, '')
      return {
        outPath: tempDir + '\\out.txt',
        errPath: tempDir + '\\err.txt',
        fallback: false
      }
    }
  } catch (e) {
    // 回退到 %TEMP%
  }

  var fallbackDir = ''
  try {
    fallbackDir = String(shell.ExpandEnvironmentStrings('%TEMP%'))
  } catch (e) {
    fallbackDir = ''
  }
  if (!fallbackDir || fallbackDir === '%TEMP%') {
    fallbackDir = '.'
  }
  fallbackDir = fallbackDir.replace(/[\\\/]+$/, '')

  var stamp = new Date().getTime() + '_' + Math.floor(Math.random() * 1000000000)
  return {
    outPath: fallbackDir + '\\ytdlp_out_' + stamp + '.txt',
    errPath: fallbackDir + '\\ytdlp_err_' + stamp + '.txt',
    fallback: true
  }
}

/**
 * 旧版本回退到 %TEMP% 时没有自动回收，尽力删除临时文件。
 * @param {{outPath: string, errPath: string, fallback: boolean}} tempPaths
 */
function CleanupTempPaths(tempPaths) {
  if (!tempPaths || !tempPaths.fallback) {
    return
  }
  try {
    var fso = new ActiveXObject('Scripting.FileSystemObject')
    if (fso.FileExists(tempPaths.outPath)) {
      fso.DeleteFile(tempPaths.outPath, true)
    }
    if (fso.FileExists(tempPaths.errPath)) {
      fso.DeleteFile(tempPaths.errPath, true)
    }
  } catch (e) {
    // 清理失败不影响下载结果
  }
}

/**
 * 执行外部程序并收集输出。只用于短时间的格式查询。
 * @param {string} executable
 * @param {string[]} args
 * @param {number} timeoutMs
 * @returns {ProcessResult}
 */
function RunProcess(executable, args, timeoutMs) {
  /** @type {ProcessResult} */
  var result = {
    returncode: -1,
    stdout: '',
    stderr: '',
    timedOut: false,
    error: ''
  }

  var shell
  try {
    // @ts-ignore WScript 是 Windows Script Host 提供的宿主对象
    shell = new ActiveXObject('WScript.Shell')
  } catch (e) {
    result.error = GetErrorMessage(e)
    return result
  }

  var tempPaths = CreateTempPaths(shell)
  var outPath = tempPaths.outPath
  var errPath = tempPaths.errPath

  // 使用 cmd 把 stdout/stderr 重定向到临时文件，避免 WSH 管道缓冲区
  // 在 verbose 输出时被填满导致 ReadAll 永久阻塞。
  var comspec = ''
  try {
    comspec = String(shell.ExpandEnvironmentStrings('%ComSpec%'))
  } catch (e) {
    comspec = ''
  }
  if (!comspec || comspec === '%ComSpec%') {
    comspec = 'cmd.exe'
  }

  var innerCommand = BuildCommandLine(executable, args) +
    ' > ' + QuoteArg(outPath) +
    ' 2> ' + QuoteArg(errPath)
  var commandLine = QuoteExecutable(comspec) + ' /d /s /v:off /c "' + innerCommand + '"'

  var exec
  try {
    exec = shell.Exec(commandLine)
  } catch (e) {
    result.error = GetErrorMessage(e)
    CleanupTempPaths(tempPaths)
    return result
  }

  var deadline = new Date().getTime() + (timeoutMs || FORMAT_QUERY_TIMEOUT_MS)
  while (true) {
    var status = 1
    try {
      status = Number(exec.Status)
    } catch (e) {
      result.error = GetErrorMessage(e)
      try {
        exec.Terminate()
      } catch (ignored) {
        // 进程可能已经结束
      }
      break
    }

    if (status !== 0) {
      break
    }

    if (new Date().getTime() >= deadline) {
      result.timedOut = true
      try {
        exec.Terminate()
      } catch (ignored) {
        // 进程可能已经结束
      }
      break
    }

    DOpus.delay(50)
  }

  result.stdout = ReadTextFile(outPath)
  result.stderr = ReadTextFile(errPath)

  if (!result.timedOut && !result.error) {
    var code = -1
    try {
      code = Number(exec.ExitCode)
    } catch (e) {
      code = -1
    }
    result.returncode = isFinite(code) ? code : -1
  }

  CleanupTempPaths(tempPaths)
  return result
}

/**
 * 读取 UTF-8 文本文件；读取失败时返回空字符串
 * @param {string} path
 * @returns {string}
 */
function ReadTextFile(path) {
  var file
  try {
    file = DOpus.fsUtil().openFile(path, 'r')
  } catch (e) {
    return ''
  }
  if (!file || file.error) {
    if (file) {
      try {
        file.close()
      } catch (ignored) {
        // 文件可能没有成功打开
      }
    }
    return ''
  }

  var text = ''
  try {
    var blob = file.read()
    if (blob) {
      var decoded = DOpus.create().stringTools().decode(blob, 'utf-8')
      if (decoded != null) {
        text = String(decoded)
      }
    }
  } catch (e) {
    text = ''
  }

  try {
    file.close()
  } catch (e) {
    // 关闭失败不影响已读取的内容
  }

  return text
}

/**
 * 扫描当前目录和额外目录中的 Cookie 文件
 * @param {string} currentDir
 * @param {string} extraDir
 * @returns {string[]}
 */
function FindAllCookieFiles(currentDir, extraDir) {
  /** @type {string[]} */
  var files = []
  /** @type {Object.<string, boolean>} */
  var seen = {}
  var fsUtil = DOpus.fsUtil()

  DOpus.output('正在扫描 Cookie 文件...')
  ScanCookieDir(fsUtil, currentDir, '当前目录', files, seen)

  if (extraDir) {
    var resolved = ''
    try {
      resolved = String(fsUtil.resolve(extraDir))
    } catch (e) {
      DOpus.output('无法解析额外 Cookie 目录: ' + extraDir, true)
    }
    if (resolved) {
      ScanCookieDir(fsUtil, resolved, '额外目录', files, seen)
    }
  }

  DOpus.output('扫描完成，共找到 ' + files.length + ' 个 Cookie 文件')
  return files
}

/**
 * 扫描单个目录
 * @param {DOpusFSUtil} fsUtil
 * @param {string} dir
 * @param {string} label
 * @param {string[]} files
 * @param {Object<string, boolean>} seen
 */
function ScanCookieDir(fsUtil, dir, label, files, seen) {
  if (!dir) {
    return
  }

  DOpus.output('  ' + label + ': ' + dir)

  var folderEnum
  try {
    folderEnum = fsUtil.readDir(dir)
  } catch (e) {
    DOpus.output('  扫描失败: ' + GetErrorMessage(e), true)
    return
  }

  var guard = 0
  while (!folderEnum.complete && guard < 100000) {
    guard++
    var item
    try {
      item = folderEnum.next()
    } catch (e) {
      DOpus.output('  读取目录失败: ' + GetErrorMessage(e), true)
      break
    }
    if (!item || item.is_dir) {
      continue
    }

    var name = String(item.name || '')
    if (!IsCookieFileName(name)) {
      continue
    }

    var fullPath = ''
    try {
      fullPath = item.realpath ? String(item.realpath) : String(item)
    } catch (e) {
      fullPath = ''
    }
    if (!fullPath) {
      continue
    }

    var key = fullPath.toLowerCase()
    if (seen[key]) {
      continue
    }
    seen[key] = true

    files.push(fullPath)
    DOpus.output('    [' + label + '] 找到: ' + name)
  }

  try {
    folderEnum.close()
  } catch (e) {
    // 枚举结束后关闭失败不影响结果
  }
}

/**
 * @param {string} name
 * @returns {boolean}
 */
function IsCookieFileName(name) {
  var lower = name.toLowerCase()
  return lower === GENERIC_COOKIE_FILE || COOKIE_FILE_PATTERN.test(lower)
}

/**
 * 根据 URL 域名选择 Cookie 文件
 * 优先完整域名，其次父域名，最后通用 cookies.txt
 * @param {string} url
 * @param {string[]} files
 * @returns {string|null}
 */
function SelectBestCookie(url, files) {
  if (!files || files.length === 0) {
    return null
  }

  var host = ExtractHost(url)
  var best = null
  var bestScore = 0
  var i

  for (i = 0; i < files.length; i++) {
    var path = files[i]
    var name = GetFileName(path).toLowerCase()
    var score = 0

    if (name === GENERIC_COOKIE_FILE) {
      score = 1
    } else if (COOKIE_FILE_PATTERN.test(name)) {
      var cookieDomain = name.replace(COOKIE_FILE_PATTERN, '').replace(/^\./, '')
      if (host && cookieDomain === host) {
        score = 1000
      } else if (host && cookieDomain && host.length > cookieDomain.length &&
        host.slice(host.length - cookieDomain.length - 1) === '.' + cookieDomain) {
        score = 500 + cookieDomain.length
      }
    }

    if (score > bestScore) {
      bestScore = score
      best = path
    }
  }

  return best
}

/**
 * @param {string} url
 * @returns {string}
 */
function ExtractHost(url) {
  var match = /^https?:\/\/([^\/?#]+)/i.exec(url)
  if (!match) {
    return ''
  }

  var authority = match[1]
  var at = authority.lastIndexOf('@')
  if (at >= 0) {
    authority = authority.slice(at + 1)
  }
  if (authority.charAt(0) === '[') {
    return authority.toLowerCase()
  }

  var colon = authority.indexOf(':')
  if (colon >= 0) {
    authority = authority.slice(0, colon)
  }
  return authority.toLowerCase().replace(/\.$/, '')
}

/**
 * @param {string} path
 * @returns {string}
 */
function GetFileName(path) {
  try {
    return String(DOpus.fsUtil().newPath(path).filepart)
  } catch (e) {
    var parts = String(path).split(/[\\\/]/)
    return parts[parts.length - 1]
  }
}

/**
 * 读取脚本配置中的下载默认值
 * @returns {YtDlpOptions}
 */
function GetGlobalOptions() {
  return {
    writeSubs: !!Script.config.D_WriteSubs,
    writeAutoSubs: !!Script.config.D_WriteAutoSubs,
    writeThumbnail: !!Script.config.D_WriteThumbnail,
    embedThumbnail: !!Script.config.D_EmbedThumbnail,
    embedMetadata: !!Script.config.D_EmbedMetadata,
    createSubfolder: !!Script.config.D_CreateSubfolder,
    mergeFormat: Trim(Script.config.D_MergeFormat),
    audioFormat: Trim(Script.config.D_AudioFormat),
    proxy: Trim(Script.config.N_Proxy)
  }
}

/**
 * @param {YtDlpOptions} options
 * @returns {YtDlpOptions}
 */
function CopyOptions(options) {
  return {
    writeSubs: !!options.writeSubs,
    writeAutoSubs: !!options.writeAutoSubs,
    writeThumbnail: !!options.writeThumbnail,
    embedThumbnail: !!options.embedThumbnail,
    embedMetadata: !!options.embedMetadata,
    createSubfolder: !!options.createSubfolder,
    mergeFormat: options.mergeFormat,
    audioFormat: options.audioFormat,
    proxy: options.proxy
  }
}

/**
 * 获取当前标签页对应的输出目录
 * @param {DOpusScriptCommandData} cmdData
 * @returns {string|null}
 */
function GetOutputDirectory(cmdData) {
  var outputDir = ''
  try {
    outputDir = cmdData.func.sourceTab ? String(cmdData.func.sourceTab.path) : ''
  } catch (e) {
    outputDir = ''
  }

  if (!outputDir) {
    ShowError(cmdData, '无法获取当前目录', '请在普通文件系统标签页中运行 YtDlpDownload。')
    return null
  }

  var exists = false
  try {
    exists = DOpus.fsUtil().exists(outputDir)
  } catch (e) {
    exists = false
  }
  if (!exists) {
    ShowError(cmdData, '当前目录不可用', '请在本地文件系统标签页中运行 YtDlpDownload：' + outputDir)
    return null
  }

  var pathType = ''
  try {
    pathType = String(DOpus.fsUtil().pathType(outputDir)).toLowerCase()
  } catch (e) {
    pathType = ''
  }
  if (pathType !== 'filesys') {
    ShowError(cmdData, '当前目录不是本地文件系统', 'yt-dlp 只能写入本地目录，请在普通文件系统标签页中运行：' + outputDir)
    return null
  }

  return outputDir
}

/**
 * @param {string} value
 * @returns {boolean}
 */
function IsAppPathValid(value) {
  var appPath = String(value || '')
  if (!appPath || /[\r\n"]/.test(appPath)) {
    return false
  }
  if (!/[\\\/]/.test(appPath)) {
    // 允许 PATH 中的裸命令名，例如 yt-dlp
    return true
  }
  try {
    return DOpus.fsUtil().exists(appPath)
  } catch (e) {
    return false
  }
}

/**
 * 去掉用户可能手动添加的首尾引号
 * @param {any} value
 * @returns {string}
 */
function NormalizeAppPath(value) {
  var result = Trim(value)
  if (result.length >= 2 && result.charAt(0) === '"' && result.charAt(result.length - 1) === '"') {
    result = result.slice(1, result.length - 1)
  }
  return Trim(result)
}

/**
 * @param {string} value
 * @returns {string}
 */
function NormalizeUrl(value) {
  return Trim(value)
}

/**
 * @param {string} value
 * @returns {boolean}
 */
function IsValidUrl(value) {
  return /^https?:\/\/[^\s\/?#"<>]+(?:[\/?#][^\s"<>]*)?$/i.test(value)
}

/**
 * @param {string} value
 * @returns {boolean}
 */
function IsValidProxy(value) {
  if (!value) {
    return true
  }
  return /^(https?|socks4|socks4a|socks5|socks5h):\/\/[^\s"<>]+$/i.test(value)
}

/**
 * @param {string} value
 * @returns {boolean}
 */
function IsSafeFormatName(value) {
  return !value || /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value)
}

/**
 * 构建一条可执行的 Windows 命令行
 * @param {string} executable
 * @param {string[]} args
 * @returns {string}
 */
function BuildCommandLine(executable, args) {
  var parts = [QuoteExecutable(executable)]
  var i
  for (i = 0; i < args.length; i++) {
    parts.push(QuoteArg(args[i]))
  }
  return parts.join(' ')
}

/**
 * 构建用于日志的命令行（隐藏代理凭据）
 * @param {string} executable
 * @param {string[]} args
 * @returns {string}
 */
function BuildDisplayCommand(executable, args) {
  var parts = [QuoteExecutable(executable)]
  var i
  for (i = 0; i < args.length; i++) {
    parts.push(QuoteArg(RedactCredentials(args[i])))
  }
  return parts.join(' ')
}

/**
 * 可执行文件路径必要时加引号；裸命令名保持原样以便 PATH 查找
 * @param {string} value
 * @returns {string}
 */
function QuoteExecutable(value) {
  var text = String(value == null ? '' : value)
  if (/[\\\/]/.test(text) || /[\s"&|<>^()%]/.test(text)) {
    return QuoteArg(text)
  }
  return text
}

/**
 * Windows 命令行参数引用规则
 * @param {any} value
 * @returns {string}
 */
function QuoteArg(value) {
  var text = String(value == null ? '' : value)
  var result = '"'
  var backslashes = 0
  var i

  for (i = 0; i < text.length; i++) {
    var ch = text.charAt(i)
    if (ch === '\\') {
      backslashes++
      continue
    }
    if (ch === '"') {
      result += Repeat('\\', backslashes * 2 + 1) + '"'
      backslashes = 0
      continue
    }
    result += Repeat('\\', backslashes) + ch
    backslashes = 0
  }

  result += Repeat('\\', backslashes * 2) + '"'
  return result
}

/**
 * @param {string} value
 * @returns {string}
 */
function RedactCredentials(value) {
  return String(value == null ? '' : value).replace(
    /^([a-z][a-z0-9+.-]*:\/\/)([^\/@]+@)/i,
    '$1***@'
  )
}

/**
 * @param {DOpusScriptCommandData} cmdData
 * @param {string} message
 * @param {string} [detail]
 */
function ShowError(cmdData, message, detail) {
  var logMessage = '❌ ' + message
  if (detail) {
    logMessage += ': ' + TailText(detail, 2000)
  }
  DOpus.output(logMessage, true)

  if (!cmdData || !cmdData.func) {
    return
  }

  var text = message
  if (detail) {
    text += '\n\n' + TailText(detail, 1200)
  }
  try {
    cmdData.func.dlg().request(text, '确定', 'yt-dlp')
  } catch (e) {
    // 无界面环境下仅保留日志
  }
}

/**
 * @param {any} value
 * @param {number} maxLength
 * @returns {string}
 */
function TailText(value, maxLength) {
  var text = String(value == null ? '' : value)
  if (text.length <= maxLength) {
    return text
  }
  return '...' + text.slice(text.length - maxLength)
}

/**
 * @param {any} value
 * @returns {string}
 */
function GetErrorMessage(value) {
  if (value && value.message) {
    return String(value.message)
  }
  return String(value == null ? '' : value)
}

/**
 * @param {any} value
 * @returns {string}
 */
function Trim(value) {
  return String(value == null ? '' : value).replace(/^\s+|\s+$/g, '')
}

/**
 * @param {string} text
 * @param {number} count
 * @returns {string}
 */
function Repeat(text, count) {
  var result = ''
  var i
  for (i = 0; i < count; i++) {
    result += text
  }
  return result
}

/**
 * 去掉 ANSI 颜色控制字符
 * @param {string} value
 * @returns {string}
 */
function StripAnsi(value) {
  return String(value == null ? '' : value).replace(/\x1b\[[0-9;]*[A-Za-z]/g, '')
}
