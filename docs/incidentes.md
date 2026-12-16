# Registro de incidentes

Erros reais dos agentes (Claude Code) durante a instalação do harness. Cada entrada diz o que
aconteceu, a mudança no harness que impede a repetição e o commit dessa mudança.
Errou de novo? Acrescente uma entrada aqui no mesmo commit da mudança no harness.

## 1. Uma opção do dependency-cruiser desligou G6 e G7 em silêncio

**O que aconteceu.** Na primeira versão de `.dependency-cruiser.cjs` o agente pôs
`exclude: { path: 'node_modules' }` junto com `doNotFollow`, para "acelerar". O
dependency-cruiser passou a descartar toda aresta para pacote: `attachment-service.ts`
importava `express` e `tickets.ts` importava `openai`, e nenhum dos dois aparecia. G6 e G7
passavam com o código violando as duas regras. Só foi notado porque o agente comparou a saída
com as violações que sabia existirem.

**Mudança no harness.** A opção saiu (fica só `doNotFollow`) e o agente testou dez formas de
import (`import type`, `import { type }`, `export type from`, `typeof import()`, `require`,
`import()` dinâmico, `import = require`, `/// <reference types>`, `export *`,
`express-serve-static-core`) antes de commitar a configuração. O `docs/gates.md` registra a
armadilha e o `AGENTS.md` obriga a rodar o `kit-gates` inteiro depois de mexer em qualquer
configuração de gate.

**Commits.** `4331457` (configuração corrigida dos gates) e `485e190` (regra no `AGENTS.md`
e aviso no `docs/gates.md`).

## 2. O agente tentou seguir o README antigo e copiar o `.env` à mão

**O que aconteceu.** Para descobrir as variáveis da API, o agente tentou ler
`api/.env.example` três vezes (com `cat`, `cut` e `sed`), como o README antigo mandava
(`cp .env.example .env`). O hook de segurança da máquina bloqueou todas, e o passo manual
dependia de alguém saber quais chaves mudar por cópia (banco, porta, CORS, anexos).

**Mudança no harness.** Nenhum agente precisa mais ler ou copiar o `.env`: o `npm run up`
(`scripts/balcao.mjs`) escreve `api/.env` e `web/.env.local` para cada cópia, preservando o
que já existe (modo da IA, chave) e sobrescrevendo só o que é da cópia.

**Commit.** `72063e4`.

## 3. Um `sed` só de GNU não fez nada no macOS e saiu com código 0

**O que aconteceu.** Para tirar o `export` das classes `Prisma*Repository`, o agente usou
`sed -i '' 's/^export class Prisma\(Attachment\|User\)Repository/.../'`. A alternância `\|`
só existe no sed do GNU; no sed do macOS (BSD) o padrão não casou, o comando terminou com
sucesso e dois arquivos ficaram como estavam. O agente só percebeu porque listou o resultado
depois.

**Mudança no harness.** Esse tipo de edição silenciosa agora é barrado mecanicamente: o export
que sobra cai no G10 (knip) e o hook `.githooks/pre-commit` roda os gates em todo commit, então
o erro não chega ao histórico mesmo que o agente não confira. Os scripts do harness são em Node
(`scripts/*.mjs`), não em shell com dialeto de GNU, para rodar igual no Linux e no macOS.

**Commit.** `8485713`.

## 4. O próprio agente escreveu um endereço fixo num teste

**O que aconteceu.** Ao adaptar `attachment-service.test.ts` para o novo construtor, o agente
passou `'/tmp/balcao-testes'` como pasta de anexos, repetindo o vício que o harness estava
justamente tirando do código (`/tmp/balcao/uploads` compartilhado entre cópias).

**Mudança no harness.** A regra própria G11 (endereço fixo fora de `config/`) barrou na hora:
`G11 api/src/services/attachment-service.test.ts endereço fixo "/tmp/balcao-testes"`. O teste
passou a usar `os.tmpdir()`. O exemplo versionado da regra está em
`kit-gates/violacoes/G11-endereco-fixo/`.

**Commits.** `4331457` (regra G11) e `483ddad` (exemplo de violação da G11).

## 5. G3 intermitente barrou um commit limpo

**O que aconteceu.** O agente montou os gates rodando tudo em paralelo. Em cerca de 1 rodada
a cada 5, o vitest saía com erro ao encerrar o worker ("Timeout terminating forks worker"),
com todos os testes passando, e o hook bloqueou o commit do registro de incidentes com
`G3 api vitest falhou`. Trocar o pool para `threads` não resolveu (1 falha em 12 rodadas).

**Mudança no harness.** `scripts/gates.mjs` roda os testes unitários sozinhos, depois das
outras verificações, e `api/vitest.config.mts` usa `pool: 'threads'`. Foram 15 rodadas
seguidas sem falha. Gate que oscila ensina o agente a ignorar o gate.

**Commit.** o mesmo commit que acrescenta esta entrada (`git log -1 -- docs/incidentes.md`).
