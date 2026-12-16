#!/usr/bin/env node
// Gates do Balcão. Roda todas as verificações (sem parar na primeira falha) e termina
// com uma linha por violação: "<ID> <arquivo> [detalhe]". Sai com 1 se houver violação.
// Uso: node scripts/gates.mjs [--only G1,G2,...]
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkSource } from './gates-ast.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const BIN = path.join(ROOT, 'node_modules', '.bin')
const rel = (p) => path.relative(ROOT, path.resolve(ROOT, p)).split(path.sep).join('/')

const onlyArg = process.argv.find((a) => a.startsWith('--only'))
const only = onlyArg ? (onlyArg.split('=')[1] ?? process.argv[process.argv.indexOf(onlyArg) + 1]).split(',') : null
const wants = (...ids) => !only || ids.some((id) => only.includes(id))

function exec(cmd, args, cwd = ROOT) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd, env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' } })
    let out = ''
    child.stdout.on('data', (d) => (out += d))
    child.stderr.on('data', (d) => (out += d))
    child.on('error', (err) => resolve({ code: -1, out: String(err) }))
    child.on('close', (code) => resolve({ code, out }))
  })
}

// Cada verificação devolve { log, violations: [[id, arquivo, detalhe?]] }.
// Se a ferramenta quebrar sem apontar arquivo, a violação aponta para o pacote inteiro.
async function typecheck(pkg) {
  const r = await exec(path.join(BIN, 'tsc'), ['--noEmit', '--pretty', 'false', '-p', `${pkg}/tsconfig.json`])
  const violations = []
  for (const line of r.out.split('\n')) {
    const m = line.match(/^(.+?)\(\d+,\d+\): error TS\d+/)
    if (m) violations.push(['G1', rel(m[1])])
  }
  if (r.code !== 0 && violations.length === 0) violations.push(['G1', pkg, 'tsc falhou'])
  return { log: r.out, violations }
}

async function lint() {
  const out = path.join(os.tmpdir(), `balcao-eslint-${process.pid}.json`)
  const targets = ['api/src', 'api/test', 'api/prisma', 'web/src']
  const r = await exec(path.join(BIN, 'eslint'), [...targets, '--max-warnings', '0', '-f', 'json', '-o', out])
  const violations = []
  let log = r.out
  try {
    for (const file of JSON.parse(fs.readFileSync(out, 'utf8'))) {
      for (const msg of file.messages) {
        violations.push(['G2', rel(file.filePath), msg.ruleId || 'erro de parse'])
        log += `${rel(file.filePath)}:${msg.line}:${msg.column} ${msg.ruleId || ''} ${msg.message}\n`
      }
    }
  } catch {
    // sem relatório: o eslint quebrou
  }
  fs.rmSync(out, { force: true })
  if (r.code !== 0 && violations.length === 0) violations.push(['G2', 'eslint', 'eslint falhou'])
  return { log, violations }
}

async function unitTests() {
  const out = path.join(os.tmpdir(), `balcao-vitest-${process.pid}.json`)
  const r = await exec(path.join(ROOT, 'api', 'node_modules', '.bin', 'vitest'), ['run', '--reporter=json', `--outputFile=${out}`], path.join(ROOT, 'api'))
  const violations = []
  try {
    const report = JSON.parse(fs.readFileSync(out, 'utf8'))
    for (const file of report.testResults) {
      if (file.status !== 'passed') violations.push(['G3', rel(file.name), 'teste falhando'])
    }
  } catch {
    // sem relatório
  }
  fs.rmSync(out, { force: true })
  if (r.code !== 0 && violations.length === 0) violations.push(['G3', 'api', 'vitest falhou'])
  return { log: r.out, violations }
}

async function dependencies(dir) {
  const r = await exec(path.join(BIN, 'depcruise'), [dir, '--config', '.dependency-cruiser.cjs', '--output-type', 'json'])
  const violations = []
  let log = ''
  try {
    const report = JSON.parse(r.out.slice(r.out.indexOf('{')))
    for (const v of report.summary.violations) {
      violations.push([v.rule.name, rel(v.from), `importa ${rel(v.to)}`])
      log += `${v.rule.name} ${rel(v.from)} -> ${v.cycle ? v.cycle.map((c) => rel(c.name ?? c)).join(' -> ') : rel(v.to)}\n`
    }
  } catch {
    log = r.out
    violations.push(['G4', dir, 'dependency-cruiser falhou'])
  }
  return { log, violations }
}

async function unused() {
  const r = await exec(path.join(BIN, 'knip'), ['-W', 'api', '-W', 'web', '--reporter', 'json', '--no-progress'])
  const violations = []
  try {
    const report = JSON.parse(r.out.slice(r.out.indexOf('{')))
    for (const issue of report.issues) {
      for (const kind of Object.keys(issue)) {
        if (!Array.isArray(issue[kind])) continue
        for (const item of issue[kind]) {
          const detail = kind === 'files' ? 'arquivo sem uso' : `${kind} sem uso: ${item.name}`
          // dependência: a linha leva o package.json e o nome da dependência
          const name = ['dependencies', 'devDependencies', 'optionalPeerDependencies', 'unlisted', 'binaries'].includes(kind)
            ? `${item.name} (${kind})`
            : detail
          violations.push(['G10', rel(issue.file), name])
        }
      }
    }
  } catch {
    violations.push(['G10', 'knip', 'knip falhou'])
  }
  return { log: r.out.slice(0, 4000), violations }
}

function walk(dir) {
  const files = []
  if (!fs.existsSync(dir)) return files
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules') files.push(...walk(full))
    } else if (/\.(m|c)?[jt]sx?$/.test(entry.name)) {
      files.push(full)
    }
  }
  return files
}

async function sourceRules() {
  const violations = []
  for (const file of [...walk(path.join(ROOT, 'api/src')), ...walk(path.join(ROOT, 'web/src'))]) {
    for (const [id, detail] of checkSource(rel(file), fs.readFileSync(file, 'utf8'))) violations.push([id, rel(file), detail])
  }
  return { log: '', violations }
}

const checks = []
if (wants('G1')) checks.push(['G1 tipos (api)', typecheck('api')], ['G1 tipos (web)', typecheck('web')])
if (wants('G2')) checks.push(['G2 lint', lint()])
if (wants('G4', 'G6', 'G7', 'G8', 'G9')) checks.push(['G4/G6/G7/G9 imports (api)', dependencies('api/src')], ['G8/G9 imports (web)', dependencies('web/src')])
if (wants('G10')) checks.push(['G10 código e dependências sem uso', unused()])
if (wants('G5', 'G11', 'G12')) checks.push(['G5/G11/G12 regras de código', sourceRules()])
// Os testes rodam sozinhos, depois dos outros: disputando CPU, o vitest às vezes sai com erro
// ao encerrar o worker mesmo com todos os testes passando.
if (wants('G3')) checks.push(['G3 testes unitários', unitTests])

const all = []
for (const [name, check] of checks) {
  const { log, violations } = await (typeof check === 'function' ? check() : check)
  const own = only ? violations.filter(([id]) => only.includes(id)) : violations
  console.log(`\n=== ${name}: ${own.length === 0 ? 'ok' : `${own.length} violação(ões)`}`)
  if (own.length > 0 && log.trim()) console.log(log.trim())
  all.push(...own)
}

const lines = [...new Set(all.map((v) => v.filter(Boolean).join(' ')))].sort((a, b) =>
  a.localeCompare(b, 'en', { numeric: true }),
)
console.log('\n=== Resultado dos gates')
if (lines.length === 0) {
  console.log('Todos os gates passaram.')
  process.exit(0)
}
for (const line of lines) console.log(line)
console.log(`\n${lines.length} violação(ões). Gates falharam.`)
process.exit(1)
