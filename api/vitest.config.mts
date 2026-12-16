import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    // Os unitários não tocam no banco, mas o config/ exige a URL para carregar.
    env: { DATABASE_URL: 'postgresql://unitarios-sem-banco/balcao' },
  },
})
