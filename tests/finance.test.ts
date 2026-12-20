import { test } from 'node:test'
import assert from 'node:assert/strict'
import { jan, schema, seed, shift, type Tx } from '../src/model.ts'
import {
  balance,
  debtInfo,
  debtTotal,
  equivalent,
  forecast,
  limits,
  replaceTx,
  schedule,
  summary,
} from '../src/finance.ts'
import { monoRate } from '../src/rates.ts'
import { activate, period, simulate, timeline } from '../src/planning.ts'
import { migrateStored, migrationKey, storageKey } from '../src/migrate.ts'

const sample: Tx = {
  id: 'demo',
  date: jan + '-01',
  title: 'Тест',
  account: 'bank',
  amount: 1000,
  kind: 'expense',
  cat: 'food',
  paid: false,
}
test('Порожній початковий стан', () => {
  const s = schema.parse(seed())
  for (const items of [s.txs, s.debts, s.goals, s.blocks]) assert.equal(items.length, 0)
  assert.equal(balance(s, 'EUR'), 0)
  assert.equal(balance(s, 'UAH'), 0)
})
test('Прогноз і підтвердження', () => {
  const s = replaceTx(seed(), sample)
  assert.equal(balance(s, 'EUR'), 0)
  assert.equal(forecast(s, jan).end, -1000)
  const next = replaceTx(s, { ...sample, paid: true })
  assert.equal(balance(next, 'EUR'), -1000)
  assert.equal(forecast(next, jan).end, -1000)
})
test('Переказ не є витратою', () => {
  const s = replaceTx(seed(), { ...sample, kind: 'transfer', to: 'mono', fx: 50, paid: true })
  assert.equal(balance(s, 'UAH'), 50000)
  assert.equal(summary(s, jan).expenses, 0)
  assert.equal(balance({ ...s, fx: 40 }, 'UAH'), 50000)
})
test('Платіж зменшує борг і не дублюється', () => {
  const s = seed()
  s.debts.push({
    id: 'demo',
    account: 'bank',
    currency: 'EUR',
    title: 'Тест',
    who: 'Банк',
    payment: 1000,
    left: 3000,
    count: 3,
    status: 'active',
    next: jan + '-01',
    note: '',
  })
  const [due] = schedule(s, jan + '-31')
  const next = replaceTx(s, { ...due, paid: true })
  assert.equal(debtInfo(next, s.debts[0]).left, 2000)
  assert.equal(schedule(next, jan + '-31').length, 1)
})
test('Поріг ліміту', () => {
  const s = replaceTx(seed(), { ...sample, paid: true })
  const [l] = limits(s, { type: 'month', from: jan + '-01', until: jan + '-31', limits: { food: 1250 } })
  assert.equal(l.percent, 80)
})
test('Останній день місяця', () => assert.equal(shift('2028-01-31', 1), '2028-02-29'))
test('Імпорт виключає дублікати', () =>
  assert.equal(schema.safeParse({ ...seed(), txs: [sample, sample] }).success, false))
test('Отримання курсу за кодами валют', () => {
  const rate = { currencyCodeA: 978, currencyCodeB: 980, rateBuy: 50, rateSell: 51, date: 1700000000 }
  assert.equal(monoRate([rate]).fx, 50)
  assert.throws(() => monoRate([]))
})

test('Архів попередньої версії створюється до заміни плану', () => {
  const old = seed()
  old.txs = [{ ...sample, kind: 'income', gift: true }]
  const raw = JSON.stringify(old)
  const m = new Map([[storageKey, raw]])
  const storage = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }
  const updated = migrateStored(storage)
  assert.equal(updated.expectedGift.status, 'undated')
  assert.equal(updated.txs.length, 0)
  assert.equal(m.get(migrationKey), raw)
  assert.deepEqual(migrateStored(storage), updated)
})
test('Остання оплата покриває копійку округлення', () => {
  const s = seed()
  s.debts.push({
    id: 'demo',
    account: 'bank',
    currency: 'EUR',
    title: 'Тест',
    who: 'Банк',
    cost: 1000,
    payment: 333,
    left: 1000,
    count: 3,
    status: 'active',
    next: jan + '-01',
    note: '',
  })
  assert.deepEqual(
    schedule(s, '2027-12-31').map((t) => t.amount),
    [333, 333, 334],
  )
  assert.equal(timeline(s).free, '2027-04')
})
test('Історичний платіж зменшує борг без повторного списання', () => {
  const s = seed()
  s.debts.push({
    id: 'test',
    account: 'bank',
    currency: 'EUR',
    title: 'Зразок',
    who: 'Банк',
    cost: 3000,
    left: 3000,
    count: 3,
    payment: 1000,
    next: jan + '-05',
    status: 'active',
    note: '',
  })
  s.txs.push({
    ...sample,
    id: 'previous',
    debt: 'test',
    kind: 'debt',
    date: jan + '-05',
    paid: true,
    historical: true,
  })
  assert.equal(balance(s, 'EUR'), 0)
  assert.equal(debtTotal(s), 2000)
  assert.equal(period(s, jan).repayments, 0)
  assert.equal(schedule(s, '2027-12-31').length, 3)
})
test('Модель позики відокремлена від реального балансу', () => {
  const s = seed()
  const l = {
    amount: 9000,
    fee: 300,
    rate: 1,
    months: 3,
    payment: 3100,
    account: 'mono',
    issued: jan + '-03',
    first: jan + '-25',
  }
  const { copy } = simulate(s, { loan: l, job: 0, gift: 0, giftDate: '', kind: false })
  assert.equal(period(copy, jan).mono, 3100)
  assert.equal(debtTotal(s), 0)
  assert.equal(summary(copy, jan).expected, 0)
  assert.equal(balance(copy, 'UAH'), 0)
  assert.throws(() => activate(s, { ...l, issued: '' }, true))
})
