import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'

const script = readFileSync(new URL('../script/FFMpegInvoke.js', import.meta.url), 'utf8')

function createContext() {
  const context = {}
  vm.createContext(context)
  vm.runInContext(script.replace(/^\uFEFF/, ''), context)
  return context
}

function baseOptions(overrides = {}) {
  return {
    mode: 0,
    codec: 'libx264',
    preset: 'medium',
    crf: 23,
    abr: '2400k',
    audioBitrate: '128k',
    inputPath: 'C:\\in.mkv',
    outputPath: 'C:\\out.mp4',
    subtitlePath: '',
    overwrite: false,
    ...overrides
  }
}

test('libx265 CRF uses x265-params and -crf', () => {
  const context = createContext()
  const command = context.buildFfmpegCommand(baseOptions({ codec: 'libx265' }))
  assert.match(command, /-c:v libx265/)
  assert.match(command, /-x265-params "/)
  assert.match(command, /-crf 23/)
  assert.doesNotMatch(command, /-x264opts/)
  assert.doesNotMatch(command, /x264opts/)
})

test('libx265 ABR uses -b:v instead of bitrate inside x264 options', () => {
  const context = createContext()
  const command = context.buildFfmpegCommand(baseOptions({
    mode: 1,
    codec: 'libx265',
    abr: '2400k'
  }))
  assert.match(command, /-b:v 2400k/)
  assert.doesNotMatch(command, /bitrate=/)
  assert.match(command, /-x265-params "/)
})

test('libx264 CRF uses x264-params and -crf', () => {
  const context = createContext()
  const command = context.buildFfmpegCommand(baseOptions())
  assert.match(command, /-c:v libx264/)
  assert.match(command, /-x264-params "/)
  assert.match(command, /-crf 23/)
  assert.doesNotMatch(command, /-x265-params/)
})

test('overwrite flag switches between -y and -n', () => {
  const context = createContext()
  assert.match(context.buildFfmpegCommand(baseOptions({ overwrite: true })), / -y "C:\\out\.mp4"$/)
  assert.match(context.buildFfmpegCommand(baseOptions({ overwrite: false })), / -n "C:\\out\.mp4"$/)
})

test('normalizers validate CRF, ABR and audio bitrate', () => {
  const context = createContext()
  assert.equal(context.normalizeCrf('23'), 23)
  assert.equal(context.normalizeCrf('52'), null)
  assert.equal(context.normalizeCrf('abc'), null)
  assert.equal(context.normalizeAbr('2400'), '2400k')
  assert.equal(context.normalizeAbr('2400k'), '2400k')
  assert.equal(context.normalizeAbr('2.4M'), '2400k')
  assert.equal(context.normalizeAbr('fast'), null)
  assert.equal(context.normalizeAbr('0'), null)
  assert.equal(context.normalizeAudioBitrate('128K'), '128k')
  assert.equal(context.normalizeAudioBitrate('128'), '128k')
  assert.equal(context.normalizeAudioBitrate('128kbps'), null)
})

test('resolveOutputPath: default, relative and extension normalization', () => {
  const context = createContext()
  const def = context.resolveOutputPath('C:\\videos', 'clip', '', '_20260101_120000')
  assert.equal(def.path, 'C:\\videos/clip_20260101_120000.mp4')
  assert.equal(def.invalid, false)

  const noExt = context.resolveOutputPath('C:\\videos', 'clip', 'out', '_20260101_120000')
  assert.equal(noExt.path, 'C:\\videos/out.mp4')
  assert.equal(noExt.extensionChanged, false)

  const relative = context.resolveOutputPath('C:\\videos', 'clip', 'out.mkv', '_20260101_120000')
  assert.equal(relative.path, 'C:\\videos/out.mp4')
  assert.equal(relative.extensionChanged, true)

  const absolute = context.resolveOutputPath('C:\\videos', 'clip', 'D:\\out.MP4', '_20260101_120000')
  assert.equal(absolute.path, 'D:\\out.MP4')
  assert.equal(absolute.extensionChanged, false)
})

test('resolveOutputPath: trailing separator is invalid', () => {
  const context = createContext()
  assert.equal(context.resolveOutputPath('C:\\videos', 'clip', 'C:\\videos\\', '_x').invalid, true)
})

test('isSamePath ignores case and separator differences', () => {
  const context = createContext()
  assert.equal(context.isSamePath('C:\\A\\out.mp4', 'c:/a/OUT.MP4'), true)
  assert.equal(context.isSamePath('C:\\A\\out.mp4', 'C:\\A\\other.mp4'), false)
})

test('escapeFilterPath normalizes separators and quotes apostrophes', () => {
  const context = createContext()
  assert.equal(context.escapeFilterPath("C:\\a'b\\sub.ass"), "C:/a\\'b/sub.ass")
})
