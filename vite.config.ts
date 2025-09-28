import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  define: {
    // Ensure NODE_ENV is available in the browser
    'process.env.NODE_ENV': JSON.stringify(process.env.NODE_ENV)
  }
})
