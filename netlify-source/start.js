window.addEventListener('hashchange', () => {
  if (new URLSearchParams(location.hash.slice(1)).has('plan')) location.reload()
})
const secret = new URLSearchParams(location.hash.slice(1)).get('plan')
if (secret !== null) history.replaceState(null, '', location.pathname + '#/')
const mount = () => import('__ENTRY__')
const root = document.getElementById('root')
const decode = (value) =>
  Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))
const encode = (a) => {
  let b = ''
  for (const v of a) b += String.fromCharCode(v)
  return btoa(b)
}
const bytes = (s) => new TextEncoder().encode(s)
const subtle = crypto.subtle
function vault(value) {
  return new Promise((resolve, reject) => {
    const db = indexedDB.open('solvia-device', 1)
    db.onupgradeneeded = () => db.result.createObjectStore('keys')
    db.onerror = () => reject(db.error)
    db.onsuccess = () => {
      const tx = db.result.transaction('keys', value ? 'readwrite' : 'readonly')
      const store = tx.objectStore('keys')
      const req = value ? store.put(value, 'sync') : store.get('sync')
      tx.oncomplete = () => {
        db.result.close()
        resolve(req.result)
      }
      tx.onabort = () => reject(tx.error)
    }
  })
}
async function keys(raw) {
  const master = await subtle.importKey('raw', raw, 'HKDF', false, ['deriveBits'])
  const derive = (info) =>
    subtle.deriveBits(
      { name: 'HKDF', hash: 'SHA-256', salt: bytes('solvia-v1'), info: bytes(info) },
      master,
      256,
    )
  return {
    template: await subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']),
    sync: await subtle.importKey('raw', await derive('records'), 'AES-GCM', false, [
      'encrypt',
      'decrypt',
    ]),
    token: encode(new Uint8Array(await derive('access'))),
  }
}
async function open(key, data) {
  const b = await subtle.decrypt({ name: 'AES-GCM', iv: data.slice(0, 12) }, key, data.slice(12))
  return JSON.parse(new TextDecoder().decode(b))
}
async function reference(k) {
  const r = await fetch('./plan.bin', { cache: 'no-store' })
  if (!r.ok) throw Error()
  const state = await open(k.template, new Uint8Array(await r.arrayBuffer()))
  if (state.planRevision !== 2027 || !Array.isArray(state.txs)) throw Error()
  return state
}
function transport(k) {
  async function request(payload) {
    const res = await fetch('/.netlify/functions/solvia-sync', {
      method: payload ? 'PUT' : 'GET',
      headers: { Authorization: 'Bearer ' + k.token, 'Content-Type': 'application/json' },
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
      body: payload ? JSON.stringify(payload) : undefined,
    })
    if (res.status === 409) return null
    if (!res.ok) throw Error()
    return res.json()
  }
  return {
    async read() {
      const { revision, body } = await request()
      return { revision, state: body ? await open(k.sync, decode(body)) : null }
    },
    async write(revision, state) {
      const iv = crypto.getRandomValues(new Uint8Array(12))
      const data = await subtle.encrypt({ name: 'AES-GCM', iv }, k.sync, bytes(JSON.stringify(state)))
      return !!(await request({
        revision,
        body: encode(new Uint8Array([...iv, ...new Uint8Array(data)])),
      }))
    },
  }
}
window.solviaConnect = async (text) => {
  const uri = new URL(text.trim())
  if (uri.origin !== location.origin) throw Error()
  const k = await keys(decode(new URLSearchParams(uri.hash.slice(1)).get('plan')))
  await reference(k)
  await vault(k)
  location.reload()
}
async function start() {
  try {
    const k = secret ? await keys(decode(secret)) : await vault()
    if (k) {
      window.solviaTemplate = await reference(k)
      if (secret) await vault(k)
      window.solviaSync = transport(k)
    }
  } catch {
    if (secret) {
      root.innerHTML =
        '<section class="panel" style="max-width:440px;margin:12vh auto"><h2>Не вдалося відкрити план</h2><p class="hint">Перевірте приватне посилання, мережу та доступ до сховища браузера.</p><a class="btn" href="./">Відкрити локальну копію</a></section>'
      return
    }
    window.solviaDisconnected = true
  }
  return mount()
}
start()
