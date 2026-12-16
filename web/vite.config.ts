import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  // A porta vem do web/.env.local que o `npm run up` escreve para cada cópia.
  const env = loadEnv(mode, process.cwd(), 'BALCAO_')
  return {
    plugins: [react()],
    server: {
      host: 'localhost',
      port: Number(env.BALCAO_WEB_PORT) || 5173,
      strictPort: true,
    },
  }
})
