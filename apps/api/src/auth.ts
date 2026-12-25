import {
  Inject,
  BadRequestException,
  ConflictException,
  Controller,
  Get,
  Post,
  Req,
  Res,
  Body,
  Injectable,
  UnauthorizedException,
  ServiceUnavailableException,
  ForbiddenException,
  ExecutionContext,
  CanActivate,
} from '@nestjs/common'
import { Throttle } from '@nestjs/throttler'
import { ApiBody } from '@nestjs/swagger'
import type { Request, Response } from 'express'
import { scrypt, randomBytes, randomUUID, timingSafeEqual, createHmac } from 'node:crypto'
import { deviceSetupSchema } from '@cumbre/types'
import { Db } from './db'
import { env, userId, ready, demo, provider } from './config'
import { encryptSecret } from './crypto'
const name = 'cumbre_session'
const maxAge = 7 * 86400000
const isHttps = env.WEB_URL.startsWith('https:')
const options = {
  httpOnly: true,
  secure: isHttps,
  sameSite: (isHttps ? 'none' : 'lax') as 'none' | 'lax',
  path: '/',
}
export type AuthedRequest = Request & { userId?: string }
const hash = (value: string) => createHmac('sha256', env.SESSION_SECRET).update(value).digest()
function rawToken(req: Request): string | null {
  const header = req.headers.authorization
  if (typeof header === 'string' && header.startsWith('Bearer ')) {
    const t = header.slice(7).trim()
    if (t) return t
  }
  const c = req.cookies?.[name]
  return typeof c === 'string' && c ? c : null
}
const sessionKey = (req: Request) => hash(String(rawToken(req) ?? '')).toString('hex')
@Injectable()
export class Guard implements CanActivate {
  constructor(@Inject(Db) private db: Db) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>()
    if (
      !['GET', 'HEAD'].includes(req.method) &&
      req.headers.origin &&
      req.headers.origin !== new URL(env.WEB_URL).origin
    )
      throw new ForbiddenException()
    if (['/auth/login', '/auth/setup', '/auth/register', '/auth/session', '/healthz'].includes(req.path)) return true
    const session = await valid(this.db, req)
    if (!session) throw new UnauthorizedException()
    req.userId = session.userId
    return true
  }
}
async function valid(db: Db, req: Request) {
  if (!ready || !rawToken(req)) return null
  const row = await db.session.findUnique({
    where: { hash: sessionKey(req) },
    include: { user: { select: { name: true } } },
  })
  if (!row || row.expires <= new Date()) return null
  return { userId: row.userId, name: row.user.name }
}

function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 64, { N: 65536, r: 8, p: 2, maxmem: 96 * 1024 * 1024 }, (err, key) =>
      err ? reject(err) : resolve(key),
    )
  })
}
async function encode(password: unknown) {
  if (typeof password !== 'string' || password.length < 12 || password.length > 256)
    throw new BadRequestException('La contraseña debe tener entre 12 y 256 caracteres')
  const salt = randomBytes(16).toString('hex')
  return ['scrypt-v1', salt, (await derive(password, salt)).toString('hex')].join('$')
}
async function matches(password: unknown, stored: string | null) {
  if (!stored || typeof password !== 'string' || password.length > 256) return false
  const [version, salt, digest] = stored.split('$')
  return (
    version === 'scrypt-v1' && timingSafeEqual(await derive(password, salt), Buffer.from(digest, 'hex'))
  )
}

const localSetup = ['localhost', '127.0.0.1', '[::1]'].includes(
  new URL(env.WEB_URL).hostname,
)
const credentialsBody = {
  schema: {
    type: 'object',
    required: ['username', 'password'],
    properties: { username: { type: 'string' }, password: { type: 'string', format: 'password' } },
  },
}
const normalizeName = (value: unknown) =>
  typeof value === 'string' ? value.trim().normalize('NFC').toLowerCase() : ''
@Controller('auth')
export class Auth {
  constructor(@Inject(Db) private db: Db) {}
  @Get('session') async session(@Req() req: Request) {
    const session = await valid(this.db, req)
    const authenticated = !!session
    const setup = !authenticated && !(await this.credentials()).passwordHash
    return {
      ready,
      localSetup,
      setup,
      authenticated,
      ...(authenticated && { name: session.name || env.ATHLETE_NAME, demo }),
    }
  }

  private credentials() {
    return this.db.user.findUniqueOrThrow({
      where: { id: userId },
      select: { username: true, passwordHash: true },
    })
  }
  @Throttle({ default: { limit: 8, ttl: 60000 } })
  @ApiBody(credentialsBody)
  @Post('setup')
  async setup(
    @Body('username') input: unknown,
    @Body('password') password: unknown,
    @Body('device') deviceInput: unknown,
    @Req() req: Request,
  ) {
    if (
      !ready ||
      !localSetup ||
      req.headers.origin !== new URL(env.WEB_URL).origin ||
      !req.is('application/json')
    )
      throw new ForbiddenException('Crea la cuenta en el servidor local')
    const username = normalizeName(input)
    if (!/^[\p{L}\p{N}._@+-]{2,100}$/u.test(username))
      throw new BadRequestException('Elige un usuario de 2 a 100 caracteres sin espacios')
    const parsedDevice = deviceInput
      ? deviceSetupSchema.safeParse(deviceInput)
      : { success: true as const, data: { provider: 'other' as const, deviceModel: undefined, apiKey: undefined } }
    if (!parsedDevice.success)
      throw new BadRequestException(parsedDevice.error.issues[0]?.message || 'Configuración de dispositivo no válida')
    const device = parsedDevice.data
    const passwordHash = await encode(password)
    const encryptedKey = device.apiKey ? encryptSecret(device.apiKey) : null
    const updated = await this.db.$transaction(async (tx) => {
      const result = await tx.user.updateMany({
        where: { id: userId, passwordHash: null },
        data: { username, passwordHash },
      })
      if (!result.count) return false
      await tx.userSettings.upsert({
        where: { userId },
        create: { userId, deviceProvider: device.provider, deviceModel: device.deviceModel ?? null },
        update: { deviceProvider: device.provider, deviceModel: device.deviceModel ?? null },
      })
      if (device.provider !== 'other') {
        const targetProvider = demo ? provider : device.provider
        await tx.integration.upsert({
          where: { userId_provider: { userId, provider: targetProvider } },
          create: {
            userId,
            provider: targetProvider,
            deviceModel: device.deviceModel ?? null,
            apiKey: encryptedKey,
          },
          update: {
            deviceModel: device.deviceModel ?? null,
            ...(encryptedKey ? { apiKey: encryptedKey } : {}),
          },
        })
      }
      return true
    })
    if (!updated) throw new ConflictException('El acceso ya está configurado')
    return { ok: true }
  }
  @Throttle({ default: { limit: 8, ttl: 60000 } })
  @Post('register')
  async register(
    @Body('name') nameInput: unknown,
    @Body('email') emailInput: unknown,
    @Body('password') password: unknown,
    @Body('device') deviceInput: unknown,
    @Req() req: Request,
  ) {
    if (
      !ready ||
      !localSetup ||
      req.headers.origin !== new URL(env.WEB_URL).origin ||
      !req.is('application/json')
    )
      throw new ForbiddenException('Crea la cuenta en el servidor local')
    const displayName = typeof nameInput === 'string' ? nameInput.trim() : ''
    if (displayName.length < 2 || displayName.length > 80)
      throw new BadRequestException('Introduce tu nombre (2 a 80 caracteres)')
    const email = normalizeName(emailInput)
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120)
      throw new BadRequestException('Introduce un email válido')
    const parsedDevice = deviceSetupSchema.safeParse(deviceInput)
    if (!parsedDevice.success)
      throw new BadRequestException(parsedDevice.error.issues[0]?.message || 'Configuración de dispositivo no válida')
    const device = parsedDevice.data
    const passwordHash = await encode(password)
    const encryptedKey = device.apiKey ? encryptSecret(device.apiKey) : null
    const existing = await this.db.user.findFirst({
      where: { OR: [{ username: email }, { email }] },
      select: { id: true },
    })
    if (existing) throw new ConflictException('Ya existe una cuenta con ese email')

    const initial = await this.db.user.findUnique({ where: { id: userId }, select: { passwordHash: true } })
    const targetUserId = initial && !initial.passwordHash ? userId : randomUUID()
    await this.db.$transaction(async (tx) => {
      if (targetUserId === userId) {
        await tx.user.update({
          where: { id: userId },
          data: { username: email, email, name: displayName, passwordHash },
        })
      } else {
        await tx.user.create({
          data: {
            id: targetUserId,
            username: email,
            email,
            name: displayName,
            passwordHash,
            profile: { create: {} },
          },
        })
      }
      await tx.userSettings.upsert({
        where: { userId: targetUserId },
        create: { userId: targetUserId, deviceProvider: device.provider, deviceModel: device.deviceModel ?? null },
        update: { deviceProvider: device.provider, deviceModel: device.deviceModel ?? null },
      })
      if (device.provider !== 'other') {
        const targetProvider = demo ? provider : device.provider
        await tx.integration.upsert({
          where: { userId_provider: { userId: targetUserId, provider: targetProvider } },
          create: {
            userId: targetUserId,
            provider: targetProvider,
            deviceModel: device.deviceModel ?? null,
            apiKey: encryptedKey,
          },
          update: {
            deviceModel: device.deviceModel ?? null,
            ...(encryptedKey ? { apiKey: encryptedKey } : {}),
          },
        })
      }
    })
    return { ok: true }
  }
  @Throttle({ default: { limit: 8, ttl: 60000 } })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        current: { type: 'string', format: 'password' },
        password: { type: 'string', format: 'password' },
      },
    },
  })
  @Post('password')
  async change(
    @Body('current') current: unknown,
    @Body('password') password: unknown,
    @Req() req: AuthedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const uid = req.userId ?? userId
    const { passwordHash: stored } = await this.db.user.findUniqueOrThrow({
      where: { id: uid },
      select: { passwordHash: true },
    })
    if (!(await matches(current, stored))) throw new ForbiddenException('Contraseña actual incorrecta')
    const passwordHash = await encode(password)
    await this.db.$transaction(async (tx) => {
      const result = await tx.user.updateMany({
        where: { id: uid, passwordHash: stored },
        data: { passwordHash },
      })
      if (!result.count) throw new ConflictException('Vuelve a iniciar sesión')
      await tx.session.deleteMany({ where: { userId: uid } })
    })
    res.clearCookie(name, options)
    return { ok: true }
  }
  @Throttle({ default: { limit: 8, ttl: 60000 } })
  @ApiBody(credentialsBody)
  @Post('login')
  async login(
    @Body('username') input: unknown,
    @Body('password') password: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (!ready) throw new ServiceUnavailableException()
    const normalized = normalizeName(input)
    const user = normalized
      ? await this.db.user.findFirst({
          where: { OR: [{ username: normalized }, { email: normalized }] },
          select: { id: true, passwordHash: true, username: true },
        })
      : null
    if (!user || !(await matches(password, user.passwordHash)))
      throw new UnauthorizedException('Usuario o contraseña incorrectos')
    const value = randomBytes(32).toString('hex')
    req.cookies[name] = value
    await this.db.session.deleteMany({ where: { expires: { lt: new Date() } } })
    await this.db.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<
        { passwordHash: string | null }[]
      >`SELECT "passwordHash" FROM "User" WHERE id=${user.id} FOR UPDATE`
      if (row.passwordHash !== user.passwordHash) throw new UnauthorizedException()
      await tx.session.create({
        data: { hash: sessionKey(req), userId: user.id, expires: new Date(Date.now() + maxAge) },
      })
    })
    res.cookie(name, value, { ...options, maxAge })
    return { ok: true, token: value }
  }
  @Post('logout') async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    if (rawToken(req)) {
      await this.db.session.deleteMany({ where: { hash: sessionKey(req) } })
    }
    res.clearCookie(name, options)
    return { ok: true }
  }
}
