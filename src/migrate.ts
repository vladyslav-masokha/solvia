import { mergePlan } from './merge.ts'
import { jan, month, schema, seed, type State } from './model.ts'

export const storageKey = 'solvia.v1'
export const migrationKey = 'solvia.before-plan-2027'
const isOffer = (s: State) => s.debts.some((d) => d.id === 'm5' && !d.issued)
export function legacyPlan(s: State) {
  return !s.planRevision && s.debts.some((d) => /^m[1-4]$/.test(d.id) && d.currency === 'UAH')
}
export function normalize(raw: State): State {
  const s = structuredClone(raw)
  const gift = s.txs.find((t) => t.gift && !t.paid)
  if (gift) {
    if (!s.txs.some((t) => t.gift && t.paid))
      s.expectedGift ??= {
        id: gift.id,
        title: gift.title,
        cat: gift.cat,
        account: gift.account,
        min: gift.amount,
        max: gift.amount * 2,
        status: 'undated',
      }
    s.txs = s.txs.filter((t) => t.id !== gift.id)
  }
  if (isOffer(s)) {
    const d = s.debts.find((d) => d.id === 'm5')!
    if (d.initial && d.count)
      s.offer ??= {
        amount: d.initial,
        months: d.count,
        fee: Math.max(0, (d.left || d.initial) - d.initial),
        rate: d.rate || 0,
      }
    // Never erase a confirmed transaction if a previous profile contradicts the offer.
    if (!s.txs.some((t) => t.debt === 'm5' && t.paid)) {
      s.debts = s.debts.filter((d) => d.id !== 'm5')
      s.txs = s.txs.filter((t) => t.debt !== 'm5' && t.id !== 'loan5')
    } else d.status = 'plan'
    s.includeLoan = false
  }
  return s
}
export function upgrade(raw: State, template: State): State {
  if (raw.planRevision || !legacyPlan(raw)) return raw
  if (!template.planRevision) throw Error('Потрібна актуальна копія договорів.')
  const s = normalize(raw)
  for (const contract of template.debts.filter((d) => d.lender && d.id !== 'm5')) {
    const old = s.debts.find((d) => d.id === contract.id)
    if (!old) {
      if (contract.lender !== 'mono') continue
      if (s.accounts.some((a) => a.id === contract.account && a.currency === contract.currency))
        s.debts.push({ ...contract })
      continue
    }
    if (old.currency !== contract.currency) throw Error('Розбіжність валюти договору')
    Object.assign(old, {
      who: contract.who,
      lender: contract.lender,
      issued: contract.issued,
      initial: contract.initial,
      cost: contract.cost,
      fee: contract.fee,
      left: contract.left,
      priorPaid: contract.priorPaid,
      count: contract.count,
      next: contract.next,
      payment: contract.payment,
    })
    if (old.status === 'plan') old.status = 'active'
    if (old.id === 'm2' && old.note.includes('Залишок невідомий')) old.note = ''
  }
  const m2 = s.debts.find((d) => d.id === 'm2')
  if (
    m2 &&
    !s.txs.some(
      (t) =>
        t.kind === 'debt' &&
        t.paid &&
        t.debt === 'm2' &&
        (t.id === 'mono2' || month(t.date) === jan || t.id === 'due:m2:0'),
    )
  ) {
    const entry = template.txs.find((t) => t.id === 'mono2')
    if (entry && !s.txs.some((t) => t.id === entry.id)) s.txs.push({ ...entry, account: m2.account })
  }
  const job = s.txs.find((t) => t.id === 'job')
  if (job && !job.paid && job.estimate === undefined && job.date === '2026-12-31') job.estimate = true
  const zeit = s.debts.find((d) => d.id === 'zeit')
  if (zeit && !s.debts.some((d) => d.id === 'friend')) {
    const due = s.txs.find((t) => t.id === 'due:zeit:0')
    zeit.next = due?.date || template.debts.find((d) => d.id === 'zeit')?.next || zeit.next
  }
  for (const ref of template.blocks.filter((b) => b.type === 'month' && b.from.startsWith('2027-'))) {
    if (!s.blocks.some((b) => b.type === 'month' && month(b.from) === month(ref.from)))
      s.blocks.push({
        ...ref,
        limits: Object.fromEntries(
          Object.entries(ref.limits).filter(([id]) => s.cats.some((c) => c.id === id)),
        ),
      })
  }
  s.offer ??= template.offer
  s.planRevision = 2027
  return schema.parse(JSON.parse(JSON.stringify(s)))
}
export function backupBeforeUpdate(store: Storage, raw: string) {
  if (store.getItem(migrationKey) === null) store.setItem(migrationKey, raw)
  if (!store.getItem(migrationKey)) throw Error('Не вдалося створити резервну копію')
}
export function migrateStored(store: Storage, template?: State) {
  const raw = store.getItem(storageKey)
  if (!raw) {
    if (template) store.setItem('solvia.initialized', 'yes')
    return template
  }
  const old = schema.parse(JSON.parse(raw))
  if (old.planRevision) return old
  // An unpaired browser may already have local transactions before its first QR scan.
  const next = !template
    ? normalize(old)
    : legacyPlan(old)
      ? upgrade(old, template)
      : mergePlan(seed(), normalize(old), template, true)
  if (JSON.stringify(old) !== JSON.stringify(next)) {
    backupBeforeUpdate(store, raw)
    store.setItem(storageKey, JSON.stringify(schema.parse(next)))
    if (template) store.setItem('solvia.initialized', 'yes')
  }
  return next
}
