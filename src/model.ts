import { z } from 'zod'
const id = z.string().trim().min(1),
  cents = z.int().min(0).max(1e13),
  cur = z.enum(['EUR', 'UAH']),
  date = z.iso.date()
export const kinds = {
  income: 'Дохід',
  expense: 'Витрата',
  transfer: 'Переказ',
  loan: 'Отримання кредиту',
  debt: 'Погашення боргу',
}
export const states = {
  plan: 'Заплановано',
  active: 'Активний',
  late: 'Прострочений',
  closed: 'Погашений',
}
const tx = z.object({
  id,
  title: id,
  date,
  amount: cents.positive(),
  kind: z.enum(kindsKeys()),
  account: id,
  cat: id,
  paid: z.boolean(),
  to: id.optional(),
  fx: z.number().min(0.0001).max(100000).optional(),
  note: z.string().optional(),
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .optional(),
  debt: id.optional(),
  historical: z.boolean().optional(),
  gift: z.boolean().optional(),
  estimate: z.boolean().optional(),
  close: z.boolean().optional(),
  repeat: z.int().min(1).max(600).optional(),
})
function kindsKeys() {
  return Object.keys(kinds) as (keyof typeof kinds)[]
}
const debt = z.object({
  id,
  title: id,
  who: z.string(),
  currency: cur,
  initial: cents.optional(),
  issued: date.optional(),
  cost: cents.optional(),
  fee: cents.optional(),
  priorPaid: cents.optional(),
  lender: z.enum(['mono', 'openbank']).optional(),
  personal: z.boolean().optional(),
  left: cents.optional(),
  early: cents.optional(),
  payment: cents.positive().optional(),
  rate: z.number().nonnegative().optional(),
  next: date.optional(),
  count: z.int().min(1).max(600).optional(),
  status: z.enum(Object.keys(states) as (keyof typeof states)[]),
  note: z.string(),
  account: id,
})
const goal = z.object({
  id,
  title: id,
  note: z.string(),
  current: cents,
  target: cents.optional(),
  until: date.optional(),
  done: z.boolean(),
})
const account = z.object({ id, title: id, currency: cur, opening: z.int().min(-1e13).max(1e13) })
const block = z.object({
  from: date,
  until: date,
  limits: z.record(id, cents),
  type: z.enum(['month', 'week', 'period']),
})
export const schema = z
  .object({
    version: z.literal(1),
    planRevision: z.literal(2027).optional(),
    display: z.enum(['EUR', 'UAH']).optional(),
    expectedGift: z
      .object({
        id,
        title: id,
        account: id,
        cat: id,
        min: cents,
        max: cents,
        status: z.literal('undated'),
      })
      .optional(),
    offer: z
      .object({
        amount: cents.positive(),
        months: z.int().min(1).max(600),
        fee: cents,
        rate: z.number().nonnegative(),
      })
      .optional(),
    manual: z.boolean().optional(),
    asOf: z.int().optional(),
    fetched: z.int().optional(),
    sell: z.number().positive().optional(),
    fx: z.number().min(0.0001).max(100000),
    includeLoan: z.boolean(),
    accounts: z.array(account).min(1),
    cats: z.array(z.object({ id, title: id })).min(1),
    monthlyBills: z
      .array(
        z.object({
          id,
          title: id,
          account: id,
          cat: id,
          amount: cents.positive(),
          from: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
        }),
      )
      .optional(),
    txs: z.array(tx),
    debts: z.array(debt),
    goals: z.array(goal),
    blocks: z.array(block),
    skip: z.array(id),
  })
  .refine((s) => {
    const acc = (i?: string) => s.accounts.find((a) => a.id === i)
    return (
      [s.accounts, s.debts, s.cats, s.txs, s.goals].every(
        (arr) => new Set(arr.map((x) => x.id)).size === arr.length,
      ) &&
      (!s.monthlyBills ||
        (new Set(s.monthlyBills.map((b) => b.id)).size === s.monthlyBills.length &&
          s.monthlyBills.every(
            (b) => acc(b.account)?.currency === 'EUR' && s.cats.some((c) => c.id === b.cat),
          ))) &&
      s.txs.every(
        (t) =>
          acc(t.account) &&
          s.cats.some((c) => c.id === t.cat) &&
          (t.kind !== 'transfer' || (acc(t.to) && t.to !== t.account)) &&
          (!t.debt || s.debts.some((d) => d.id === t.debt && d.currency === acc(t.account)?.currency)),
      ) &&
      s.debts.every((d) => acc(d.account)?.currency === d.currency) &&
      (!s.debts.length || s.cats.some((c) => c.id === 'debt')) &&
      new Set(s.blocks.map((b) => b.type + b.from)).size === s.blocks.length &&
      s.blocks.every(
        (b) => b.from <= b.until && Object.keys(b.limits).every((k) => s.cats.some((c) => c.id === k)),
      )
    )
  })
export type State = z.infer<typeof schema>
export type Tx = z.infer<typeof tx>
export type Debt = z.infer<typeof debt>
export type Goal = z.infer<typeof goal>
export type Account = z.infer<typeof account>
export type Block = z.infer<typeof block>
export type Currency = Account['currency']
export const uid = () => crypto.randomUUID()
export const pad = (n: number) => String(n).padStart(2, '0')
export const iso = (d: Date) => [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-')
export const today = () => iso(new Date())
export const month = (s: string) => s.slice(0, 7)
export const last = (m: string) => new Date(+m.slice(0, 4), +m.slice(5, 7), 0).getDate()
export function shift(s: string, n: number) {
  const d = new Date(month(s) + '-01T12:00')
  d.setMonth(d.getMonth() + n)
  const m = month(iso(d))
  return s.length === 7 ? m : m + '-' + pad(Math.min(last(m), Number(s.slice(8))))
}
export const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000)
export const fmt = (s: string, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) =>
  new Date((s.length === 7 ? s + '-01' : s) + 'T12:00')
    .toLocaleDateString('uk-UA', opts)
    .replace(/\.$/, '')
export const monthName = (s: string) =>
  fmt(s, { month: 'long' }).replace(/^./, (x) => x.toUpperCase()) + ' ' + s.slice(0, 4)
export const cash = (v: number, c: Currency = 'EUR', short = false) =>
  (v / 100).toLocaleString('uk-UA', {
    minimumFractionDigits: short && v % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }) +
  ' ' +
  (c === 'EUR' ? '€' : '₴')
export const total = <T>(arr: T[], select: (x: T) => number) => arr.reduce((v, t) => v + select(t), 0)
export const pct = (v: number, max: number) => (max ? Math.round((v / max) * 100) : v ? 100 : 0)
export const jan = '2027-01'
const labels = {
  food: 'Продукти',
  transport: 'Транспорт',
  phone: 'Мобільний зв’язок',
  home: 'Гігієна та побут',
  debt: 'Боргові платежі',
  reserve: 'Фінансовий резерв',
  cafe: 'Кафе та ресторани',
  delivery: 'Доставка їжі',
  clothes: 'Одяг',
  fun: 'Розваги',
  subscriptions: 'Нові підписки',
  income: 'Доходи',
  gift: 'Подарунки',
  other: 'Інше',
}
export function seed(): State {
  const s: State = {
    version: 1,
    fx: 49,
    includeLoan: false,
    skip: [],
    accounts: [
      { id: 'bank', title: 'Банківський рахунок', currency: 'EUR', opening: 0 },
      { id: 'mono', title: 'Monobank', currency: 'UAH', opening: 0 },
      { id: 'cash', title: 'Готівка', currency: 'EUR', opening: 0 },
    ],
    cats: Object.entries(labels).map(([id, title]) => ({ id, title })),
    txs: [],
    debts: [],
    blocks: [],
    goals: [],
  }
  return s
}
