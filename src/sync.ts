import { schema, type State } from './model.ts'
import { storageKey } from './migrate.ts'

export type Transport = {
  read(): Promise<{ revision: string; state: unknown }>
  write(revision: string, state: State): Promise<boolean>
}
declare global {
  interface Window {
    solviaSync?: Transport
    solviaConnect?: (link: string) => Promise<void>
    solviaDisconnected?: boolean
  }
}
import { mergePlan, same } from './merge.ts'
export const beforeSync = 'solvia.before-sync'
const baseKey = 'solvia.synced'
const comparable = (s: State) => ({
  ...s,
  manual: !!s.manual,
  fx: s.manual ? s.fx : 0,
  asOf: 0,
  fetched: 0,
  sell: 0,
})
export async function exchange(
  store: Storage,
  api: Transport,
  initial: State,
  phone: boolean,
  busy: () => boolean,
) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const { revision, state } = await api.read()
    if (busy()) return
    const snapshot = store.getItem(storageKey)
    if (!snapshot) return
    const local = schema.parse(JSON.parse(snapshot))
    if (!local.planRevision) throw Error('Local profile')
    const last = store.getItem(baseKey)
    const base = last ? schema.parse(JSON.parse(last)) : initial
    const remote = state ? schema.parse(state) : undefined
    if (remote && !remote.planRevision) throw Error('Unknown profile')
    if (!remote && last) throw Error('Missing remote copy')
    const merged = remote ? mergePlan(base, local, remote, phone) : local
    const apply = !same(comparable(local), comparable(merged))
    if (!last || apply) {
      if (!store.getItem(beforeSync)) store.setItem(beforeSync, snapshot)
      if (apply) store.setItem('solvia.previous-sync', snapshot)
    }
    if (!remote || !same(comparable(remote), comparable(merged))) {
      if (!(await api.write(revision, merged))) continue
    }
    if (busy()) return
    if (store.getItem(storageKey) !== snapshot || store.getItem(baseKey) !== last) continue
    if (apply) store.setItem(storageKey, JSON.stringify(merged))
    if (!last || !same(comparable(base), comparable(merged)))
      store.setItem(baseKey, JSON.stringify(merged))
    return { changed: apply, state: merged }
  }
  throw Error('Concurrent changes')
}
