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
export const eur = (s: State, v: number, c: Currency) =>
  c === 'EUR' ? v : Math.sign(v) * Math.round(Math.abs(v) / s.fx)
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
    history.filter((t) => !t.historical || d.cost !== undefined),
    (t) => t.amount,
  )
  const left = d.left === undefined ? undefined : Math.max(0, d.left - paid)
  const closed = d.status === 'closed' || left === 0 || history.some((t) => t.close)
  const start = d.cost ?? d.initial ?? d.left
  return {
    history,
    paid,
    settled: paid + (d.priorPaid || 0),
    closed,
    left: closed ? 0 : left,
    progress: closed
      ? 100
      : start && left !== undefined
        ? Math.max(0, pct(start - left, start))
        : undefined,
  }
}
export function equivalent(s: State, e: number, u: number, c: Currency = 'EUR') {
  return c === 'EUR' ? e + eur(s, u, 'UAH') : u + Math.sign(e) * Math.round(Math.abs(e) * s.fx)
}
export function debtTotal(s: State, c: Currency = 'EUR') {
  const active = s.debts.filter((d) => d.status !== 'plan')
  const sum = (cur: Currency) =>
    total(
      active.filter((d) => d.currency === cur),
      (d) => debtInfo(s, d).left || 0,
    )
  return equivalent(s, sum('EUR'), sum('UAH'), c)
}
export const accountBalance = (s: State, id: string, rows: Tx[] = s.txs.filter((t) => t.paid)) =>
  (s.accounts.find((a) => a.id === id)?.opening || 0) + total(rows, (t) => impact(s, t, id))
export function schedule(s: State, end: string) {
  const rows = [...s.txs],
    exists = new Set([...s.skip, ...rows.map((t) => t.id)])
  const job = s.txs.find((t) => t.id === 'job' && t.kind === 'income')
  if (job && s.planRevision && !job.repeat) {
    for (let i = 1; i < 12; i++) {
      const target = shift(jan, i),
        prev = shift(target, -1),
        id = 'job:' + i
      const date = prev + '-' + last(prev)
      if (date > end) break
      if (
        exists.has(id) ||
        s.txs.some((t) => t.kind === 'income' && t.title === job.title && budgetMonth(t) === target)
      )
        continue
      rows.push({
        ...job,
        id,
        date,
        month: target,
        paid: false,
        estimate: true,
        historical: false,
        note: 'Прогноз наприкінці попереднього місяця. Підтвердьте дату й суму.',
      })
    }
  }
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
    if (d.status === 'plan' || info.closed || !d.next || !d.payment) continue
    const external = rows.filter(
      (t) => t.debt === d.id && t.kind === 'debt' && !t.id.startsWith('due:' + d.id + ':'),
    )
    const assigned = new Set<string>()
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
      const recorded = external.find(
        (t) =>
          !assigned.has(t.id) &&
          ((t.id === 'mono2' && d.id === 'm2' && i === 0) ||
            (month(t.date) === month(date) && t.amount === d.payment && !t.close)),
      )
      if (recorded) {
        assigned.add(recorded.id)
        continue
      }
      const amount =
        i === count - 1 &&
        Number.isFinite(rest) &&
        (rest <= d.payment + count || (d.cost && !s.skip.some((k) => k.startsWith('due:' + d.id + ':'))))
          ? rest
          : Math.min(rest, d.payment)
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
        estimate: ['zeit', 'personal', 'friend'].includes(d.id) || (d.lender === 'openbank' && i > 0),
        note: d.note,
      })
      rest -= amount
    }
  }
  return rows
    .filter(
      (t) =>
        t.date <= end &&
        (t.paid || !t.debt || !s.debts.some((d) => d.id === t.debt && d.status === 'plan')) &&
        (t.paid || !t.debt || !s.debts.some((d) => d.id === t.debt && debtInfo(s, d).closed)),
    )
    .sort(byDate)
}
export function included(s: State, t: Tx) {
  if (t.paid) return true
  if (t.gift) return false
  const d = s.debts.find((d) => d.id === t.debt)
  return d?.status !== 'plan'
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
export function pendingBills(s: State, m: string) {
  return (s.monthlyBills || [])
    .filter((b) => b.from <= m)
    .map((b) => ({ ...b, id: b.id + ':' + m }))
    .filter((b) => !s.skip.includes(b.id) && !s.txs.some((t) => t.id === b.id))
}
export function payBill(s: State, m: string, id: string, date: string): State {
  const bill = pendingBills(s, m).find((b) => b.id === id)
  if (!bill || !date || date > today()) throw Error('Перевірте дату та статус платежу.')
  return replaceTx(s, {
    id,
    title: bill.title,
    account: bill.account,
    cat: bill.cat,
    amount: bill.amount,
    kind: 'expense',
    date,
    month: m,
    paid: true,
  })
}
export function monthly(s: State, m: string): Block {
  const block = s.blocks.find((b) => b.type === 'month' && month(b.from) === m) ?? {
    type: 'month' as const,
    from: m + '-01',
    until: m + '-' + last(m),
    limits: {},
  }
  const limits: Record<string, number> = {}
  for (const b of s.monthlyBills || []) if (b.from <= m) limits[b.cat] = (limits[b.cat] || 0) + b.amount
  return { ...block, limits: { ...limits, ...block.limits } }
}
export function summary(s: State, m: string) {
  const undated = pendingBills(s, m)
  const unassigned = total(undated, (b) => b.amount)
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
    const scheduled =
      expenses(items) +
      total(
        undated.filter((b) => b.cat === c.id),
        (b) => b.amount,
      )
    const extra = ['food', 'home'].includes(c.id) ? Math.max(0, (b.limits[c.id] || 0) - scheduled) : 0
    return { ...c, spent, sum: scheduled + extra, extra }
  })
  const reserve = budget.find((l) => l.id === 'reserve')?.rest || 0
  return {
    all,
    undated,
    unassigned,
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
  const { all, groups, unassigned } = summary(s, m)
  const rows = all.filter((t) => included(s, t))
  let e = balance(s, 'EUR', []),
    u = balance(s, 'UAH', []),
    extra = 0
  const after = new Map<string, { sum: number; local: number; actual: number; account: number }>()
  const accounts = new Map(s.accounts.map((a) => [a.id, a.opening]))
  let actualE = e,
    actualU = u
  const sum = () => e + eur(s, u, 'UAH') - extra
  function apply(t: Tx) {
    e += balanceChange(t, 'EUR')
    u += balanceChange(t, 'UAH')
    if (t.paid) {
      actualE += balanceChange(t, 'EUR')
      actualU += balanceChange(t, 'UAH')
    }
    for (const id of [t.account, t.to])
      if (id) accounts.set(id, (accounts.get(id) || 0) + impact(s, t, id))
    after.set(t.id, {
      sum: sum(),
      local: currency(s, t) === 'EUR' ? e - extra : u,
      actual: currency(s, t) === 'EUR' ? actualE : actualU,
      account: accounts.get(t.account)!,
    })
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
  // Unscheduled monthly bills reduce spendable funds, without inventing a debit date.
  const starts = (s.monthlyBills || []).map((b) => b.from).sort()
  if (starts.length)
    for (let k = starts[0]; k < m; k = shift(k, 1)) extra += total(pendingBills(s, k), (b) => b.amount)
  const opening = sum()
  extra += unassigned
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

    return {
      date,
      day: i + 1,
      v: sum() / 100,
      actual: equivalent(s, actualE, actualU) / 100,
      eur: e - extra,
      uah: u,
    }
  })
  return {
    points,
    opening,
    after,
    end: sum(),
    actual: equivalent(s, actualE, actualU),
    negative: points.find((p) => p.v < 0),
  }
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
  return { ...s, txs, debts, expectedGift: t.gift && t.paid ? undefined : s.expectedGift }
}
export function payZeit(s: State, date: string) {
  const d = s.debts.find((d) => d.id === 'zeit')!
  if (!d || s.debts.some((x) => x.id === 'friend') || debtInfo(s, d).closed)
    throw Error('Цей рахунок уже закрито.')
  const amount = debtInfo(s, d).left!
  if (!amount) throw Error('Вкажіть залишок боргу за рахунком.')
  const common = { amount, date, account: d.account, paid: true, cat: 'debt' }
  return {
    ...s,
    debts: [
      ...s.debts.map((x) => (x.id === 'zeit' ? { ...x, status: 'closed' as const } : x)),
      {
        id: 'friend',
        account: d.account,
        currency: d.currency,
        title: 'Позика на ' + d.title,
        who: 'Знайомі',
        status: 'active' as const,
        personal: true,
        next: date < jan + '-16' ? jan + '-16' : undefined,
        initial: amount,
        left: amount,
        payment: amount,
        count: 1,
        issued: date,
        note: 'Повернення після 15 січня.',
      },
    ],
    txs: [
      ...s.txs.filter((t) => t.debt !== 'zeit' || t.paid),
      {
        ...common,
        id: 'zeit-loan',
        title: 'Позика від знайомих',
        kind: 'loan' as const,
        debt: 'friend',
      },
      { ...common, id: 'zeit-paid', title: d.title, kind: 'debt' as const, debt: d.id },
    ],
  }
}
export const amountLabel = (s: State, t: Tx) =>
  (out(t) ? '−' : t.kind === 'transfer' ? '' : '+') + cash(t.amount, currency(s, t))
