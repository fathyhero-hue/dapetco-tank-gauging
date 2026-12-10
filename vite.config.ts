import { defineConfig } from 'vite'

export default defineConfig({ base: './', publicDir: 'brand', server: {
  watch: { ignored: ['**/private/**','**/references/**'] },
  fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/references/**', '**/docs/**', '**/private/**', '**/derived/**', '**/company-data/**', '**/measurements/**', '**/backups/**'] }
} })
