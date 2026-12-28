// Each game keeps its own lockfile, Vite version and working directory.
import { spawnSync, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const games = {
  claude: { title: 'Claude · Pumping Station', port: 5188 },
  codex: { title: 'Codex · Counterflow', port: 5189 },
}
const selected = process.argv.slice(2)
if (!selected.length || selected.some(name => !Object.hasOwn(games, name))) {
  console.error('Use npm run claude, npm run codex or npm run compare.')
  process.exit(1)
}

const root = name => fileURLToPath(new URL('./' + name + '/', import.meta.url))
for (const name of selected) {
  const cwd = root(name)
  if (!existsSync(cwd + 'node_modules')) {
    console.log('Installing dependencies for ' + games[name].title)
    const install = spawnSync(process.execPath, [process.env.npm_execpath, 'ci', '--no-audit', '--no-fund'], {
      cwd, stdio: 'inherit',
    })
    if (install.error) throw install.error
    if (install.status !== 0) process.exit(install.status ?? 1)
  }
  if (!existsSync(cwd + 'node_modules/vite/bin/vite.js')) {
    console.error('Missing Vite. Run npm ci --prefix ' + name + ' and try again.')
    process.exit(1)
  }
}

const children = new Set()
let stopping = false
function stop(code) {
  if (stopping) return
  stopping = true
  process.exitCode = code
  for (const child of children) child.kill('SIGTERM')
}
process.on('SIGINT', () => stop(0))
process.on('SIGTERM', () => stop(0))

for (const name of selected) {
  const { title, port } = games[name]
  console.log(title + '  →  http://127.0.0.1:' + port + '/')
  const child = spawn(process.execPath, [
    'node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort',
  ], { cwd: root(name), stdio: 'inherit' })
  children.add(child)
  child.on('error', error => {
    console.error(error.message)
    stop(1)
  })
  child.on('exit', code => {
    children.delete(child)
    stop(code ?? 1)
  })
}
