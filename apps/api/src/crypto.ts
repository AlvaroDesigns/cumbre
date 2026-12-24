import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import { env } from './config'

function key() {
  return createHash('sha256').update(env.SESSION_SECRET).digest()
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key(), iv)
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return ['v1', iv.toString('hex'), tag.toString('hex'), encrypted.toString('hex')].join(':')
}

export function decryptSecret(stored: string | null | undefined): string {
  if (!stored) return ''
  const [version, ivHex, tagHex, dataHex] = stored.split(':')
  if (version !== 'v1' || !ivHex || !tagHex || !dataHex) return ''
  try {
    const decipher = createDecipheriv('aes-256-gcm', key(), Buffer.from(ivHex, 'hex'))
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'))
    return Buffer.concat([decipher.update(Buffer.from(dataHex, 'hex')), decipher.final()]).toString('utf8')
  } catch {
    return ''
  }
}
