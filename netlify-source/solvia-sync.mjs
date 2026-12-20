import { getStore } from '@netlify/blobs'
import { createHash, timingSafeEqual } from 'node:crypto'
const reply = (status, data) =>
  new Response(data ? JSON.stringify(data) : null, {
    status,
    headers: {
      'cache-control': 'private, no-store',
      'content-type': 'application/json',
      'x-content-type-options': 'nosniff',
    },
  })
export default async function handle(request) {
  const auth = request.headers.get('authorization') || ''
  const digest = createHash('sha256').update(auth).digest()
  if (!timingSafeEqual(digest, Buffer.from('__VERIFIER__', 'hex'))) return reply(401)
  const store = getStore({ name: 'solvia-sync-v1', consistency: 'strong' })
  const key = 'profile'
  if (request.method === 'GET') {
    const entry = await store.getWithMetadata(key, { type: 'text' })
    return reply(200, { revision: entry?.etag || '', body: entry?.data || '' })
  }
  if (request.method !== 'PUT') return reply(405)
  if (Number(request.headers.get('content-length')) > 2000000) return reply(413)
  const { body, revision } = await request.json().catch(() => ({}))
  if (
    typeof body !== 'string' ||
    body.length > 1900000 ||
    body.length < 64 ||
    !/^[a-zA-Z0-9+/]+=*$/.test(body) ||
    typeof revision !== 'string' ||
    revision.length > 128
  )
    return reply(400)
  const last = await store.getWithMetadata(key, { type: 'text' })
  if ((last?.etag || '') !== revision) return reply(409)
  if (last)
    await store.set('previous/' + createHash('sha256').update(revision).digest('hex'), last.data, {
      onlyIfNew: true,
    })
  const r = await store.set(key, body, revision ? { onlyIfMatch: revision } : { onlyIfNew: true })
  return reply(r.modified ? 200 : 409, { revision: r.etag })
}
