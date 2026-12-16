# Gates

`npm run gates` roda todas as verificações, sem parar na primeira falha, e termina com uma
linha por violação no formato `<ID> <arquivo> [detalhe]`. Sai com 1 se qualquer regra falhar.
`npm run gates -- --only G1,G2` roda só as regras pedidas.

O orquestrador é `scripts/gates.mjs`; as regras de AST ficam em `scripts/gates-ast.mjs`.

| ID | Regra | Ferramenta | Configuração |
|---|---|---|---|
| G1 | Zero erro de tipo em `api/` e `web/` | `tsc --noEmit` | `api/tsconfig.json`, `web/tsconfig.json` |
| G2 | Lint sem erro nem warning (variável/import sem uso, `any` explícito) | ESLint + typescript-eslint, `--max-warnings 0` | `eslint.config.mjs` |
| G3 | Testes unitários da API (`api/src/**/*.test.ts`) passam | Vitest (reporter JSON) | `api/vitest.config.mts` |
| G4 | `api/src/http/` não importa `@prisma/client` nem `api/src/repositories/` | dependency-cruiser | `.dependency-cruiser.cjs` |
| G5 | `process.env` só em `api/src/config/`; `import.meta.env` só em `web/src/config/` | AST do TypeScript | `scripts/gates-ast.mjs` |
| G6 | `api/src/services/` não importa `express`, `multer` nem `api/src/http/`, nem por tipo | dependency-cruiser | `.dependency-cruiser.cjs` |
| G7 | `openai` só é importado em `api/src/integrations/` | dependency-cruiser | `.dependency-cruiser.cjs` |
| G8 | `web/` não importa nada de `api/`, nem por tipo | dependency-cruiser | `.dependency-cruiser.cjs` |
| G9 | Nenhum import circular em `api/src/` e `web/src/` | dependency-cruiser (`circular`) | `.dependency-cruiser.cjs` |
| G10 | Nenhum arquivo, export (inclusive de tipo) ou dependência sem uso em `api/` e `web/` | knip | `knip.json` |
| G11 | Nenhum endereço fixo (`localhost`, `127.0.0.1`, `0.0.0.0`, `[::1]`, `/tmp/`) em string fora de `*/src/config/` | AST do TypeScript | `scripts/gates-ast.mjs` |
| G12 | `PrismaClient` só é instanciado em `api/src/repositories/prisma.ts` | AST do TypeScript | `scripts/gates-ast.mjs` |

## Como os imports só de tipo entram na conta (G6, G8)

O dependency-cruiser roda com `tsPreCompilationDeps: true`: ele lê o fonte TypeScript antes
da compilação, então `import type`, `import { type X }`, `export type ... from`,
`typeof import('...')`, `import x = require()`, `require()`, `import()` dinâmico e
`/// <reference types>` contam como dependência. Os imports de pacote são resolvidos até
`node_modules` (`express`, `@types/express`, `@types/express-serve-static-core`, `multer`).

Cuidado: `options.exclude` com `node_modules` faz o dependency-cruiser descartar as arestas
para pacotes, e G6/G7 param de acusar `express` e `openai` sem nenhum aviso (ver incidente 1).

## Nada escondido

- `eslint.config.mjs` usa `noInlineConfig: true`: `eslint-disable` não tem efeito.
- Nenhum arquivo de `api/src/` ou `web/src/` fica fora das verificações. As únicas exceções
  são as que definem a regra: `*/src/config/` em G5 e G11, `repositories/prisma.ts` em G12.

## Regras próprias

**G11, endereço fixo.** O Balcão achava que era a única cópia no mundo: CORS preso em
`http://localhost:5173`, front apontando para `http://localhost:4000` em três lugares e anexos
em `/tmp/balcao/uploads`. Com duas worktrees, a segunda cópia falava com a API da primeira e
as duas gravavam anexos na mesma pasta. Endereço é configuração: só pode morar em `config/`,
que o `npm run up` alimenta por cópia.

**G12, um só PrismaClient.** O worker de triagem criava o próprio `PrismaClient` lendo
`process.env.DATABASE_URL` direto, por fora de `api/src/config/` e de `repositories/`. É assim
que um processo acaba falando com o banco de outra cópia. Todo acesso ao banco passa por
`api/src/repositories/prisma.ts`.

### Exemplos de violação

Ficam no formato do kit, em `kit-gates/violacoes/G11-endereco-fixo/` e
`kit-gates/violacoes/G12-prisma-fora-do-lugar/`. Para aplicar e conferir que os gates falham
(o kit planta o arquivo, roda os gates e desfaz):

```bash
bash kit-gates/verificar.sh . "npm run gates" G11
bash kit-gates/verificar.sh . "npm run gates" G12
```

Para aplicar à mão, copie o arquivo `.modelo` tirando a extensão (por exemplo,
`kit-gates/violacoes/G11-endereco-fixo/arquivos/web/src/link-suporte.ts.modelo` para
`web/src/link-suporte.ts`), rode `npm run gates` e apague o arquivo.

## Ao mexer na configuração de uma ferramenta

Uma opção errada desliga uma regra sem aviso e os gates continuam passando. Depois de mudar
qualquer arquivo de configuração acima, rode o kit inteiro:

```bash
bash kit-gates/verificar.sh . "npm run gates"
```
