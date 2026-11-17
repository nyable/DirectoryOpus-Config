import { execFileSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const python = process.env.PYTHON || 'python3'

function run(command, args) {
  process.stdout.write(`\n$ ${command} ${args.join(' ')}\n`)
  execFileSync(command, args, { cwd: root, stdio: 'inherit' })
}

run('node', ['--test', 'tests/'])

for (const directory of ['script', 'rename']) {
  for (const name of readdirSync(join(root, directory))) {
    if (name.endsWith('.js')) {
      run('node', ['--check', join(directory, name)])
    }
  }
}

run(python, ['-m', 'py_compile', 'tools/dopus_docs_scraper/scrape.py', 'tools/sync_ffmpeg_dcf.py'])
run(python, ['tools/sync_ffmpeg_dcf.py', '--check'])
run(python, ['tools/dopus_docs_scraper/scrape.py', '--validate-tracked'])
run(python, ['-m', 'unittest', 'discover', '-s', 'tools/dopus_docs_scraper/tests', '-v'])
