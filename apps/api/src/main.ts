import { createApp } from './app'
import { env } from './config'
import { Logger } from '@nestjs/common'

async function start() {
  const app = await createApp()
  app.enableShutdownHooks()
  await app.listen(env.PORT, process.env.HOST_API ?? '127.0.0.1')
  Logger.log('API disponible en el puerto ' + env.PORT)
}

void start().catch((error: unknown) => {
  const code = error && typeof error === 'object' && 'code' in error ? error.code : null
  Logger.error(
    code === 'P2021'
      ? 'Faltan tablas. Ejecuta pnpm migrate antes de arrancar la API.'
      : code === 'EADDRINUSE'
        ? 'El puerto de la API está ocupado.'
        : 'No se pudo iniciar la API. Comprueba la conexión y las migraciones.',
  )
  process.exit(1)
})
