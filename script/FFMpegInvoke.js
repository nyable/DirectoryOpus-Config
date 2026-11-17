///<reference path="../types/_DOpusDefinitions.d.ts" />
//@ts-check
// (c) 2024 nyable

var FFMPEG_PATH = 'ffmpeg'
// control key
var INPUT = 'input'
var SUBTITLE = 'subtitle'

var MAIN = 'main'
var CRF_TAB_NAME = 'tab1'
var ABR_TAB_NAME = 'tab2'

// libx264 / libx265 的私有参数。两者并不通用，必须按编码器分别传递。
var X264_PARAMS = 'keyint=300:min-keyint=1:ref=4:bframes=3:me=umh:scenecut=60:qcomp=0.5:psy-rd=0.3,0:aq-mode=2:aq-strength=0.8:cabac=1:interlaced=0'
var X265_PARAMS = 'keyint=300:min-keyint=1:ref=4:bframes=3:scenecut=60:qcomp=0.5:psy-rd=0.3:aq-mode=2:aq-strength=0.8'

var CRF = {
  VCODEC: {
    name: 'CRF_VCODEC',
    type: 'select',
    value: 'libx264',
    options: ['libx264', 'libx265']
  },
  CRF: {
    name: 'CRF_CRF',
    type: 'text',
    value: '23',
    options: []
  },
  BPS: {
    name: 'CRF_BPS',
    type: 'text',
    value: '128k',
    options: []
  },
  PRESET: {
    name: 'CRF_PRESET',
    type: 'select',
    value: 'medium',
    options: ['ultrafast', 'superfast', 'veryfast', 'faster', 'fast', 'medium', 'slow', 'slower', 'veryslow']
  },
  OUTPUT: {
    name: 'CRF_OUTPUT',
    type: 'text',
    value: '',
    options: []
  },
}

var ABR = {
  VCODEC: {
    name: 'ABR_VCODEC',
    type: 'select',
    value: 'libx264',
    options: ['libx264', 'libx265']
  },
  ABR: {
    name: 'ABR_ABR',
    type: 'text',
    value: 2400,
    options: []
  },
  BPS: {
    name: 'ABR_BPS',
    type: 'text',
    value: '128k',
    options: []
  },
  PRESET: {
    name: 'ABR_PRESET',
    type: 'select',
    value: 'medium',
    options: ['ultrafast', 'superfast', 'veryfast', 'faster', 'fast', 'medium', 'slow', 'slower', 'veryslow']
  },
  OUTPUT: {
    name: 'ABR_OUTPUT',
    type: 'text',
    value: '',
    options: []
  },
}

/**
 * JScript 5.8 没有 String.prototype.trim，使用正则代替。
 * @param {*} value
 * @returns {string}
 */
function trimText(value) {
  return String(value === null || value === undefined ? '' : value).replace(/^\s+|\s+$/g, '')
}

/**
 * @param {string} value
 * @returns {boolean}
 */
function isAbsolutePath(value) {
  var path = String(value)
  return /^[A-Za-z]:[\\/]/.test(path) || /^\\\\/.test(path)
}

/**
 * Windows 路径比较忽略大小写和分隔符差异。
 * @param {string} a
 * @param {string} b
 * @returns {boolean}
 */
function isSamePath(a, b) {
  var left = String(a).replace(/\//g, '\\').replace(/\\+/g, '\\')
  var right = String(b).replace(/\//g, '\\').replace(/\\+/g, '\\')
  return left.toLowerCase() === right.toLowerCase()
}

/**
 * @param {*} value
 * @returns {number|null}
 */
function normalizeCrf(value) {
  var text = trimText(value)
  if (!/^\d+$/.test(text)) {
    return null
  }
  var crf = parseInt(text, 10)
  if (!isFinite(crf) || crf < 0 || crf > 51) {
    return null
  }
  return crf
}

/**
 * 将 2400、2400k、2.4M 统一成 ffmpeg 的 2400k 形式。
 * @param {*} value
 * @returns {string|null}
 */
function normalizeAbr(value) {
  var text = trimText(value).replace(/\s+/g, '')
  var kbps = 0
  if (/^\d+$/.test(text) || /^\d+[kK]$/.test(text)) {
    kbps = parseInt(text, 10)
  } else if (/^\d+(\.\d+)?[mM]$/.test(text)) {
    kbps = Math.round(parseFloat(text) * 1000)
  } else {
    return null
  }
  if (!isFinite(kbps) || kbps <= 0) {
    return null
  }
  return String(kbps) + 'k'
}

/**
 * @param {*} value
 * @returns {string|null}
 */
function normalizeAudioBitrate(value) {
  var text = trimText(value).replace(/\s+/g, '').toLowerCase()
  if (/^\d+$/.test(text)) {
    return parseInt(text, 10) > 0 ? text + 'k' : null
  }
  if (!/^\d+[km]$/.test(text)) {
    return null
  }
  return parseInt(text, 10) > 0 ? text : null
}

/**
 * 当前命令固定输出 MP4，扩展名必须同步，否则 -f mp4 会写出扩展名与实际格式不一致的文件。
 * @param {string} value
 * @returns {{path: string, changed: boolean, invalid: boolean}}
 */
function normalizeOutputExtension(value) {
  var path = trimText(value)
  if (!path || /[\\\/]$/.test(path)) {
    return { path: '', changed: false, invalid: true }
  }
  if (!/\.[^\\\/.]+$/.test(path)) {
    // 只是补全扩展名，不需要提示用户改格式。
    return { path: path + '.mp4', changed: false, invalid: false }
  }
  if (/\.mp4$/i.test(path)) {
    return { path: path, changed: false, invalid: false }
  }
  return { path: path.replace(/\.[^\\\/.]+$/, '.mp4'), changed: true, invalid: false }
}

/**
 * @param {string} inputDir
 * @param {string} inputStem
 * @param {*} rawOutput
 * @param {string} defaultTimestamp
 * @returns {{path: string, extensionChanged: boolean, invalid: boolean}}
 */
function resolveOutputPath(inputDir, inputStem, rawOutput, defaultTimestamp) {
  var raw = trimText(rawOutput)
  var output
  if (!raw) {
    output = String(inputDir).replace(/[\\\/]+$/, '') + '/' + String(inputStem) + defaultTimestamp + '.mp4'
  } else if (isAbsolutePath(raw)) {
    output = raw
  } else {
    output = String(inputDir).replace(/[\\\/]+$/, '') + '/' + raw
  }

  var normalized = normalizeOutputExtension(output)
  return {
    path: normalized.path,
    extensionChanged: normalized.changed,
    invalid: normalized.invalid
  }
}

/**
 * @param {string} value
 * @returns {string}
 */
function escapeFilterPath(value) {
  return String(value).replace(/\\/g, '/').replace(/'/g, "\\'")
}

/**
 * 构造 ffmpeg 命令。独立成纯函数，便于用 Node 做参数回归测试。
 * @param {{mode: number, codec: string, preset: string, crf: number, abr: string, audioBitrate: string, inputPath: string, outputPath: string, subtitlePath: string, overwrite: boolean}} options
 * @returns {string}
 */
function buildFfmpegCommand(options) {
  var codec = options.codec === 'libx265' ? 'libx265' : 'libx264'
  var command = FFMPEG_PATH + ' -i "' + options.inputPath + '" '

  command += ' -map_metadata -1 -pix_fmt yuv420p '
  command += ' -c:v ' + codec + ' '
  command += ' -preset ' + options.preset + ' '
  if (codec === 'libx265') {
    command += ' -x265-params "' + X265_PARAMS + '" '
  } else {
    command += ' -x264-params "' + X264_PARAMS + '" '
  }

  if (Number(options.mode) === 0) {
    command += ' -crf ' + options.crf + ' '
  } else {
    command += ' -b:v ' + options.abr + ' '
  }

  command += ' -c:a aac -b:a ' + options.audioBitrate + ' '
  command += ' -af aresample=async=1000 '
  command += ' -metadata comment="Transcoded by FFMpeg" '
  command += ' -f mp4 -movflags +faststart -max_muxing_queue_size 1024 '

  if (options.subtitlePath) {
    command += ' -filter_complex "subtitles=\'' + escapeFilterPath(options.subtitlePath) + '\'" '
  }

  command += (options.overwrite ? ' -y ' : ' -n ') + '"' + options.outputPath + '"'
  return command
}

/**
 * @param {DOpusClickData} clickData
 * @returns
 */
function OnClick(clickData) {

  var selected = clickData.func.sourceTab.selected
  var fileCount = selected.count
  if (fileCount > 1) {
    DOpus.dlg().request('只能选中一个文件', '确定')
    return
  }


  var dlg = DOpus.dlg()
  dlg.window = clickData.func.sourceTab.lister
  dlg.template = 'main'
  dlg.detach = true
  dlg.create()
  if (fileCount == 1) {
    var firstSel = selected[0]
    if (!firstSel.is_dir) {
      dlg.control(INPUT, MAIN).value = firstSel.realpath
    }
  }



  //初始化
  setupDefault(dlg, CRF, CRF_TAB_NAME)
  setupDefault(dlg, ABR, ABR_TAB_NAME)

  dlg.show()

  while (true) {

    var msg = dlg.getMsg()
    var event = msg.event
    var control = msg.control
    // DOpus.output("result=>" + msg.result + ' event=>' + event + ' control=>' + control)
    if (!msg.result) {
      break
    }

    if (event == 'click') {
      if (control == 'bt_confirm') {
        var mode = Number(dlg.control('tabs').value) === 0 ? 0 : 1
        var tabName = mode === 0 ? CRF_TAB_NAME : ABR_TAB_NAME
        var config = mode === 0 ? CRF : ABR

        var inputPath = trimText(dlg.control(INPUT, MAIN).value)
        if (!inputPath || !DOpus.fsUtil().exists(inputPath)) {
          DOpus.dlg().request('输入文件不存在，请确认', '确定')
          continue
        }

        var inputItem = DOpus.fsUtil().getItem(inputPath)
        if (!inputItem || inputItem.is_dir) {
          DOpus.dlg().request('请选择一个视频文件', '确定')
          continue
        }

        var rawOutput = dlg.control(config.OUTPUT.name, tabName).value
        var inputStem = inputItem.name_stem ? String(inputItem.name_stem) : 'output'
        var resolved = resolveOutputPath(
          String(inputItem.path),
          inputStem,
          rawOutput,
          DOpus.create().date().format('A#_yyyyMMdd_HHmmss')
        )
        if (resolved.invalid || !resolved.path) {
          DOpus.dlg().request('输出路径无效，请输入完整的文件路径', '确定')
          continue
        }

        var outputPath = resolved.path
        if (resolved.extensionChanged) {
          var changeExtension = DOpus.dlg().request('当前命令固定输出 MP4，是否改为：\n' + outputPath, '确定|取消', '确认')
          if (!changeExtension) {
            continue
          }
        }

        if (isSamePath(inputPath, outputPath)) {
          DOpus.dlg().request('输出文件不能与输入文件相同，请修改输出路径', '确定')
          continue
        }

        var overwrite = false
        if (DOpus.fsUtil().exists(outputPath)) {
          var outputItem = null
          try {
            outputItem = DOpus.fsUtil().getItem(outputPath)
          } catch (e) {
            outputItem = null
          }
          if (outputItem && outputItem.is_dir) {
            DOpus.dlg().request('输出路径指向一个文件夹，请指定文件名', '确定')
            continue
          }
          var overwriteChoice = DOpus.dlg().request('输出文件已存在，是否覆盖？\n' + outputPath, '覆盖|取消', '确认')
          if (!overwriteChoice) {
            continue
          }
          overwrite = true
        }

        var parentPath = ''
        try {
          parentPath = String(DOpus.fsUtil().newPath(outputPath).pathpart)
        } catch (e) {
          parentPath = ''
        }
        if (!parentPath || !DOpus.fsUtil().exists(parentPath)) {
          DOpus.dlg().request('输出目录不存在，请先创建目录', '确定')
          continue
        }
        if (String(DOpus.fsUtil().pathType(parentPath)).toLowerCase() !== 'filesys') {
          DOpus.dlg().request('输出目录不是本地文件系统路径，ffmpeg 无法写入', '确定')
          continue
        }

        var codec = String(dlg.control(config.VCODEC.name, tabName).label)
        var preset = String(dlg.control(config.PRESET.name, tabName).label)
        if (preset === '') {
          preset = 'medium'
        }

        var crf = normalizeCrf(dlg.control(CRF.CRF.name, CRF_TAB_NAME).value)
        var abr = normalizeAbr(dlg.control(ABR.ABR.name, ABR_TAB_NAME).value)
        var audioBitrate = normalizeAudioBitrate(dlg.control(config.BPS.name, tabName).value)

        if (mode === 0 && crf === null) {
          DOpus.dlg().request('CRF 必须是 0 到 51 之间的整数', '确定')
          continue
        }
        if (mode === 1 && !abr) {
          DOpus.dlg().request('ABR 必须是正整数，例如 2400 或 2400k', '确定')
          continue
        }
        if (!audioBitrate) {
          DOpus.dlg().request('音频比特率格式不正确，例如 128k', '确定')
          continue
        }

        var subtitleInput = trimText(dlg.control(SUBTITLE, MAIN).value)
        if (subtitleInput && subtitleInput.indexOf("'") >= 0) {
          DOpus.dlg().request('字幕路径包含单引号，ffmpeg 滤镜无法可靠转义，请先重命名字幕文件', '确定')
          continue
        }

        var command = buildFfmpegCommand({
          mode: mode,
          codec: codec,
          preset: preset,
          crf: crf === null ? 0 : crf,
          abr: abr === null ? '' : abr,
          audioBitrate: audioBitrate,
          inputPath: inputPath,
          outputPath: outputPath,
          subtitlePath: subtitleInput,
          overwrite: overwrite
        })

        DOpus.output("Run command:\n" + command)
        var cmd = clickData.func.command
        try {
          cmd.setModifier('noexpandenv')
        } catch (e) {
          // 旧版本不支持该修饰符时忽略
        }
        var result = cmd.runCommand(command)
        if (!result) {
          DOpus.dlg().request('ffmpeg 未能启动，请检查 FFMPEG_PATH 或输出路径', '确定')
          continue
        }

        dlg.endDlg()

      } else if (control == 'bt_close') {
        dlg.endDlg()
      }
    } else if (event == 'drop') {
      if (control == INPUT || control == SUBTITLE) {
        dlg.control(control, MAIN).value = msg.object[0].realpath
      }
    }
  }
  // dlg.control('vcodec', 'tab1').value = 'libx264'

}



/**
 * 装载默认值
 * @param {DOpusDialog} dlg 
 * @param {*} defaultObj 
 * @param {string} pName 
 */
function setupDefault(dlg, defaultObj, pName) {
  for (var key in defaultObj) {
    var op = defaultObj[key]
    var opName = op.name
    var type = op.type
    var control = dlg.control(opName, pName)
    if (type == 'text') {
      control.value = op.value
    } else if (type == 'select') {
      var subItems = op.options
      for (var i = 0; i < subItems.length; i++) {
        var subItem = subItems[i]
        control.addItem(subItem)
      }
      control.label = op.value
    }
  }
}
