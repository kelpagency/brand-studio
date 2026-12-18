import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { createEmptyState, ensureAdmins } from '../../../shared/domain.mjs'

const STATE_STORE_NAME = 'brand-studio-state'
const STATE_KEY = 'workspace-v1'
const TOKEN_STORE_NAME = 'brand-studio-tokens'

function isNetlifyBlobsAvailable() {
  return Boolean(
    process.env.NETLIFY_BLOBS_CONTEXT ||
      globalThis.netlifyBlobsContext ||
      (process.env.SITE_ID && process.env.NETLIFY_AUTH_TOKEN)
  )
}

function localFilePath(name) {
  const dir = process.env.BRAND_STUDIO_DATA_DIR || join(process.cwd(), '.local-data')
  return join(dir, `${name}.json`)
}

async function readLocalJson(name, fallback) {
  try {
    const raw = await readFile(localFilePath(name), 'utf8')
    return JSON.parse(raw)
  } catch (err) {
    if (err && err.code === 'ENOENT') return fallback
    throw err
  }
}

async function writeLocalJson(name, data) {
  const filePath = localFilePath(name)
  await mkdir(dirname(filePath), { recursive: true })
  await writeFile(filePath, JSON.stringify(data, null, 2), 'utf8')
}

async function getBlobsStore(name) {
  const { getStore } = await import('@netlify/blobs')
  return getStore({ name, consistency: 'strong' })
}

export async function loadState() {
  let state
  let etag = null

  if (isNetlifyBlobsAvailable()) {
    const store = await getBlobsStore(STATE_STORE_NAME)
    const entry = await store.getWithMetadata(STATE_KEY, { type: 'json' })
    state = entry?.data || createEmptyState()
    etag = entry?.etag || null
  } else {
    state = await readLocalJson('state', createEmptyState())
  }

  const changed = ensureAdmins(state, process.env.ADMIN_EMAILS)
  if (changed) {
    await saveState(state, etag)
  }
  return { state, etag }
}

export async function saveState(state, etag = null) {
  if (isNetlifyBlobsAvailable()) {
    const store = await getBlobsStore(STATE_STORE_NAME)
    const options = etag ? { onlyIfMatch: etag } : undefined
    const result = await store.setJSON(STATE_KEY, state, options)
    if (result && result.modified === false) {
      const conflict = new Error('State conflict, retrying.')
      conflict.code = 'ETAG_CONFLICT'
      throw conflict
    }
    return
  }
  await writeLocalJson('state', state)
}

export async function mutateState(mutator, maxRetries = 4) {
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    const { state, etag } = await loadState()
    const result = await mutator(state)
    try {
      await saveState(state, etag)
      return { state, result }
    } catch (err) {
      if (err?.code === 'ETAG_CONFLICT' && attempt < maxRetries - 1) {
        continue
      }
      throw err
    }
  }
  throw new Error('Could not save changes due to concurrent updates. Please try again.')
}

export async function putMagicToken(hash, payload) {
  if (isNetlifyBlobsAvailable()) {
    const store = await getBlobsStore(TOKEN_STORE_NAME)
    await store.setJSON(hash, payload)
    return
  }
  const tokens = await readLocalJson('tokens', {})
  tokens[hash] = payload
  await writeLocalJson('tokens', tokens)
}

export async function consumeMagicToken(hash) {
  if (isNetlifyBlobsAvailable()) {
    const store = await getBlobsStore(TOKEN_STORE_NAME)
    const payload = await store.get(hash, { type: 'json' })
    if (!payload) return null
    await store.delete(hash)
    return payload
  }
  const tokens = await readLocalJson('tokens', {})
  const payload = tokens[hash] || null
  if (payload) {
    delete tokens[hash]
    await writeLocalJson('tokens', tokens)
  }
  return payload
}
