# Balcão

Central de chamados. Clientes abrem chamados, uma IA faz a triagem (categoria e prioridade) em
segundo plano, atendentes assumem, respondem e resolvem, e o admin acompanha as estatísticas.

- `api/`: API em Express + Prisma e o worker de triagem.
- `web/`: front em React + Vite.
- `blackbox/`: testes caixa-preta da API.
- `kit-gates/`: kit que planta violações e confere se os gates as barram.

Agentes de código: comecem pelo [AGENTS.md](AGENTS.md).

## Como rodar

**Pré-requisitos:** Linux ou macOS (no Windows, WSL), Docker rodando, Git e Node.js LTS (22+).
Nada mais: o resto é instalado pelo comando de subida.

**Subir**, a partir da raiz de um clone (ou de uma worktree):

```bash
npm run up
```

Ele instala as dependências com `npm ci` (só quando o lockfile mudou), ativa o hook do Git,
sobe um Postgres só desta cópia, aplica as migrations, roda a seed, sobe a API, o worker de
triagem e o front, espera cada um responder e termina informando:

```
Balcão no ar (cópia balcao-<pasta>-<hash>)
  API:     http://localhost:4000
  Front:   http://localhost:5173
  Banco:   balcao em localhost:5433 (postgresql://balcao:balcao@localhost:5433/balcao)
  Anexos:  /caminho/da/copia/.local/uploads
  Logs:    /caminho/da/copia/.local/logs
```

As portas são as primeiras livres a partir de 4000 (API), 5173 (front) e 5432 (banco) e ficam
guardadas para a cópia. Rodar `npm run up` de novo, sem derrubar, reinicia os processos da
cópia sem duplicar a seed.

**Derrubar** tudo que a subida desta cópia iniciou (os dados do banco ficam no volume):

```bash
npm run down
```

**Ver** endereços e processos da cópia: `npm run status`.

**Gates** (tipos, lint, testes, camadas, código sem uso e as regras próprias):

```bash
npm run gates
```

**Caixa-preta**, com a cópia no ar, trocando `<API>` pela linha "API:" da subida:

```bash
cd blackbox && npm ci && API_URL=<API> npm test
```

**Duas cópias ao mesmo tempo:** `git worktree add ../copia-b`, `cd ../copia-b` e `npm run up`.
Cada uma tem portas, banco, anexos e worker próprios.

A IA roda em modo fake por padrão (classifica por palavras-chave, sem chave). Para usar a OpenAI,
ponha `AI_MODE=openai` e `OPENAI_API_KEY` em `api/.env`; a subida preserva esses valores.

## Contas da seed

| Papel | E-mail | Senha |
|---|---|---|
| admin | `admin@balcao.dev` | `Admin@123` |
| atendente | `agente@balcao.dev` | `Agente@123` |
| cliente | `cliente@balcao.dev` | `Cliente@123` |

## Gates

`npm run gates` roda tudo, mesmo quando algo falha, e termina com uma linha por violação
(`G4 api/src/http/routes/stats.ts`; para dependência sem uso, `G10 api/package.json left-pad`).
O hook `.githooks/pre-commit` roda os mesmos gates (inclusive tipo e lint) antes de cada commit.

| ID | Regra | Ferramenta |
|---|---|---|
| G1 | Zero erro de tipo em `api/` e `web/` | `tsc --noEmit` |
| G2 | Lint sem erro e sem warning (sem uso, `any` explícito) | ESLint + typescript-eslint |
| G3 | Testes unitários da API passam | Vitest |
| G4 | `api/src/http/` não importa `@prisma/client` nem `repositories/` | dependency-cruiser |
| G5 | `process.env` só em `api/src/config/`; `import.meta.env` só em `web/src/config/` | AST do TypeScript (`scripts/gates-ast.mjs`) |
| G6 | `services/` não importa `express`, `multer` nem `http/`, nem por tipo | dependency-cruiser |
| G7 | `openai` só em `api/src/integrations/` | dependency-cruiser |
| G8 | `web/` não importa nada de `api/`, nem por tipo | dependency-cruiser |
| G9 | Nenhum import circular | dependency-cruiser |
| G10 | Nenhum arquivo, export ou dependência sem uso | knip |
| G11 | (própria) Nenhum endereço fixo (`localhost`, `127.0.0.1`, `/tmp/`) fora de `config/` | AST do TypeScript |
| G12 | (própria) `PrismaClient` só em `api/src/repositories/prisma.ts` | AST do TypeScript |

Motivação das regras próprias, como os imports só de tipo são pegos e as configurações:
[docs/gates.md](docs/gates.md).

**Exemplos de violação das regras próprias.** Estão no formato do kit, em
`kit-gates/violacoes/G11-endereco-fixo/` e `kit-gates/violacoes/G12-prisma-fora-do-lugar/`.
Com o `git status` limpo, rode:

```bash
bash kit-gates/verificar.sh . "npm run gates" G11
bash kit-gates/verificar.sh . "npm run gates" G12
```

O kit copia o arquivo da violação para `web/src/` (G11) ou `api/src/jobs/` (G12), roda os gates,
confere a linha com o ID e desfaz. `bash kit-gates/verificar.sh . "npm run gates"` roda as
violações de G1 a G12.

## Decisões

**Isolamento das cópias.** O `npm run up` (`scripts/balcao.mjs`) identifica a cópia pelo caminho
absoluto e guarda em `.local/instance.json` (ignorado pelo Git) as portas escolhidas: as
primeiras livres, pulando as já reservadas por outras worktrees do mesmo repositório. Cada cópia
tem o seu próprio Postgres (um projeto `docker compose -p <cópia>`, com volume próprio e porta
em `BALCAO_DB_PORT`), a sua pasta de anexos (`.local/uploads`) e os seus processos de API,
worker e front, lançados em grupos de processo próprios cujos PIDs ficam em `.local/pids.json`.
O `npm run down` mata só esses grupos e derruba só aquele projeto compose. A subida escreve o
`api/.env` (banco, porta, CORS e anexos da cópia, preservando o resto) e o `web/.env.local`
(endereço da API e porta do front), então cada front conversa com a API da sua cópia. A seed
passou a fazer `upsert` das contas e só cria os chamados de exemplo na primeira vez.

**Como as violações que existiam foram corrigidas.** Os gates foram escritos antes e a
correção foi guiada pela saída deles (68 violações no começo):

- Toda leitura de ambiente foi para `api/src/config/env.ts` (porta, JWT, modo da IA, anexos,
  CORS, intervalo do worker) e `web/src/config/env.ts` (URL da API).
- O `HttpError` que os serviços importavam de `http/` virou `AppError` em `domain/errors.ts`.
- `AttachmentService.upload` deixou de receber o `Request` do Express e recebe usuário e arquivo.
- As rotas viraram fábricas que recebem os serviços; `main.ts` monta repositórios e serviços.
  Health e estatísticas ganharam acesso via repositório (`pingDatabase`, `StatsRepository` e
  `StatsService`), e a sugestão de resposta foi para `TicketService`, usando `integrations/`.
- O worker usa `ticketRepository` em vez de um `PrismaClient` próprio.
- O ciclo `ticket-service` ↔ `notification-service` acabou com `formatTicketRef` indo para
  `notification-service`.
- O front define os próprios tipos em vez de importar de `api/src/domain`.
- Saíram `any`, código morto (`utils/legacy-sla.ts`, `calculateSlaDeadline`, `formatCurrency`)
  e dependências sem uso (`lodash` na API, `axios` no front).

A suíte caixa-preta passou com 51 de 51 testes antes e depois, nas duas cópias.

**Documentação para agentes.** O `CLAUDE.md` antigo mandava rodar comandos que não existem
(`npm run migrate`), citava pastas que não existem (`api/tests/`, `src/controllers/`) e regras
erradas (testes fora de `src/`, portas fixas, `any` para destravar, `kill -9`). Ele virou um
ponteiro para o `AGENTS.md`, um índice curto com comandos que funcionam e as regras de camada.
O detalhe foi para `docs/gates.md`, e os erros dos agentes para o registro de incidentes.

## Registro de incidentes

[docs/incidentes.md](docs/incidentes.md): erros reais dos agentes neste trabalho e a mudança no
harness que impede cada um de se repetir.

## Testes de integração

Usam um banco `balcao_test` criado à parte (`DATABASE_URL_TEST`) e rodam com
`npm run test:integration` dentro de `api/`. Nenhum gate depende deles.
