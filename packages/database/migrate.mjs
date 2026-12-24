import { existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { directUrl } from './direct.cjs'

if (!process.env.DATABASE_URL && existsSync('../../.env')) process.loadEnvFile('../../.env')
if (!process.env.DATABASE_URL) throw Error('DATABASE_URL es obligatoria')
const command = spawnSync('prisma', ['migrate', 'deploy'], {
  env: { ...process.env, DATABASE_URL: directUrl(process.env.DATABASE_URL) },
  stdio: 'inherit',
})
process.exitCode = command.status ?? 1
