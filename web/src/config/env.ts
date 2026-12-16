// Único ponto do front que lê import.meta.env. O `npm run up` escreve web/.env.local por cópia.
export const API_URL: string = import.meta.env.VITE_API_URL || 'http://localhost:4000'
