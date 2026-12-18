import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { consumeMagicToken, putMagicToken } from './store.mjs'
import { normalizeEmail } from '../../../shared/domain.mjs'

export const SESSION_COOKIE = 'kbs_session'
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30 // 30 days
const SIGNIN_LINK_TTL_MS = 1000 * 60 * 30 // 30 minutes
const INVITE_LINK_TTL_MS = 1000 * 60 * 60 * 24 * 7 // 7 days

function getSessionSecret() {
  const secret = process.env.SESSION_SECRET
  if (secret && secret.length >= 16) return secret
  if (process.env.NETLIFY && process.env.CONTEXT === 'production') {
    throw new Error('SESSION_SECRET environment variable must be configured in production.')
  }
  return 'local-dev-insecure-session-secret-change-me'
}

export function hashToken(rawToken) {
  return createHash('sha256').update(String(rawToken)).digest('hex')
}

export async function createMagicLink({ email, projectId = '', kind = 'signin', origin }) {
  const rawToken = randomBytes(32).toString('base64url')
  const hash = hashToken(rawToken)
  const ttl = kind === 'invite' ? INVITE_LINK_TTL_MS : SIGNIN_LINK_TTL_MS
  const expiresAt = Date.now() + ttl

  await putMagicToken(hash, {
    email: normalizeEmail(email),
    projectId: projectId || '',
    kind,
    expiresAt,
  })

  const baseUrl = resolveAppUrl(origin)
  const url = `${baseUrl}/?magic=${encodeURIComponent(rawToken)}`
  return { url, expiresAt, ttlDays: Math.round(ttl / (1000 * 60 * 60 * 24)) }
}

export async function verifyMagicToken(rawToken) {
  if (!rawToken || typeof rawToken !== 'string' || rawToken.length < 20) {
    return null
  }
  const hash = hashToken(rawToken.trim())
  const payload = await consumeMagicToken(hash)
  if (!payload) return null
  if (!payload.expiresAt || Date.now() > payload.expiresAt) {
    return null
  }
  return payload
}

export function signSession(payload) {
  const data = {
    email: normalizeEmail(payload.email),
    projectId: payload.projectId || '',
    exp: Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SECONDS,
  }
  const encoded = Buffer.from(JSON.stringify(data), 'utf8').toString('base64url')
  const sig = createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url')
  return `${encoded}.${sig}`
}

export function verifySession(cookieValue) {
  if (!cookieValue || typeof cookieValue !== 'string') return null
  const parts = cookieValue.split('.')
  if (parts.length !== 2) return null
  const [encoded, sig] = parts
  const expectedSig = createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url')
  const a = Buffer.from(sig)
  const b = Buffer.from(expectedSig)
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'))
    if (!parsed?.email || !parsed?.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null
    }
    return parsed
  } catch {
    return null
  }
}

export function parseCookies(request) {
  const header = request.headers.get('cookie') || ''
  const out = {}
  for (const part of header.split(';')) {
    const idx = part.indexOf('=')
    if (idx < 0) continue
    const key = part.slice(0, idx).trim()
    const val = part.slice(idx + 1).trim()
    if (key) out[key] = decodeURIComponent(val)
  }
  return out
}

export function getSessionFromRequest(request) {
  const cookies = parseCookies(request)
  return verifySession(cookies[SESSION_COOKIE])
}

export function buildSessionCookie(token, request) {
  const isHttps = isSecureRequest(request)
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${SESSION_MAX_AGE_SECONDS}`,
  ]
  if (isHttps) parts.push('Secure')
  return parts.join('; ')
}

export function clearSessionCookie(request) {
  const isHttps = isSecureRequest(request)
  const parts = [
    `${SESSION_COOKIE}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ]
  if (isHttps) parts.push('Secure')
  return parts.join('; ')
}

function isSecureRequest(request) {
  const proto = request.headers.get('x-forwarded-proto')
  if (proto) return proto === 'https'
  try {
    return new URL(request.url).protocol === 'https:'
  } catch {
    return Boolean(process.env.NETLIFY)
  }
}

export function resolveAppUrl(requestOrOrigin) {
  if (process.env.APP_URL) {
    return process.env.APP_URL.replace(/\/+$/, '')
  }
  if (typeof requestOrOrigin === 'string' && /^https?:\/\//i.test(requestOrOrigin)) {
    return requestOrOrigin.replace(/\/+$/, '')
  }
  if (requestOrOrigin && typeof requestOrOrigin.url === 'string') {
    const proto = requestOrOrigin.headers?.get('x-forwarded-proto')
    const host = requestOrOrigin.headers?.get('x-forwarded-host') || requestOrOrigin.headers?.get('host')
    if (host) {
      const scheme = proto || (host.startsWith('localhost') || host.startsWith('127.0.0.1') ? 'http' : 'https')
      return `${scheme}://${host}`
    }
    try {
      return new URL(requestOrOrigin.url).origin
    } catch {
      // fall through
    }
  }
  if (process.env.URL) {
    return process.env.URL.replace(/\/+$/, '')
  }
  return 'http://localhost:8888'
}

export function jsonResponse(body, { status = 200, headers = {} } = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...headers,
    },
  })
}
