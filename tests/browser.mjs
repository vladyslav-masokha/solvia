import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome' })
const p = await browser.newPage({ viewport: { width: 1366, height: 980 } })
p.setDefaultTimeout(4000)
const errors = []
p.on('pageerror', (e) => errors.push(String(e)))
p.on('console', (m) => {
  if (['warning', 'error'].includes(m.type()) && !m.text().includes('Failed to load resource'))
    errors.push(m.text().slice(0, 200))
})
const url = process.env.SOLVIA_URL || 'http://127.0.0.1:5184/'
const click = (name) =>
  p.getByRole('button', { name, exact: true }).filter({ visible: true }).first().click()
const input = (name) => p.locator('dialog [name="' + name + '"]')
const submit = () => p.locator('dialog [type=submit]').click()
const route = async (path) => {
  await p.goto(url + '#/' + path)
  await p.locator('main .page').waitFor()
  await p.waitForTimeout(150)
}
const state = () => p.evaluate(() => JSON.parse(localStorage.getItem('solvia.v1')))
const waitClose = () => p.locator('dialog').waitFor({ state: 'hidden' })
try {
  await p.route('https://api.monobank.ua/bank/currency', (route) =>
    route.fulfill({
      json: [{ currencyCodeA: 978, currencyCodeB: 980, rateBuy: 48.2, rateSell: 49, date: 1797717673 }],
    }),
  )
  await route('')
  assert.equal((await state()).fx, 48.2)
  await click('Додати транзакцію')
  await input('title').fill('Сніданок')
  await input('amount').fill('7.65')
  await input('cat').selectOption('food')
  await submit()
  await waitClose()
  await p.reload()
  await route('transactions')
  assert.equal((await state()).txs.at(-1).amount, 765)
  await p.getByLabel('Пошук').fill('Сніданок')
  await p.locator('.txrow').click()
  await input('amount').fill('12')
  await submit()
  await waitClose()
  assert.equal((await state()).txs.at(-1).amount, 1200)
  await p.locator('.txrow').click()
  await click('Видалити')
  await click('Підтвердити')
  await waitClose()
  assert.equal((await state()).txs.length, 0)
  await route('budget')
  await click('Додати ліміт')
  await input('max').fill('213')
  await submit()
  await waitClose()
  assert.equal((await state()).blocks[0].type, 'month')
  await click('Тиждень')
  await click('Додати ліміт')
  await input('max').fill('25')
  await submit()
  await waitClose()
  await route('goals')
  await click('Додати ціль')
  await input('title').fill('Нова ціль')
  await submit()
  await waitClose()
  await route('settings')
  assert.equal((await state()).goals.length, 1)
  const [download] = await Promise.all([p.waitForEvent('download'), click('Експорт JSON')])
  await p.locator('input[type=file]').setInputFiles(await download.path())
  await click('Підтвердити')
  await waitClose()
  await Promise.all([p.waitForEvent('download'), click('Транзакції CSV')])
  await route('analytics')
  await p.locator('input[type=number]').fill('150')
  for (const width of [1440, 1024, 768, 390, 320]) {
    await p.setViewportSize({ width, height: 855 })
    for (const path of [
      '',
      'transactions',
      'budget',
      'plan',
      'calendar',
      'debts',
      'goals',
      'analytics',
      'settings',
    ]) {
      await route(path)
      const size = await p.evaluate(() => document.documentElement.scrollWidth)
      if (size > width + 1) errors.push([width, path, size])
    }
  }
  console.log('Browser actions completed', errors)
  assert.equal(errors.length, 0)
} catch (e) {
  console.log(
    errors,
    await p
      .locator('body')
      .innerText()
      .then((s) => s.slice(-600)),
  )
  await p.screenshot({ path: '/tmp/problem.png' })
  throw e
} finally {
  await browser.close()
}
