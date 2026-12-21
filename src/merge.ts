import { schema, type State } from './model.ts'
export const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const pick = <T>(base: T, local: T, remote: T, phone: boolean): T =>
  same(local, base) ? remote : same(remote, base) || phone ? local : remote

// Only concurrent changes to the same entry require a tie break.
export function mergePlan(base: State, local: State, remote: State, phone: boolean) {
  function records<T>(base: T[], local: T[], remote: T[], key: (r: T) => string) {
    const map = (list: T[]) => new Map(list.map((row) => [key(row), row]))
    const a = map(base),
      b = map(local),
      c = map(remote)
    const result: T[] = []
    for (const id of new Set([...c.keys(), ...b.keys()])) {
      const row = pick(a.get(id), b.get(id), c.get(id), phone)
      if (row !== undefined) result.push(row)
    }
    return result
  }
  const id = (r: { id: string }) => r.id
  const txs = records(base.txs, local.txs, remote.txs, id)
  const card = (s: State) => (s.manual ? { fx: s.fx } : null)
  const rate = pick(card(base), card(local), card(remote), phone)
  const auto = [remote, local]
    .filter((s) => !s.manual)
    .sort((a, b) => (b.fetched || 0) - (a.fetched || 0))[0]
  const blocks = records(base.blocks, local.blocks, remote.blocks, (b) => b.type + b.from).map(
    (block) => {
      const find = (s: State) => s.blocks.find((b) => b.type === block.type && b.from === block.from)
      const a = find(base),
        b = find(local),
        c = find(remote)
      if (!b || !c) return block
      const limits: Record<string, number> = {}
      for (const k of new Set([...Object.keys(c.limits), ...Object.keys(b.limits)])) {
        const value = pick(a?.limits[k], b.limits[k], c.limits[k], phone)
        if (value !== undefined) limits[k] = value
      }
      return { ...block, limits }
    },
  )
  return schema.parse({
    ...remote,
    ...(base.monthlyBills || local.monthlyBills || remote.monthlyBills
      ? {
          monthlyBills: records(
            base.monthlyBills || [],
            local.monthlyBills || [],
            remote.monthlyBills || [],
            id,
          ),
        }
      : {}),
    ...(rate
      ? { manual: true, fx: rate.fx }
      : { manual: false, fx: auto.fx, sell: auto.sell, asOf: auto.asOf, fetched: auto.fetched }),
    display: pick(base.display, local.display, remote.display, phone),
    accounts: records(base.accounts, local.accounts, remote.accounts, id),
    cats: records(base.cats, local.cats, remote.cats, id),
    debts: records(base.debts, local.debts, remote.debts, id),
    goals: records(base.goals, local.goals, remote.goals, id),
    blocks,
    txs,
    skip: records(base.skip, local.skip, remote.skip, (k) => k).filter(
      (k) => !txs.some((t) => t.id === k && t.paid),
    ),
    expectedGift: txs.some((t) => t.paid && t.gift)
      ? undefined
      : pick(base.expectedGift, local.expectedGift, remote.expectedGift, phone),
  })
}
