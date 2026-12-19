import {
  cash,
  days,
  jan,
  last,
  month,
  pad,
  pct,
  shift,
  total,
  today,
  type Block,
  type Currency,
  type Debt,
  type State,
  type Tx,
} from './model.ts'

export const currency = (s: State, t: Tx) => s.accounts.find((a) => a.id === t.account)!.currency
export const eur = (s: State, v: number, c: Currency) => (c === 'EUR' ? v : Math.round(v / s.fx))
export const value = (s: State, t: Tx) => eur(s, t.amount, currency(s, t))
export const out = (t: Tx) => t.kind === 'expense' || t.kind === 'debt'
export const budgetMonth = (t: Tx) => t.month || month(t.date)
export const byDate = (a: Tx, b: Tx) => a.date.localeCompare(b.date) || Number(out(a)) - Number(out(b))
export function impact(s: State, t: Tx, account: string) {
  if (t.historical) return 0
  if (t.account === account) return out(t) || t.kind === 'transfer' ? -t.amount : t.amount
  if (t.kind === 'transfer' && t.to === account) {
    const c = currency(s, t),
      r = t.fx || s.fx
    return c === s.accounts.find((a) => a.id === account)?.currency
      ? t.amount
      : Math.round(c === 'EUR' ? t.amount * r : t.amount / r)
  }
  return 0
}
export function balance(s: State, c: Currency, txs = s.txs.filter((t) => t.paid)) {
  return total(
    s.accounts.filter((a) => a.currency === c),
    (a) => a.opening + total(txs, (t) => impact(s, t, a.id)),
  )
}
export function debtInfo(s: State, d: Debt) {
  const history = s.txs.filter((t) => t.debt === d.id && t.paid && t.kind === 'debt').sort(byDate)
  const paid = total(
    history.filter((t) => !t.historical),
    (t) => t.amount,
  )
  const left = d.left === undefined ? undefined : Math.max(0, d.left - paid)
  const closed = d.status === 'closed' || left === 0 || history.some((t) => t.close)
  const start = d.id === 'm5' ? d.left : (d.initial ?? d.left)
  return {
    history,
    paid,
    closed,
    left: closed ? 0 : left,
    progress: closed
      ? 100
      : start && left !== undefined
        ? Math.max(0, pct(start - left, start))
        : undefined,
  }
}
export const debtTotal = (s: State) =>
  total(
    s.debts.filter((d) => d.status !== 'plan'),
    (d) => eur(s, debtInfo(s, d).left || 0, d.currency),
  )
export function schedule(s: State, end: string) {
  const rows = [...s.txs],
    exists = new Set([...s.skip, ...rows.map((t) => t.id)])
  for (const t of s.txs) {
    for (let i = 1; i < (t.repeat || 1); i++) {
      const id = t.id + ':' + i,
        date = shift(t.date, i)
      if (date > end) break
      if (!exists.has(id))
        rows.push({
          ...t,
          id,
          date,
          month: undefined,
          repeat: undefined,
          paid: false,
          historical: false,
        })
    }
  }
  for (const d of s.debts) {
    const info = debtInfo(s, d)
    if (info.closed || !d.next || !d.payment) continue
    let rest =
      (info.left ?? Infinity) -
      total(
        rows.filter((t) => !t.paid && t.debt === d.id && t.kind === 'debt'),
        (t) => t.amount,
      )
    const count = d.count || (d.left ? Math.ceil(d.left / d.payment) : 1)
    for (let i = 0; i < Math.min(count, 600) && rest > 0; i++) {
      const id = 'due:' + d.id + ':' + i,
        date = shift(d.next, i)
      if (date > end) break
      if (exists.has(id)) continue
      const amount = Math.min(rest, d.payment)
      rows.push({
        id,
        title: d.title,
        kind: 'debt',
        cat: 'debt',
        debt: d.id,
        date,
        amount,
        paid: false,
        account: d.account,
        estimate: ['zeit', 'personal', 'm5'].includes(d.id),
        note: d.note,
      })
      rest -= amount
    }
  }
  return rows
    .filter(
      (t) =>
        t.date <= end &&
        (t.paid || !t.debt || !s.debts.some((d) => d.id === t.debt && debtInfo(s, d).closed)),
    )
    .sort(byDate)
}
export function included(s: State, t: Tx) {
  if (t.paid) return true
  if (t.gift) return false
  const d = s.debts.find((d) => d.id === t.debt)
  return d?.status !== 'plan' || (d.id === 'm5' && s.includeLoan)
}
export function limits(s: State, b: Block) {
  return Object.entries(b.limits).map(([id, max]) => {
    const spent = total(
      s.txs.filter(
        (t) =>
          t.paid &&
          out(t) &&
          t.date >= b.from &&
          t.date <= b.until &&
          t.cat === id &&
          (id !== 'debt' || currency(s, t) === 'EUR'),
      ),
      (t) => value(s, t),
    )
    return {
      id,
      title: s.cats.find((c) => c.id === id)!.title,
      max,
      spent,
      rest: max - spent,
      percent: pct(spent, max),
    }
  })
}
export const monthly = (s: State, m: string) =>
  s.blocks.find((b) => b.type === 'month' && month(b.from) === m) ?? {
    type: 'month' as const,
    from: m + '-01',
    until: m + '-' + last(m),
    limits: {},
  }
export function summary(s: State, m: string) {
  const b = monthly(s, m),
    all = schedule(s, b.until),
    list = all.filter((t) => budgetMonth(t) === m),
    plan = list.filter((t) => included(s, t)),
    actual = list.filter((t) => t.paid)
  const income = (arr: Tx[]) =>
    total(
      arr.filter((t) => t.kind === 'income'),
      (t) => value(s, t),
    )
  const expenses = (arr: Tx[]) => total(arr.filter(out), (t) => value(s, t))
  const budget = limits(s, b)
  const groups = s.cats.map((c) => {
    const items = plan.filter((t) => out(t) && t.cat === c.id)
    const spent = expenses(items.filter((t) => t.paid))
    const scheduled = expenses(items)
    const extra = ['food', 'home'].includes(c.id) ? Math.max(0, (b.limits[c.id] || 0) - scheduled) : 0
    return { ...c, spent, sum: scheduled + extra, extra }
  })
  const reserve = budget.find((l) => l.id === 'reserve')?.rest || 0
  return {
    all,
    list,
    plan,
    actual,
    groups,
    budget,
    reserve,
    available: total(
      budget.filter((l) => l.id !== 'reserve'),
      (l) => l.rest,
    ),
    income: income(actual),
    expenses: expenses(actual),
    expected: income(plan),
    expectedOut: total(groups, (g) => g.sum),
  }
}
export function forecast(s: State, m: string, spread = true) {
  const { all, groups } = summary(s, m)
  const rows = all.filter((t) => included(s, t))
  let e = balance(s, 'EUR', []),
    u = balance(s, 'UAH', []),
    extra = 0
  const after = new Map<string, { sum: number; local: number }>()
  const sum = () => e + eur(s, u, 'UAH') - extra
  function apply(t: Tx) {
    e += balanceChange(t, 'EUR')
    u += balanceChange(t, 'UAH')
    after.set(t.id, { sum: sum(), local: currency(s, t) === 'EUR' ? e - extra : u })
  }
  function balanceChange(t: Tx, c: Currency) {
    return total(
      s.accounts.filter((a) => a.currency === c),
      (a) => impact(s, t, a.id),
    )
  }
  const first = m + '-01'
  // Carry forward unscheduled essentials once for every intervening plan.
  if (spread)
    for (const b of s.blocks) {
      if (b.type !== 'month' || b.until >= first || b.until < today()) continue
      for (const id of ['food', 'home']) {
        const planned = total(
          rows.filter((t) => out(t) && budgetMonth(t) === month(b.from) && t.cat === id),
          (t) => value(s, t),
        )
        extra += Math.max(0, (b.limits[id] || 0) - planned)
      }
    }
  rows.filter((t) => t.date < first).forEach(apply)
  const daily = Array.from({ length: last(m) }, (_, i) => ({ date: m + '-' + pad(i + 1), extra: 0 }))
  if (spread)
    for (const g of groups.filter((g) => g.extra)) {
      const weights = daily.map((day) => {
        if (day.date < today()) return 0
        const period = s.blocks.find(
          (b) => b.type === 'period' && b.from <= day.date && day.date <= b.until,
        )
        return period ? (period.limits[g.id] || 0) / (days(period.from, period.until) + 1) : 1
      })
      let sumW = total(weights, (w) => w)
      if (!sumW) {
        weights.fill(1)
        sumW = weights.length
      }
      let acc = 0
      daily.forEach((day, i) => {
        const prev = Math.round((g.extra * acc) / sumW)
        acc += weights[i]
        day.extra += Math.round((g.extra * acc) / sumW) - prev
      })
    }
  const points = daily.map(({ date, extra: cost }, i) => {
    rows.filter((t) => t.date === date).forEach(apply)
    extra += cost
    const paid = s.txs.filter((t) => t.paid && t.date <= date)
    return {
      date,
      day: i + 1,
      v: sum() / 100,
      actual: (balance(s, 'EUR', paid) + eur(s, balance(s, 'UAH', paid), 'UAH')) / 100,
    }
  })
  return { points, after, end: sum(), negative: points.find((p) => p.v < 0) }
}
export function replaceTx(s: State, t: Tx): State {
  // A manually entered instalment can settle an existing occurrence.
  if (t.debt && !t.close && !t.id.includes(':') && !s.txs.some((x) => x.id === t.id)) {
    const due = schedule(s, month(t.date) + '-31').find(
      (x) =>
        !x.paid &&
        x.kind === t.kind &&
        x.debt === t.debt &&
        month(x.date) === month(t.date) &&
        x.amount === t.amount,
    )
    if (due) t = { ...t, id: due.id }
  }
  const txs = [...s.txs.filter((x) => x.id !== t.id), t]
  const debts = s.debts.map((d) =>
    t.debt === d.id && d.status === 'plan' && t.paid ? { ...d, status: 'active' as const } : d,
  )
  return { ...s, txs, debts }
}
export function payZeit(s: State, date: string) {
  const d = s.debts.find((d) => d.id === 'zeit')!
  const amount = debtInfo(s, d).left!
  if (!amount) throw Error('Вкажіть залишок боргу за рахунком.')
  const common = { amount, date, account: d.account, paid: true, cat: 'debt' }
  return {
    ...s,
    debts: s.debts.map((x) =>
      x.id === 'zeit'
        ? {
            ...x,
            id: 'friend',
            title: 'Позика на ' + d.title,
            who: 'Знайомі',
            next: jan + '-16',
            note: 'Повернення після 15 січня.',
          }
        : x,
    ),
    txs: [
      ...s.txs
        .filter((t) => t.debt !== 'zeit' || t.paid)
        .map((t) => (t.debt === 'zeit' ? { ...t, debt: undefined } : t)),
      {
        ...common,
        id: 'zeit-loan',
        title: 'Позика від знайомих',
        kind: 'loan' as const,
        debt: 'friend',
      },
      { ...common, id: 'zeit-paid', title: d.title, kind: 'debt' as const },
    ],
  }
}
export const scenario = (
  s: State,
  gift: number,
  job: number,
  kind: boolean,
  loan: boolean,
  m: string,
) => {
  const copy = { ...s, includeLoan: loan, txs: [...s.txs] }
  const add = (id: string, date: string, amount: number, account: string) =>
    copy.txs.push({ id, amount, account, date, kind: 'income', cat: 'income', paid: false, title: id })
  const mono = s.accounts.find((a) => a.currency === 'UAH')
  if (gift && !s.txs.some((t) => t.gift && t.paid))
    add(
      'giftDemo',
      s.txs.find((t) => t.gift)?.date || jan + '-01',
      mono ? gift : Math.round(gift / s.fx),
      mono?.id || s.accounts[0].id,
    )
  const eurId = s.accounts.find((a) => a.currency === 'EUR')?.id || s.accounts[0].id
  const k = s.txs.find((t) => t.id === 'kind')
  for (let i = 0; i < 120 && shift(jan, i) <= m; i++) {
    const date = shift(jan, i) + '-15'
    if (job) add('jobDemo' + i, date, job, eurId)
    if (i && kind && k && !s.txs.some((t) => month(t.date) === month(date) && t.title === k.title))
      add('kindDemo' + i, date, k.amount, k.account)
  }
  return copy
}
export const amountLabel = (s: State, t: Tx) =>
  (out(t) ? '−' : t.kind === 'transfer' ? '' : '+') + cash(t.amount, currency(s, t))
