// Regras de import dos gates (G4, G6, G7, G8, G9). O nome de cada regra é o ID do gate.
// tsPreCompilationDeps faz os imports só de tipo contarem.
const express = 'node_modules/(@types/)?(express|express-serve-static-core|multer)(/|$)|^(express|multer)(/|$)'

module.exports = {
  forbidden: [
    {
      name: 'G4',
      comment: 'A camada http não fala com o banco: nada de @prisma/client nem de repositories.',
      severity: 'error',
      from: { path: '^api/src/http/' },
      to: { path: ['^api/src/repositories/', 'node_modules/(@prisma/client|\\.prisma)(/|$)', '^@prisma/client(/|$)'] },
    },
    {
      name: 'G6',
      comment: 'Serviços não conhecem o Express nem a camada http, nem por tipo.',
      severity: 'error',
      from: { path: '^api/src/services/' },
      to: { path: ['^api/src/http/', express] },
    },
    {
      name: 'G7',
      comment: 'O SDK da OpenAI só entra por api/src/integrations/.',
      severity: 'error',
      from: { path: '^api/src/', pathNot: '^api/src/integrations/' },
      to: { path: ['node_modules/openai(/|$)', '^openai(/|$)'] },
    },
    {
      name: 'G8',
      comment: 'O front não importa nada de api/, nem por tipo.',
      severity: 'error',
      from: { path: '^web/' },
      to: { path: '^api/' },
    },
    {
      name: 'G9',
      comment: 'Nenhum import circular.',
      severity: 'error',
      from: { path: '^(api|web)/src/' },
      to: { circular: true },
    },
  ],
  options: {
    tsPreCompilationDeps: true,
    doNotFollow: { path: 'node_modules' },
    combinedDependencies: true,
  },
}
