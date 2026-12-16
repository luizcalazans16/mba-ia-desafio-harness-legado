// Regras de código que nenhuma ferramenta pronta cobre, verificadas na AST do TypeScript:
// G5  variáveis de ambiente só em config/ (process.env na api, import.meta.env no front)
// G11 nenhum endereço fixo (localhost, 127.0.0.1, /tmp) fora de config/
// G12 PrismaClient só é usado em api/src/repositories/prisma.ts
import { createRequire } from 'node:module'

const ts = createRequire(import.meta.url)('typescript')

const CONFIG_DIRS = ['api/src/config/', 'web/src/config/']
const PRISMA_HOME = 'api/src/repositories/prisma.ts'
const PROCESS_MODULES = new Set(['process', 'node:process'])
const FIXED_ADDRESS = /\blocalhost\b|\b127\.0\.0\.1\b|\b0\.0\.0\.0\b|\[::1\]|(^|[\s'"`(])\/tmp\//

function nameOf(node) {
  if (!node) return undefined
  if (ts.isIdentifier(node) || ts.isPrivateIdentifier(node)) return node.text
  if (ts.isStringLiteralLike(node)) return node.text
  return undefined
}

function isImportMeta(node) {
  return ts.isMetaProperty(node) && node.keywordToken === ts.SyntaxKind.ImportKeyword && node.name.text === 'meta'
}

export function checkSource(file, text) {
  const inConfig = CONFIG_DIRS.some((dir) => file.startsWith(dir))
  const kind = file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind)
  const found = []
  const add = (id, detail) => found.push([id, detail])

  // nomes locais que apontam para o objeto process (import, require ou atribuição)
  const processNames = new Set(['process'])
  const prismaNames = new Set()

  const isProcess = (node) => {
    if (ts.isIdentifier(node)) return processNames.has(node.text)
    // globalThis.process / global.process
    if (ts.isPropertyAccessExpression(node)) return node.name.text === 'process' && ['globalThis', 'global'].includes(nameOf(node.expression))
    return false
  }
  const isEnvSource = (node) => isProcess(node) || isImportMeta(node)
  const isRequireOf = (node, mods) =>
    ts.isCallExpression(node) && nameOf(node.expression) === 'require' && mods.has(nameOf(node.arguments[0]))

  function collect(node) {
    if (ts.isImportDeclaration(node)) {
      const mod = nameOf(node.moduleSpecifier)
      const clause = node.importClause
      if (clause && PROCESS_MODULES.has(mod)) {
        if (clause.name) processNames.add(clause.name.text)
        const nb = clause.namedBindings
        if (nb && ts.isNamespaceImport(nb)) processNames.add(nb.name.text)
        if (nb && ts.isNamedImports(nb)) {
          for (const el of nb.elements) if ((el.propertyName ?? el.name).text === 'env') add('G5', `importa env de ${mod}`)
        }
      }
      if (clause && !clause.isTypeOnly && mod?.startsWith('@prisma/client')) {
        const nb = clause.namedBindings
        if (nb && ts.isNamespaceImport(nb)) prismaNames.add(`${nb.name.text}.PrismaClient`)
        if (nb && ts.isNamedImports(nb)) {
          for (const el of nb.elements) {
            if (!el.isTypeOnly && (el.propertyName ?? el.name).text === 'PrismaClient') prismaNames.add(el.name.text)
          }
        }
      }
    }
    if (ts.isVariableDeclaration(node) && node.initializer) {
      const init = node.initializer
      if (ts.isIdentifier(node.name) && (isProcess(init) || isRequireOf(init, PROCESS_MODULES))) processNames.add(node.name.text)
      if (ts.isObjectBindingPattern(node.name)) {
        const fromProcessModule = isRequireOf(init, PROCESS_MODULES)
        const fromPrisma = ts.isCallExpression(init) && nameOf(init.expression) === 'require' && nameOf(init.arguments[0])?.startsWith('@prisma/client')
        for (const el of node.name.elements) {
          const key = nameOf(el.propertyName ?? el.name)
          if (key === 'env' && (isEnvSource(init) || fromProcessModule)) add('G5', 'desestrutura env')
          if (key === 'PrismaClient' && fromPrisma && ts.isIdentifier(el.name)) prismaNames.add(el.name.text)
        }
      }
    }
    ts.forEachChild(node, collect)
  }
  collect(source)

  function visit(node) {
    // G5: process.env, process['env'], import.meta.env, import.meta['env']
    if (ts.isPropertyAccessExpression(node) && node.name.text === 'env' && isEnvSource(node.expression)) {
      add('G5', `${node.expression.getText(source)}.env`)
    }
    if (ts.isElementAccessExpression(node) && nameOf(node.argumentExpression) === 'env' && isEnvSource(node.expression)) {
      add('G5', `${node.expression.getText(source)}[env]`)
    }
    // G11: endereço fixo em string ou template
    if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
      if (FIXED_ADDRESS.test(node.text)) add('G11', `endereço fixo "${node.text.slice(0, 40)}"`)
    }
    // G12: new PrismaClient(...) / referência ao construtor
    if (ts.isNewExpression(node)) {
      const callee = node.expression.getText(source)
      if (prismaNames.has(callee) || callee === 'PrismaClient') add('G12', `new ${callee}`)
    }
    ts.forEachChild(node, visit)
  }
  visit(source)

  return found.filter(([id]) => {
    if (id === 'G5' || id === 'G11') return !inConfig
    if (id === 'G12') return file.startsWith('api/src/') && file !== PRISMA_HOME
    return true
  })
}
