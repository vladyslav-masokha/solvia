import {
  days,
  jan,
  last,
  month,
  shift,
  today,
  total,
  type State,
  type Tx,
  type Debt,
  type Currency,
} from './model.ts'
import {
  balance,
  budgetMonth,
  byDate,
  debtInfo,
  equivalent,
  forecast,
  included,
  out,
  schedule,
  summary,
  value,
} from './finance.ts'

export const months = Array.from({ length: 12 }, (_, i) => shift(jan, i))
export const isCredit = (d: Debt) =>
  !!d.lender || (!d.personal && !['personal', 'zeit', 'friend'].includes(d.id))
export const active = (s: State) => s.debts.filter((d) => d.status !== 'plan')
export function debtProjection(s: State, asOf: string, rows = schedule(s, asOf), c: Currency = 'EUR') {
  let e = 0,
    u = 0,
    credits = 0,
    unknown = 0
  for (const d of active(s)) {
    if (d.issued && d.issued > asOf) continue
    const paid = rows.filter((t) => t.debt === d.id && t.kind === 'debt' && t.date <= asOf)
    const left = debtInfo({ ...s, txs: paid.map((t) => ({ ...t, paid: true })) }, d).left
    if (left === undefined) unknown++
    if (left === 0) continue
    if (isCredit(d)) credits++
    if (d.currency === 'EUR') e += left || 0
    else u += left || 0
  }
  return { left: equivalent(s, e, u, c), credits, unknown }
}
export function period(s: State, m: string) {
  const q = summary(s, m),
    flow = forecast(s, m),
    lastDate = m + '-' + last(m)
  const assets = equivalent(s, balance(s, 'EUR'), balance(s, 'UAH'), s.display)
  const reserve = Math.max(0, q.reserve)
  const pending = q.plan.filter((t) => !t.paid)
  const mandatory = pending.filter(out)
  const mandatorySum = q.unassigned + total(mandatory, (t) => value(s, t))
  const recurring = (t: Tx) =>
    !!s.monthlyBills?.some((b) => t.id.startsWith(b.id + ':')) ||
    !!t.repeat ||
    !!s.txs.find((x) => x.repeat && t.id.startsWith(x.id + ':')) ||
    ['phone', 'transport'].includes(t.cat)
  const costs = q.plan.filter((t) => out(t) && !t.historical)
  const credit = (t: Tx) => t.kind === 'debt' && s.debts.some((d) => d.id === t.debt && isCredit(d))
  const living = (t: Tx) => ['food', 'home'].includes(t.cat)
  const mono = total(
    mandatory.filter(
      (t) => t.kind === 'debt' && s.debts.some((d) => d.id === t.debt && d.lender === 'mono'),
    ),
    (t) => t.amount,
  )
  const until = m === jan && today() < jan + '-01' ? today() : m + '-01'
  const near = schedule(s, shift(m, 2) + '-31')
    .filter(
      (t) => included(s, t) && !t.paid && (t.date >= until || (budgetMonth(t) === m && t.date < until)),
    )
    .sort(byDate)
  const income = near.find((t) => t.kind === 'income'),
    payment = near.find(out)
  const before = near.filter((t) => out(t) && (income ? t.date < income.date : t.date <= lastDate))
  const liquid = equivalent(s, balance(s, 'EUR'), balance(s, 'UAH'))
  const committed = q.unassigned + total(before, (t) => value(s, t))
  const budgetToIncome = liquid - reserve - committed
  const deficits = flow.points.filter((p) => p.v < 0)
  const futureIncome = total(
    q.all.filter(
      (t) => month(t.date) === m && budgetMonth(t) > m && t.kind === 'income' && included(s, t),
    ),
    (t) => value(s, t),
  )
  const priorIncome = total(
    q.plan.filter((t) => t.kind === 'income' && month(t.date) < m),
    (t) => value(s, t),
  )
  const fixed =
    q.unassigned +
    total(
      costs.filter((t) => !credit(t) && !living(t) && recurring(t)),
      (t) => value(s, t),
    )
  const repayments = total(costs.filter(credit), (t) => value(s, t))
  const once = total(
    costs.filter((t) => !credit(t) && !living(t) && !recurring(t)),
    (t) => value(s, t),
  )
  const essentials = total(
    q.groups.filter((g) => ['food', 'home'].includes(g.id)),
    (g) => g.sum,
  )
  const debt = debtProjection(s, lastDate, q.all)
  return {
    m,
    q,
    near,
    flow,
    assets,
    reserve,
    mandatorySum,
    mono,
    income,
    payment,
    committed,
    budgetToIncome,
    available: Math.max(0, liquid - reserve - q.unassigned),
    deficits,
    min: Math.round(Math.min(...flow.points.map((p) => p.v)) * 100),
    fixed,
    repayments,
    once,
    essentials,
    debt,
    priorIncome,
    futureIncome,
    budgetStart: flow.opening - priorIncome,
    budgetEnd: flow.end - futureIncome,
  }
}
export function timeline(s: State) {
  const rows = schedule(s, '9999-12-31')
  const items = active(s)
    .map((d) => {
      const q = debtInfo(s, d)
      const due = rows.filter((t) => !t.paid && t.debt === d.id && t.kind === 'debt')
      const complete = q.left !== undefined && total(due, (t) => t.amount) >= q.left
      const final = q.closed ? q.history.at(-1) : complete ? due.at(-1) : undefined
      return { d, q, due, final, days: final ? days(today(), final.date) : undefined }
    })
    .sort((a, b) => (a.final?.date || '9999').localeCompare(b.final?.date || '9999'))
  const open = items.filter((x) => !x.q.closed)
  const finish = open.every((x) => x.final) ? open.at(-1)?.final?.date : undefined
  const loans = open.filter((x) => isCredit(x.d))
  return {
    items,
    open,
    finish,
    free:
      loans.length && loans.every((x) => x.final)
        ? shift(month(loans.at(-1)!.final!.date), 1)
        : undefined,
  }
}

export type LoanInput = {
  amount: number
  months: number
  fee: number
  rate: number
  issued: string
  first: string
  account: string
  payment: number
}
export function activate(s: State, l: LoanInput, real: boolean) {
  if (s.debts.some((d) => d.id === 'm5') || s.txs.some((t) => t.id === 'loan5' || t.debt === 'm5'))
    throw Error('Розстрочка вже є в обліку.')
  if (!l.issued || !l.first || l.first < l.issued)
    throw Error('Вкажіть дати оформлення та першого платежу в правильному порядку.')
  if (real && l.issued > today()) throw Error('Майбутню позику можна лише моделювати.')
  if (!s.accounts.some((a) => a.id === l.account && a.currency === 'UAH'))
    throw Error('Потрібен гривневий рахунок.')
  const cost = l.amount + l.fee
  if (
    !Number.isSafeInteger(cost) ||
    l.amount <= 0 ||
    l.fee < 0 ||
    !Number.isInteger(l.months) ||
    l.months < 1 ||
    l.months > 600 ||
    l.payment < 1 ||
    l.payment * (l.months - 1) >= cost ||
    cost - l.payment * l.months > l.months
  )
    throw Error('Перевірте суму, строк і розмір платежу.')
  const d: Debt = {
    id: 'm5',
    title: 'Розстрочка №5',
    who: 'Monobank',
    lender: 'mono',
    currency: 'UAH',
    account: l.account,
    issued: l.issued,
    initial: l.amount,
    cost,
    fee: l.fee,
    left: cost,
    rate: l.rate,
    payment: l.payment,
    next: l.first,
    count: l.months,
    status: 'active',
    note: '',
  }
  const t: Tx = {
    id: 'loan5',
    title: 'Кошти розстрочки №5',
    account: l.account,
    kind: 'loan',
    amount: l.amount,
    date: l.issued,
    cat: 'debt',
    debt: d.id,
    paid: real,
  }
  return { ...s, debts: [...s.debts, d], txs: [...s.txs, t] }
}
export type Scenario = {
  kind: boolean
  job: number
  revised?: number
  gift: number
  giftDate: string
  loan?: LoanInput
  early?: { date: string; amount: number }
}
export function simulate(s: State, x: Scenario) {
  let copy = structuredClone(s)
  const euro = s.accounts.find((a) => a.currency === 'EUR'),
    uah = s.accounts.find((a) => a.currency === 'UAH')
  const add = (id: string, date: string, amount: number, account: string) =>
    copy.txs.push({ id, date, amount, account, kind: 'income', cat: 'income', paid: false, title: id })
  const k = s.txs.find((t) => t.id === 'kind')
  if (x.gift && !s.txs.some((t) => t.gift && t.paid)) {
    if (!x.giftDate || !uah) throw Error('Для подарунка вкажіть дату сценарію й гривневий рахунок.')
    add('giftDemo', x.giftDate, x.gift, uah.id)
  }
  if (x.revised !== undefined) {
    const job = copy.txs.find((t) => t.id === 'job')
    if (job && !job.paid) job.amount = x.revised
    if (job?.paid)
      for (const t of schedule(copy, '2027-12-31').filter((t) => t.id.startsWith('job:') && !t.paid)) {
        copy.txs = copy.txs.filter((a) => a.id !== t.id)
        copy.txs.push({ ...t, amount: x.revised })
      }
  }
  for (const m of months) {
    if (x.job && euro) add('jobDemo' + m, m + '-15', x.job, euro.id)
    if (x.kind && m !== jan && k && !s.txs.some((t) => budgetMonth(t) === m && t.title === k.title))
      add('kindDemo' + m, m + '-15', k.amount, k.account)
  }
  let overpay = 0
  if (x.loan) {
    copy = activate(copy, x.loan, false)
    overpay = x.loan.fee
    if (x.early) {
      const { date, amount } = x.early
      const due = schedule(copy, '9999-12-31').filter((t) => t.debt === 'm5' && t.kind === 'debt')
      const previous = due.filter((t) => t.date < date)
      const paid = total(previous, (t) => t.amount)
      if (
        date < x.loan.issued ||
        date > due.at(-1)!.date ||
        !amount ||
        amount > x.loan.amount + x.loan.fee - paid ||
        paid + amount < x.loan.amount
      )
        throw Error('Потрібні коректні дата й сума закриття з урахуванням попередніх платежів.')
      copy.skip.push(...due.filter((t) => t.date >= date).map((t) => t.id))
      copy.txs.push({ ...due[0], id: 'earlyDemo', date, amount, close: true })
      overpay = paid + amount - x.loan.amount
    }
  }
  return { copy, overpay }
}
