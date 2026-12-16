# AGENTS.md

Balcão: central de chamados. `api/` (Express + Prisma + Postgres) com o worker de triagem,
`web/` (React + Vite), `blackbox/` (suíte caixa-preta da API). Responda em português.

## Ambiente (cada cópia/worktree é isolada)

- `npm run up`: instala o que mudou, sobe o Postgres da cópia, migra, roda a seed
  (idempotente), sobe API, worker e front e imprime API, front, banco e pasta de anexos.
  Pode rodar de novo sem derrubar. Precisa só de Docker, Git e Node.
- `npm run down`: derruba só o que a subida desta cópia iniciou.
- `npm run status`: endereços e processos desta cópia.
- Logs em `.local/logs/`; portas e banco da cópia em `.local/instance.json`.
- `api/.env` e `web/.env.local` são gerados pelo `npm run up`. Não use portas fixas.

## Gates (obrigatório antes de dizer que terminou)

- `npm run gates`: G1 a G12; a última parte da saída lista `<ID> <arquivo>`.
- O hook `.githooks/pre-commit` roda os gates em todo commit (ativado pelo `npm run up`).
- Corrija a violação; nunca suprima (`eslint-disable`, `@ts-ignore` etc. não valem) nem
  tire arquivo da verificação.
- Mexeu em `eslint.config.mjs`, `.dependency-cruiser.cjs`, `knip.json` ou `scripts/gates*.mjs`?
  Rode `bash kit-gates/verificar.sh . "npm run gates"`. Detalhes: `docs/gates.md`.
- Caixa-preta (o contrato da API), com a cópia no ar: `cd blackbox && npm ci` e depois
  `API_URL=<API> npm test`, trocando `<API>` pela linha "API:" do `npm run up`.

## Regras de camada (api/src)

- `config/`: único lugar com `process.env` (no front, `web/src/config/` com `import.meta.env`).
- `http/`: rotas e middlewares; recebe serviços prontos, sem `@prisma/client` nem `repositories/`.
- `services/`: regras de negócio; sem `express`, `multer` ou `http/`, nem por tipo. Erros
  de regra são `AppError` (`domain/errors.ts`).
- `repositories/`: acesso a dados; o único `PrismaClient` está em `repositories/prisma.ts`.
- `integrations/`: único lugar que importa `openai`. A IA roda em modo fake por padrão.
- `main.ts` monta repositórios e serviços; `jobs/triage-worker.ts` é processo separado.
- `web/` não importa nada de `api/`; sem import circular; sem código ou dependência sem uso.
- Endereços (`localhost`, `/tmp/...`) só em `config/`.

## Contas da seed

| Papel | E-mail | Senha |
|---|---|---|
| admin | `admin@balcao.dev` | `Admin@123` |
| atendente | `agente@balcao.dev` | `Agente@123` |
| cliente | `cliente@balcao.dev` | `Cliente@123` |

## Não mude

A API HTTP (rotas, corpos, status, códigos), as contas da seed e as pastas fixas
(`api/src/{config,domain,http,services,repositories,integrations}`, `api/src/main.ts`,
`api/src/jobs/triage-worker.ts`, `web/src/main.tsx`). Testes unitários: `api/src/**/*.test.ts`.

## Onde está o detalhe

`README.md` (para humanos), `docs/gates.md` (regras e ferramentas), `docs/incidentes.md`
(erros de agente e o que mudou no harness). Errou algo que o harness deveria ter barrado?
Registre em `docs/incidentes.md` junto com a mudança que impede a repetição.
