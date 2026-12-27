# Cumbre

Diario deportivo privado para un atleta. La web de Next.js 16 habla con NestJS mediante el mismo origen en `/api`. Las actividades, el perfil, las sesiones y los planes se guardan en PostgreSQL mediante Prisma. El backend es el único componente que llama a Garmin.

## Empezar

En una instalación nueva, con Docker y el complemento Compose v2 disponibles, ejecuta desde la raíz lo siguiente. **Conserva tu .env si ya existe.**

```sh
cp .env.example .env
docker compose up -d --build
```

Con la plantilla sin configurar, los servicios arrancan y el acceso permanece bloqueado. Edita **.env** en la raíz y vuelve a ejecutar `docker compose up -d --build`. Los cambios de contraseña de PostgreSQL solo se inicializan al crear el volumen. Si partes de cero, configura los secretos antes de la primera ejecución.

| Variable | Uso |
|---|---|
| SESSION_SECRET | Genera un valor independiente con `openssl rand -hex 32`. Mínimo 32 caracteres. Rotarlo invalida las sesiones. |
| POSTGRES_PASSWORD | Genera otro valor hexadecimal para PostgreSQL local antes de crear el volumen. |
| DATABASE_URL | Conexión de Prisma en desarrollo nativo y en Compose con Neon. Mantén los parámetros TLS del proveedor. |
| GARMIN_API_KEY | Clave de la [Personal API oficial](https://developer.garmin.com/gc-developer-program/personal/personal-api/). Déjala vacía para trabajar sin Garmin. |
| GARMIN_SYNC_ENABLED | Con `true` y la clave configurada se activa la tarea automática. |
| GARMIN_SYNC_INTERVAL_MINUTES | 30 por defecto. El programador comprueba cada minuto si toca actualizar. |
| GARMIN_SYNC_START_DATE | Primera fecha local incluida, por defecto 2026-01-01. |
| DEMO_MODE | `false` por defecto. Con `true` se usa una cuenta separada con sesiones sintéticas, sin llamadas a Garmin. |
| ATHLETE_NAME | Nombre de presentación. |
| WEB_URL | Origen exacto de la web que la API permite en CORS. En local usa http://localhost:3000. No alternes con 127.0.0.1. |
| VITE_API_URL | URL pública de la API al compilar la web. Por defecto se usa `/api`. En GitHub Pages define la variable del repositorio y vuelve a compilar al cambiarla. |

Nunca guardes secretos en la plantilla, variables públicas o capturas. No se requiere JWT_SECRET. La contraseña del atleta se establece en la web. No se usa APP_PASSWORD ni código de alta.

### Primer acceso

Abre [Cumbre](http://localhost:3000) en el equipo local. Elige un usuario de 2 a 100 caracteres sin espacios y una contraseña de 12 a 256 caracteres. Pulsa **Crear y entrar**. La operación es atómica y queda cerrada al existir una contraseña. No publiques la instalación hasta crear el usuario. En entornos con dominio público el alta web está deshabilitada.

La contraseña se guarda con scrypt y sal aleatoria en User. El identificador de sesión se genera con 32 bytes aleatorios, se entrega en la cookie HttpOnly `cumbre_session` y se almacena como HMAC en Session. Caduca a los siete días. Con WEB_URL en HTTPS la API usa `Secure` y `SameSite=None`. En HTTP local usa `SameSite=Lax`. Cerrar sesión elimina la sesión actual. Cambiar la contraseña en Configuración cierra todas. El servidor limita los intentos y comprueba el origen de las operaciones de escritura.

Tras el login, la web comprueba que `GET /auth/session` devuelva `authenticated: true`. La API también devuelve un token de sesión que la web envía mediante `Authorization: Bearer`. Así puede acceder cuando el navegador bloquea cookies de terceros. El token se conserva en `localStorage` si está disponible. Si el navegador bloquea también el almacenamiento, solo se mantiene en memoria hasta salir de la página. Ejecuta `node qa/login.mjs` para probar Chrome y `QA_BROWSER=webkit node qa/login.mjs` para probar WebKit con datos simulados.

### Vincular Strava

En Configuración → Integraciones → Strava, copia el dominio de devolución que muestra el formulario en **Authorization Callback Domain** de [Strava API Settings](https://www.strava.com/settings/api). Escribe solo el nombre del servidor, sin protocolo ni ruta. Introduce el Client ID y el Client Secret en Cumbre, autoriza la lectura de actividades y vuelve a la aplicación. La tarjeta distingue la autorización pendiente de una cuenta conectada.

Al regresar se inicia la primera importación. **Sincronizar** actualiza los últimos días y **Histórico** vuelve a leer desde la fecha configurada. La importación agrupa por fecha local y actualiza cada actividad por su identificador de Strava. Si también importas el mismo entrenamiento desde Garmin, los dos proveedores usan identificadores distintos y puede aparecer dos veces.

### Neon

Usa una base dedicada. Pega la URL en DATABASE_URL del .env. Para Docker añade `COMPOSE_FILE=docker-compose.neon.yml` al mismo archivo. Este Compose no arranca una segunda base. El Compose estándar y el de producción construyen su propia URL interna hacia el servicio db.

Para el hostname de Neon con sufijo `-pooler`, Prisma usa la URL agrupada para las consultas habituales. El script de migración y el bloqueo de sincronización derivan la conexión directa quitando ese sufijo. [Conexiones directas y agrupadas en Neon](https://neon.com/docs/connect/connection-pooling).

### Desarrollo sin Docker

Utiliza Node 24, pnpm 10.29.3 y PostgreSQL. Desde la raíz, con el .env ya configurado, ejecuta

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm dev
```

Turbo prepara las bibliotecas y genera el cliente Prisma. El script dev de la API aplica las migraciones versionadas antes de iniciar Nest. También puedes ejecutar `pnpm migrate` por separado. Tras cambiar secretos reinicia el proceso. La web escucha en el puerto 3000 y la API en 3001. Si cambias el puerto de Nest ajusta API_INTERNAL_URL en el entorno de la web. Evita arrancar Compose y desarrollo nativo al mismo tiempo.

## Garmin y datos

Se han usado el [Swagger oficial](https://developer.garmin.com/gc-developer-program/personal/swagger-docs/), las [preguntas frecuentes](https://developer.garmin.com/gc-developer-program/personal/personal-faq/) y el [cliente oficial](https://github.com/garmin/connect-personal-api-python). El único origen permitido es personal.connectapi.garmin.com.

- El backend solicita el token mediante POST a `/personalapitoken-service/personal-api/personal-api-key/token`. Lee el JWT como texto, lo guarda en memoria, revisa su expiración y lo vuelve a pedir al expirar o recibir un 401.
- GET a `/activitylist-service/activities/search/activities` usa fechas locales inclusivas, paginación con start y limit y exclusión de tramos hijos de multideporte. Se guardan los campos del resumen necesarios para listado y detalle, la fecha y hora locales y el instante UTC. Se omiten coordenadas, identificadores del propietario, perfil remoto y respuesta bruta.
- La tarea incremental solapa tres días. Para cambios históricos usa **Integraciones → Reimportar histórico**. La reimportación actualiza por atleta, proveedor e ID externo. No borra actividades eliminadas en Garmin ni las anteriores a una nueva fecha inicial.
- La importación se confirma en una transacción una vez descargadas las páginas. Un bloqueo de sesión de PostgreSQL impide solapamientos. Hay espera entre páginas, reintentos exponenciales acotados, tratamiento de Retry-After, registro de errores y fecha de último éxito. Los procesos interrumpidos se marcan al iniciar la siguiente sincronización.
- Desde Integraciones puedes ver las 20 últimas ejecuciones. Un error 401 o 403 persistente requiere revisar la clave en Garmin Connect, reemplazarla en el backend y reiniciarlo.
- El resumen incluye tiempo, kilómetros, desnivel, energía, días activos, actividades, volumen semanal medio, distribución por número de sesiones y mapa anual. El volumen se agrupa por día, semana o mes según la ventana. La comparativa usa el intervalo anterior de igual duración. El tiempo semanal equivale a segundos acumulados multiplicados por siete y divididos entre días del intervalo.
- Garmin puede omitir duración, distancia, desnivel, frecuencia cardíaca, potencia, carga o TSS. Se presentan las métricas disponibles y se avisa de totales parciales. La carga suma los valores activityTrainingLoad disponibles. No se estima recuperación. La API ofrece descarga de archivos originales y recursos de sueño, HRV, estrés, Body Battery y peso. En esta fase no se descargan FIT ni se importan esas series. Las rutas de vueltas y series devuelven colecciones vacías. Consulta [ROADMAP.md](ROADMAP.md).
- En Calendario se puede elegir fecha, registrar una actividad o plan, moverlo y marcarlo completado. El cumplimiento es la proporción de planes marcados sobre los visibles. Las actividades manuales sin hora usan mediodía de Madrid para el instante interno y se presentan sin hora. Los planes se mantienen en Cumbre.

## API y comprobaciones

[Swagger](http://localhost:3000/api/docs) y [OpenAPI](http://localhost:3000/api/docs-json) describen las rutas. En el navegador selecciona el servidor /api. La especificación, el estado de sesión y [healthz](http://localhost:3000/api/healthz) son públicos. Los datos deportivos requieren sesión. La lectura de listados admite from, to y sport. Actividades admite además search y page, con 20 resultados por página.

```sh
pnpm lint
pnpm typecheck
pnpm build
pnpm test
```

La integración necesita una base vacía **desechable** con nombre acabado en _test. Configura TEST_DATABASE_URL para esa base, nunca para datos reales. La prueba configura y cambia credenciales de la cuenta demo.

```sh
DATABASE_URL="$TEST_DATABASE_URL" pnpm migrate
pnpm test
```

Para QA ejecuta una instalación local aislada con DEMO_MODE=true y suficiente historial para dos páginas. Usa Chrome y define QA_URL, QA_USERNAME y QA_PASSWORD con valores de prueba. `pnpm qa` recorre acceso, filtros, error 503 deliberado, reintento, calendario, detalle, perfil y cierre de sesión. Genera capturas locales en qa/output. Nunca ejecutes QA contra datos reales.

## Coolify en Ubuntu

1. Crea un recurso Docker Compose desde tu repositorio privado. Para PostgreSQL interno selecciona docker-compose.prod.yml. Configura POSTGRES_PASSWORD, SESSION_SECRET y WEB_URL, además de GARMIN_API_KEY cuando quieras sincronizar. Usa contraseñas independientes generadas en un gestor. No uses CHANGE_ME.
2. En la primera instalación con base vacía mantén el servicio sin dominio público. Usa inicialmente WEB_URL=http://localhost:3000 y acceso privado por túnel SSH a la IP interna del contenedor web en el puerto 3000. Por ejemplo, desde tu ordenador ejecuta `ssh -L 3000:IP_INTERNA_WEB:3000 usuario@servidor`. Crea la cuenta en localhost y cierra el túnel. Si ya hay un usuario en Neon, conserva la misma base y omite el alta.
3. Para Neon selecciona docker-compose.neon.yml, configura DATABASE_URL y conserva la URL HTTPS del dominio. El mapeo de puerto de ese archivo está limitado al loopback. Si el puerto 3000 del host está ocupado, reemplaza ports por expose como en el Compose de producción.
4. Cambia WEB_URL al origen HTTPS definitivo y redespliega. Asocia el dominio únicamente a web en el puerto interno 3000. No publiques la API ni PostgreSQL. Comprueba /api/healthz, el acceso, la fecha de sincronización y los registros de Integraciones.
5. Cada despliegue ejecuta prisma migrate deploy antes de la API. Revisa cambios SQL y realiza una copia antes de actualizar. Si migrate falla, revisa sus registros y corrige la causa antes de redesplegar. Nunca uses reset con datos reales.

### Copias

Para PostgreSQL interno, ejecuta desde el proyecto en el servidor con el mismo nombre de proyecto Compose. Conserva los archivos cifrados fuera del repositorio y comprueba periódicamente su restauración en una base distinta.

```sh
umask 077
docker compose -f docker-compose.prod.yml exec -T db pg_dump -U cumbre -Fc cumbre > "cumbre-$(date +%F).dump"
docker compose -f docker-compose.prod.yml exec -T db createdb -U cumbre cumbre_restore
docker compose -f docker-compose.prod.yml exec -T db pg_restore -U cumbre --no-owner --exit-on-error -d cumbre_restore < "cumbre-$(date +%F).dump"
```

Para Neon usa pg_dump y pg_restore con la conexión directa, TLS y credenciales gestionadas por libpq. Conserva también una copia protegida de la configuración. No destruyas el volumen de Docker al actualizar.
