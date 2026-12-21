import { test } from 'node:test'
import assert from 'node:assert/strict'
import { schema, seed, shift } from '../src/model.ts'
import { balance, forecast, payBill, pendingBills, schedule, summary } from '../src/finance.ts'
import { period } from '../src/planning.ts'
import { mergePlan } from '../src/merge.ts'

const m = '2026-12'
const bill = { id: 'house', title: 'Внесок', cat: 'other', account: 'bank', amount: 325, from: m }
const s = schema.parse({
  ...seed(),
  monthlyBills: [bill],
  txs: [
    {
      id: 'one',
      title: 'Відшкодування',
      account: 'bank',
      date: m + '-02',
      cat: 'income',
      amount: 12000,
      kind: 'income',
      paid: true,
    },
  ],
})
test('Щомісячний резерв не списує гроші й не створює календарної дати', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-11') })
  assert.equal(balance(s, 'EUR'), 12000)
  assert.equal(schedule(s, '2028-12-31').length, 1)
  for (let i = 0; i < 16; i++) {
    const k = shift(m, i)
    assert.equal(period(s, k).fixed, 325)
    assert.equal(summary(s, k).expectedOut, 325)
    assert.equal(summary(s, k).income, i ? 0 : 12000)
    assert.equal(forecast(s, k).end, 12000 - 325 * (i + 1))
    assert.equal(forecast(s, k).actual, 12000)
  }
})
test('Після підтвердження витрата замінює резерв лише раз', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-11') })
  const id = pendingBills(s, m)[0].id
  const next = schema.parse(payBill(s, m, id, m + '-09'))
  assert.equal(balance(next, 'EUR'), 11675)
  assert.equal(period(next, m).fixed, 325)
  assert.equal(summary(next, m).unassigned, 0)
  assert.equal(forecast(next, m).end, forecast(s, m).end)
  assert.equal(pendingBills(next, '2027-01').length, 1)
  assert.throws(() => payBill(next, m, id, m + '-09'))
  assert.equal(mergePlan(seed(), seed(), next, true).monthlyBills?.length, 1)
})
