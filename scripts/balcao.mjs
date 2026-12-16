#!/usr/bin/env node
// Sobe e derruba uma cópia do Balcão (API, worker, front e Postgres próprio).
// Uso: node scripts/balcao.mjs up | down | status
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const LOCAL = path.join(ROOT, '.local')
const INSTANCE_FILE = path.join(LOCAL, 'instance.json')
const PIDS_FILE = path.join(LOCAL, 'pids.json')
const LOGS = path.join(LOCAL, 'logs')
const DB_USER = 'balcao'
const DB_NAME = 'balcao'

function log(msg) {
  console.log(`[balcao] ${msg}`)
}

function fail(msg) {
  console.error(`[balcao] ERRO: ${msg}`)
  process.exit(1)
}

function run(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, { cwd: ROOT, stdio: 'inherit', ...opts })
  if (res.error) fail(`${cmd} não executou: ${res.error.message}`)
  if (res.status !== 0) fail(`${cmd} ${args.join(' ')} saiu com código ${res.status}`)
  return res
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return fallback
  }
}

function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n')
}

// Nome do projeto docker e identificador da cópia: pasta + hash do caminho absoluto.
function slug() {
  const base = path.basename(ROOT).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'copia'
  const hash = createHash('sha1').update(ROOT).digest('hex').slice(0, 6)
  return `balcao-${base}-${hash}`
}

function canConnect(host, port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port })
    const done = (ok) => {
      socket.destroy()
      resolve(ok)
    }
    socket.setTimeout(300, () => done(false))
    socket.once('connect', () => done(true))
    socket.once('error', () => done(false))
  })
}

function canListen(port) {
  return new Promise((resolve) => {
    const server = net.createServer()
    server.once('error', () => resolve(false))
    server.listen(port, () => server.close(() => resolve(true)))
  })
}

async function isFree(port) {
  if ((await canConnect('127.0.0.1', port)) || (await canConnect('::1', port))) return false
  return canListen(port)
}

// Portas reservadas por outras worktrees do mesmo repositório (mesmo derrubadas).
function portsOfOtherCopies() {
  const res = spawnSync('git', ['worktree', 'list', '--porcelain'], { cwd: ROOT, encoding: 'utf8' })
  const used = new Set()
  for (const line of (res.stdout || '').split('\n')) {
    if (!line.startsWith('worktree ')) continue
    const dir = line.slice('worktree '.length).trim()
    if (path.resolve(dir) === ROOT) continue
    const other = readJson(path.join(dir, '.local', 'instance.json'), null)
    if (other) for (const p of Object.values(other.ports)) used.add(p)
  }
  return used
}

async function pickPort(base, taken) {
  for (let port = base; port < base + 200; port++) {
    if (taken.has(port)) continue
    if (await isFree(port)) {
      taken.add(port)
      return port
    }
  }
  fail(`nenhuma porta livre a partir de ${base}`)
}

function dbContainerRunning(project) {
  const res = spawnSync('docker', ['compose', '-p', project, 'ps', '--status', 'running', '-q', 'db'], {
    cwd: ROOT,
    encoding: 'utf8',
  })
  return res.status === 0 && res.stdout.trim() !== ''
}

async function resolveInstance() {
  const project = slug()
  const saved = readJson(INSTANCE_FILE, null)
  const taken = portsOfOtherCopies()
  const defaults = { api: 4000, web: 5173, db: 5432 }
  const ports = {}
  for (const key of ['db', 'api', 'web']) {
    const keep = saved?.ports?.[key]
    const ownDb = key === 'db' && keep && dbContainerRunning(project)
    if (keep && !taken.has(keep) && (ownDb || (await isFree(keep)))) {
      ports[key] = keep
      taken.add(keep)
    } else {
      ports[key] = await pickPort(defaults[key], taken)
    }
  }
  const instance = {
    project,
    ports,
    uploadDir: path.join(LOCAL, 'uploads'),
    databaseUrl: `postgresql://${DB_USER}:${DB_USER}@localhost:${ports.db}/${DB_NAME}`,
  }
  writeJson(INSTANCE_FILE, instance)
  return instance
}

// Instala dependências só quando o lockfile mudou; npm ci respeita o lockfile como está.
function install(dir) {
  const lock = path.join(dir, 'package-lock.json')
  const stamp = path.join(LOCAL, 'installed', `${path.relative(ROOT, dir) || 'root'}.sha1`)
  const hash = createHash('sha1').update(fs.readFileSync(lock)).digest('hex')
  const current = fs.existsSync(stamp) ? fs.readFileSync(stamp, 'utf8') : ''
  if (current === hash && fs.existsSync(path.join(dir, 'node_modules'))) return
  log(`instalando dependências em ${path.relative(ROOT, dir) || '.'} (npm ci)`)
  run('npm', ['ci', '--no-audit', '--no-fund'], { cwd: dir })
  fs.mkdirSync(path.dirname(stamp), { recursive: true })
  fs.writeFileSync(stamp, hash)
}

function parseEnv(text) {
  const out = []
  for (const line of text.split('\n')) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/)
    if (m) out.push([m[1], m[2]])
  }
  return out
}

// api/.env: mantém o que já existe (AI_MODE, chaves) e sobrescreve só o que é da cópia.
function writeApiEnv(instance) {
  const file = path.join(ROOT, 'api', '.env')
  const base = fs.existsSync(file) ? file : path.join(ROOT, 'api', '.env.example')
  const entries = new Map(fs.existsSync(base) ? parseEnv(fs.readFileSync(base, 'utf8')) : [])
  const own = {
    DATABASE_URL: instance.databaseUrl,
    PORT: String(instance.ports.api),
    UPLOAD_DIR: instance.uploadDir,
    CORS_ORIGIN: `http://localhost:${instance.ports.web}`,
  }
  for (const [k, v] of Object.entries(own)) entries.set(k, v)
  if (!entries.has('AI_MODE')) entries.set('AI_MODE', 'fake')
  fs.writeFileSync(file, [...entries].map(([k, v]) => `${k}=${v}`).join('\n') + '\n')
  fs.writeFileSync(
    path.join(ROOT, 'web', '.env.local'),
    `VITE_API_URL=http://localhost:${instance.ports.api}\nBALCAO_WEB_PORT=${instance.ports.web}\n`,
  )
}

function alive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

async function stopProcesses() {
  const pids = readJson(PIDS_FILE, {})
  for (const [name, pid] of Object.entries(pids)) {
    if (!alive(pid)) continue
    log(`parando ${name} (pid ${pid})`)
    try {
      process.kill(-pid, 'SIGTERM')
    } catch {
      continue
    }
    for (let i = 0; i < 50 && alive(pid); i++) await sleep(100)
    if (alive(pid)) {
      try {
        process.kill(-pid, 'SIGKILL')
      } catch {
        // já saiu
      }
    }
  }
  fs.rmSync(PIDS_FILE, { force: true })
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms))
}

function start(name, cwd, args, env) {
  fs.mkdirSync(LOGS, { recursive: true })
  const out = fs.openSync(path.join(LOGS, `${name}.log`), 'w')
  const child = spawn('npm', args, {
    cwd,
    env: { ...process.env, ...env },
    detached: true, // grupo de processos próprio: o down mata a árvore inteira
    stdio: ['ignore', out, out],
  })
  child.unref()
  return child.pid
}

async function waitHttp(url, name, timeoutMs = 90000) {
  const startAt = Date.now()
  while (Date.now() - startAt < timeoutMs) {
    try {
      const res = await fetch(url)
      if (res.ok) return
    } catch {
      // ainda subindo
    }
    await sleep(500)
  }
  fail(`${name} não respondeu em ${url}; veja .local/logs/${name}.log`)
}

function compose(instance, args) {
  run('docker', ['compose', '-p', instance.project, '-f', path.join(ROOT, 'docker-compose.yml'), ...args], {
    env: { ...process.env, BALCAO_DB_PORT: String(instance.ports.db) },
  })
}

async function up() {
  if (spawnSync('docker', ['info'], { stdio: 'ignore' }).status !== 0) fail('o Docker não está rodando')
  await stopProcesses()
  const instance = await resolveInstance()
  fs.mkdirSync(instance.uploadDir, { recursive: true })

  run('git', ['config', 'core.hooksPath', '.githooks'])
  install(ROOT)
  install(path.join(ROOT, 'api'))
  install(path.join(ROOT, 'web'))

  log(`subindo o Postgres da cópia (${instance.project}, porta ${instance.ports.db})`)
  compose(instance, ['up', '-d', '--wait'])

  writeApiEnv(instance)
  const api = path.join(ROOT, 'api')
  run('npx', ['prisma', 'generate'], { cwd: api })
  run('npx', ['prisma', 'migrate', 'deploy'], { cwd: api })
  run('npm', ['run', 'seed'], { cwd: api })

  const pids = {}
  pids.api = start('api', api, ['run', 'dev'], {})
  writeJson(PIDS_FILE, pids)
  await waitHttp(`http://localhost:${instance.ports.api}/api/health`, 'api')
  pids.worker = start('worker', api, ['run', 'worker'], {})
  pids.web = start('web', path.join(ROOT, 'web'), ['run', 'dev'], {})
  writeJson(PIDS_FILE, pids)
  await waitHttp(`http://localhost:${instance.ports.web}/`, 'web')
  await sleep(1000)
  if (!alive(pids.worker)) fail('o worker caiu; veja .local/logs/worker.log')

  printInfo(instance)
}

function printInfo(instance) {
  console.log(`
Balcão no ar (cópia ${instance.project})
  API:     http://localhost:${instance.ports.api}
  Front:   http://localhost:${instance.ports.web}
  Banco:   ${DB_NAME} em localhost:${instance.ports.db} (${instance.databaseUrl})
  Anexos:  ${instance.uploadDir}
  Logs:    ${LOGS}
  Derrubar: npm run down`)
}

async function down() {
  await stopProcesses()
  const instance = readJson(INSTANCE_FILE, null)
  if (instance && spawnSync('docker', ['info'], { stdio: 'ignore' }).status === 0) {
    compose(instance, ['down'])
  }
  log('cópia derrubada')
}

function status() {
  const instance = readJson(INSTANCE_FILE, null)
  if (!instance) return log('esta cópia ainda não subiu')
  const pids = readJson(PIDS_FILE, {})
  printInfo(instance)
  for (const name of ['api', 'worker', 'web']) {
    console.log(`  ${name}: ${pids[name] && alive(pids[name]) ? `rodando (pid ${pids[name]})` : 'parado'}`)
  }
}

const cmd = process.argv[2]
if (cmd === 'up') await up()
else if (cmd === 'down') await down()
else if (cmd === 'status') status()
else fail('uso: node scripts/balcao.mjs up | down | status')
