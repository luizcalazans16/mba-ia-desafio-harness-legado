import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    // Com forks, sob carga (os gates rodam em paralelo) o vitest às vezes estoura o tempo
    // para encerrar o worker e sai com erro mesmo com os testes passando.
    pool: 'threads',
    // Os unitários não tocam no banco, mas o config/ exige a URL para carregar.
    env: { DATABASE_URL: 'postgresql://unitarios-sem-banco/balcao' },
  },
})
