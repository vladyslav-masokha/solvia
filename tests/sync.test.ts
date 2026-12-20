import { test } from 'node:test'
import assert from 'node:assert/strict'
import { seed, type State } from '../src/model.ts'
import { mergePlan } from '../src/merge.ts'
import { exchange, beforeSync } from '../src/sync.ts'
import { storageKey, migrateStored } from '../src/migrate.ts'
const base: State = {
  ...seed(),
  planRevision: 2027,
  blocks: [{ type: 'month', from: '2027-01-01', until: '2027-01-31', limits: { food: 10, home: 20 } }],
}
const phone = structuredClone(base)
const desktop = structuredClone(base)
phone.blocks[0].limits.food = 31
desktop.blocks[0].limits.food = 28
desktop.blocks[0].limits.home = 42
const sample = {
  title: 'Test',
  date: '2027-01-01',
  kind: 'expense' as const,
  paid: true,
  cat: 'food',
  account: 'bank',
  amount: 100,
}
desktop.txs.push({ ...sample, id: 'desk' })
phone.txs.push({ ...sample, id: 'phone' })
test('Однакові поля отримують значення з телефона, окремі операції і ліміти з обох пристроїв залишаються', () => {
  for (const merged of [mergePlan(base, phone, desktop, true), mergePlan(base, desktop, phone, false)]) {
    assert.deepEqual(merged.blocks[0].limits, { food: 31, home: 42 })
    assert.deepEqual(merged.txs.map((t) => t.id).sort(), ['desk', 'phone'])
    assert.deepEqual(mergePlan(merged, merged, merged, false), merged)
  }
})
test('Застарілий запис повторно зчитує сервер і зберігає початкову копію', async () => {
  const raw = JSON.stringify(phone)
  const m = new Map([[storageKey, raw]])
  const store = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) } as Storage
  let attempts = 0
  const api = {
    read: async () => ({ revision: String(attempts), state: attempts ? desktop : base }),
    write: async () => ++attempts > 1,
  }
  const result = await exchange(store, api, base, true, () => false)
  assert.equal(attempts, 2)
  assert.equal(result?.state.txs.length, 2)
  assert.equal(m.get(beforeSync), raw)
})
test('Відсутній зв’язок не змінює локальну копію', async () => {
  const raw = JSON.stringify(phone)
  const m = new Map([[storageKey, raw]])
  const store = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) } as Storage
  await assert.rejects(
    exchange(
      store,
      {
        read: async () => {
          throw Error('offline')
        },
        write: async () => true,
      },
      base,
      true,
      () => false,
    ),
  )
  assert.equal(m.get(storageKey), raw)
})

test('Підключення нового профілю зберігає вже додану транзакцію', () => {
  const partial = { ...seed(), txs: phone.txs, manual: true, fx: 47 }
  const m = new Map([[storageKey, JSON.stringify(partial)]])
  const store = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) } as Storage
  const merged = migrateStored(store, desktop)
  assert.equal(merged?.planRevision, 2027)
  assert.equal(merged?.fx, 47)
  assert.equal(merged?.txs.length, 2)
})
