import { useRef, useState } from 'react'
import { Check, ChevronRight, Download, Plus, Search, ShieldCheck, Target, Upload } from 'lucide-react'
import {
  Area,
  AreaChart,
  Bar as Column,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  cash,
  fmt,
  iso,
  kinds,
  last,
  month,
  monthName,
  pad,
  pct,
  schema,
  seed,
  shift,
  states,
  today,
  total,
  type Block,
  type State,
} from './model'
import {
  amountLabel,
  balance,
  budgetMonth,
  byDate,
  currency,
  debtInfo,
  debtTotal,
  eur,
  forecast,
  impact,
  limits,
  monthly,
  scenario,
  schedule,
  summary,
  value,
} from './finance'
import { Add, Bar, Edit, Empty, TxRow, useApp } from './ui'
import { axis, colors, ForecastChart, Structure, tip } from './Dashboard'

function Tabs({ items, active, on }: { items: string[]; active: number; on: (v: number) => void }) {
  return (
    <div className="tabs">
      {items.map((name, i) => (
        <button key={i} className={i === active ? 'active' : ''} onClick={() => on(i)}>
          {name}
        </button>
      ))}
    </div>
  )
}
export function Transactions({ calendar = false }) {
  const { s, m, open } = useApp()
  const [grid, toggle] = useState(calendar && window.innerWidth > 760),
    [cat, setCat] = useState(''),
    [cur, setCur] = useState(''),
    [kind, setKind] = useState(''),
    [status, setStatus] = useState(''),
    [sort, order] = useState(calendar ? 'asc' : 'desc'),
    [search, query] = useState(''),
    [account, filter] = useState(''),
    [scope, setScope] = useState(0)
  const rows = scope
    ? s.txs
    : schedule(s, m + '-31').filter((t) => (calendar ? month(t.date) : budgetMonth(t)) === m)
  const items = rows
    .filter(
      (t) =>
        (!kind || t.kind === kind) &&
        (!cur || currency(s, t) === cur) &&
        (!cat || t.cat === cat) &&
        (!account || [t.account, t.to].includes(account)) &&
        (!status || t.paid === (status === 'paid')) &&
        (t.title + ' ' + (t.note || '')).toLowerCase().includes(search.toLowerCase()),
    )
    .sort((a, b) =>
      sort === 'asc'
        ? byDate(a, b)
        : sort === 'desc'
          ? byDate(b, a)
          : sort === 'high'
            ? value(s, b) - value(s, a)
            : value(s, a) - value(s, b),
    )
  const { after } = forecast(s, m, false)
  const offset = (new Date(m + '-01T12:00').getDay() + 6) % 7
  const add = (date?: string) => open({ type: 'tx', date, plan: true })
  return (
    <>
      <section className="panel stack">
        <div className="row wrap">
          {calendar ? (
            <Tabs items={['Місяць', 'Список']} active={grid ? 0 : 1} on={(i) => toggle(!i)} />
          ) : (
            <Tabs items={['Бюджет місяця', 'Усі записи']} active={scope} on={setScope} />
          )}
          <Add run={() => add()}>Запланувати</Add>
        </div>
        <div className="filters">
          {!calendar && (
            <label className="search">
              <Search />
              <input
                aria-label="Пошук"
                placeholder="Пошук транзакцій"
                value={search}
                onChange={(e) => query(e.target.value)}
              />
            </label>
          )}
          <select aria-label="Тип" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="">Усі типи</option>
            {Object.entries(kinds).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <select aria-label="Валюта" value={cur} onChange={(e) => setCur(e.target.value)}>
            <option value="">Усі валюти</option>
            <option>EUR</option>
            <option>UAH</option>
          </select>
          <select aria-label="Статус" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Усі статуси</option>
            <option value="paid">Виконано</option>
            <option value="plan">Заплановано</option>
          </select>
          {!calendar && (
            <>
              <select aria-label="Категорія" value={cat} onChange={(e) => setCat(e.target.value)}>
                <option value="">Усі категорії</option>
                {s.cats.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.title}
                  </option>
                ))}
              </select>
              <select aria-label="Рахунок" value={account} onChange={(e) => filter(e.target.value)}>
                <option value="">Усі рахунки</option>
                {s.accounts.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.title}
                  </option>
                ))}
              </select>
            </>
          )}
          {!grid && (
            <select aria-label="Сортування" value={sort} onChange={(e) => order(e.target.value)}>
              <option value="desc">Спочатку нові</option>
              <option value="asc">Спочатку давні</option>
              <option value="high">Від більшої суми</option>
              <option value="low">Від меншої суми</option>
            </select>
          )}
        </div>
        {calendar && (
          <>
            <div className="key">
              <span className="green">● Доходи</span>
              <span className="red">● Витрати</span>
              <span className="amber">● Борги</span>
              <span>● Виконано</span>
              <span>≈ Орієнтовна дата</span>
            </div>
            <p className="hint">
              Залишок у валюті операції після кожної події, без розподілу лімітів. Червоний залишок
              означає нестачу коштів. Виберіть подію, щоб змінити дату чи підтвердити оплату.
            </p>
          </>
        )}
      </section>
      {grid ? (
        <div className="calendarWrap">
          <section className="calendar">
            {['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'].map((x) => (
              <b key={x}>{x}</b>
            ))}
            {Array.from({ length: Math.ceil((offset + last(m)) / 7) * 7 }, (_, i) => {
              const day = i - offset + 1,
                date = m + '-' + pad(day)
              if (day < 1 || day > last(m)) return <div key={i} />
              return (
                <div key={i} className="day">
                  <button className="row" onClick={() => add(date)}>
                    {day}
                    <Plus />
                  </button>
                  {items
                    .filter((t) => t.date === date)
                    .map((t) => {
                      const a = after.get(t.id)
                      return (
                        <button
                          key={t.id}
                          className={'event ' + (t.paid ? 'done' : t.kind)}
                          onClick={() => open({ type: 'tx', item: t })}
                        >
                          {t.estimate ? '≈ ' : ''}
                          {t.title}
                          <b>{amountLabel(s, t)}</b>
                          <small className={a && a.local < 0 ? 'red' : ''}>
                            {a ? '→ ' + cash(a.local, currency(s, t)) : 'Поза прогнозом'}
                          </small>
                        </button>
                      )
                    })}
                </div>
              )
            })}
          </section>
        </div>
      ) : (
        <section className="panel">
          <div className="row">
            <h2>{calendar ? 'Події місяця' : 'Операції'}</h2>
            <span className="pill">{items.length}</span>
          </div>
          <div className={calendar ? 'rows calendarList' : 'rows'}>
            {items.length ? (
              items.map((t) => <TxRow key={t.id} t={t} after={calendar ? after.get(t.id) : undefined} />)
            ) : (
              <Empty />
            )}
          </div>
        </section>
      )}
    </>
  )
}
function BudgetGroup({ b }: { b: Block }) {
  const { s, open } = useApp()
  const rows = limits(s, b)
  return (
    <section className="panel stack">
      <div className="row wrap">
        <h2>{b.type === 'month' ? monthName(month(b.from)) : fmt(b.from) + ' – ' + fmt(b.until)}</h2>
        {rows.length < s.cats.length && (
          <Add run={() => open({ type: 'limit', item: b })}>Додати ліміт</Add>
        )}
      </div>
      <div className="row">
        <span className="muted">Загальний ліміт</span>
        <b>{cash(total(rows, (r) => r.max))}</b>
      </div>
      {rows.length ? (
        rows.map((r) => (
          <div key={r.id} className="limit">
            <div className="row">
              <strong>{r.title}</strong>
              <span className="flex items-center gap-2">
                <b>
                  {cash(r.spent)} <span className="muted">/ {cash(r.max)}</span>
                </b>
                <Edit run={() => open({ type: 'limit', item: b, cat: r.id })} />
              </span>
            </div>
            <Bar p={r.rest < 0 ? 101 : r.percent} />
            <div className={'row ' + (r.rest < 0 ? 'red' : r.percent >= 80 ? 'amber' : 'muted')}>
              <span>{r.rest < 0 ? 'Перевищення ' + cash(-r.rest) : 'Доступно ' + cash(r.rest)}</span>
              <span>
                {r.percent >= 80 && r.rest >= 0 ? 'Увага · ' : ''}
                {r.max || !r.spent ? r.percent + '%' : 'Ліміт 0 €'}
              </span>
            </div>
          </div>
        ))
      ) : (
        <Empty>Додайте ліміти на цей період</Empty>
      )}
    </section>
  )
}
export function Budget() {
  const { s, m } = useApp(),
    [mode, set] = useState(0),
    [week, pick] = useState(0)
  const b = monthly(s, m)
  const start = new Date(m + '-01T12:00')
  start.setDate(1 - ((start.getDay() + 6) % 7))
  const weeks: Block[] = []
  while (iso(start) <= b.until) {
    const from = iso(start)
    start.setDate(start.getDate() + 6)
    weeks.push(
      s.blocks.find((b) => b.type === 'week' && b.from === from) || {
        type: 'week',
        from,
        until: iso(start),
        limits: {},
      },
    )
    start.setDate(start.getDate() + 1)
  }
  const blocks: Block[] = [1, 15].map(
    (i) =>
      s.blocks.find((b) => b.type === 'period' && b.from === m + '-' + pad(i)) || {
        type: 'period',
        from: m + '-' + pad(i),
        until: i === 1 ? m + '-14' : b.until,
        limits: {},
      },
  )
  return (
    <>
      <section className="panel stack">
        <div className="row wrap">
          <Tabs items={['Місяць', 'Тиждень', 'Періоди']} active={mode} on={set} />
          {mode === 1 && (
            <select aria-label="Тиждень" value={week} onChange={(e) => pick(+e.target.value)}>
              {weeks.map((w, i) => (
                <option key={i} value={i}>
                  {fmt(w.from)} – {fmt(w.until)}
                </option>
              ))}
            </select>
          )}
        </div>
        <p className="hint">
          Ліміти враховують виконані витрати. Для боргових платежів у бюджеті враховуються лише списання
          в EUR. Тижневі та додаткові періоди контролюються окремо.
        </p>
      </section>
      {mode === 2 ? (
        <div className="pair">
          {blocks.map((b) => (
            <BudgetGroup key={b.from} b={b} />
          ))}
        </div>
      ) : (
        <BudgetGroup b={mode === 1 ? weeks[week] || weeks[0] : b} />
      )}
    </>
  )
}
function Switch({ value, label, on }: { value: boolean; label: string; on: (v: boolean) => void }) {
  return (
    <button role="switch" aria-checked={value} className="switch" onClick={() => on(!value)}>
      <i />
      {label}
    </button>
  )
}
export function Debts() {
  const { s, save, open } = useApp()
  const all = schedule(s, '9999-12-31')
  const five = s.debts.find((d) => d.id === 'm5' && d.status === 'plan')
  return (
    <>
      <section className="panel stack">
        <div className="row wrap">
          <div>
            <p className="muted">Відомий залишок боргів</p>
            <div className="big">{cash(debtTotal(s))}</div>
          </div>
          <Add run={() => open({ type: 'debt' })}>Додати борг</Add>
        </div>
        {five && (
          <Switch
            value={s.includeLoan}
            label="Включити розстрочку №5 у прогноз"
            on={(v) => save({ ...s, includeLoan: v })}
          />
        )}
        <p className="hint">
          Невідомі залишки та заплановані кредити не входять до загальної суми. Відкрийте борг для
          перегляду графіка й історії.
        </p>
      </section>
      <div className="pair">
        {s.debts.map((d) => {
          const q = debtInfo(s, d),
            due = all.find((t) => !t.paid && t.debt === d.id && t.kind === 'debt')
          return (
            <button
              key={d.id}
              className="panel stack debtCard"
              onClick={() => open({ type: 'detail', item: d })}
            >
              <div className="row">
                <div>
                  <h2>{d.title}</h2>
                  <small>{d.who}</small>
                </div>
                <ChevronRight />
              </div>
              <div className="row">
                <b>{q.left === undefined ? 'Залишок невідомий' : cash(q.left, d.currency)}</b>
                <span
                  className={
                    'pill ' + (q.closed ? 'green' : d.status === 'late' || d.id === 'zeit' ? 'red' : '')
                  }
                >
                  {q.closed ? 'Погашений' : d.id === 'zeit' ? 'Терміново' : states[d.status]}
                </span>
              </div>
              {q.progress !== undefined && (
                <>
                  <Bar p={q.progress} color="var(--green)" />
                  <small>Погашено {q.progress}%</small>
                </>
              )}
              {due && (
                <div className="row muted">
                  <span>Платіж {fmt(due.date)}</span>
                  <span>{cash(due.amount, d.currency)}</span>
                </div>
              )}
            </button>
          )
        })}
      </div>
    </>
  )
}
export function Goals() {
  const { s, open } = useApp()
  return (
    <>
      <div className="row">
        <span className="muted">{s.goals.length} цілей</span>
        <Add run={() => open({ type: 'goal' })}>Додати ціль</Add>
      </div>
      <div className="pair">
        {s.goals.map((g) => {
          const p = g.done ? 100 : g.target ? Math.min(100, pct(g.current, g.target)) : 0
          return (
            <section className="panel stack" key={g.id}>
              <div className="row">
                <span className="statIcon mint">{p === 100 ? <Check /> : <Target />}</span>
                <Edit run={() => open({ type: 'goal', item: g })} />
              </div>
              <h2>{g.title}</h2>
              <p className="muted">{g.note}</p>
              <Bar p={p} color="var(--green)" />
              <div className="row">
                <span>
                  {g.target ? cash(g.current) + ' / ' + cash(g.target) : p ? 'Виконано' : 'У процесі'}
                </span>
                <b className="green">{p}%</b>
              </div>
              {g.until && <small>До {fmt(g.until, { dateStyle: 'long' })}</small>}
            </section>
          )
        })}
      </div>
    </>
  )
}
function Chart({
  title,
  data,
  bars = false,
}: {
  title: string
  data: Record<string, string | number>[]
  bars?: boolean
}) {
  const C = bars ? BarChart : AreaChart
  return (
    <section className="panel stack">
      <h2>{title}</h2>
      <div className="smallPlot">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <C data={data}>
            <CartesianGrid stroke="#29292e" vertical={false} />
            <XAxis {...axis} dataKey="x" />
            <YAxis {...axis} width={47} />
            <Tooltip
              contentStyle={tip}
              cursor={{ fill: '#ffffff08' }}
              formatter={(v) => cash(Math.round(+v! * 100))}
            />
            {Object.keys(data[0] || {})
              .slice(1)
              .map((name, i) =>
                bars ? (
                  <Column
                    key={name}
                    dataKey={name}
                    fill={i ? '#f87171' : colors[0]}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={34}
                  />
                ) : (
                  <Area
                    key={name}
                    dataKey={name}
                    stroke={colors[i]}
                    fill={colors[i]}
                    fillOpacity={0.13}
                    strokeWidth={2}
                  />
                ),
              )}
          </C>
        </ResponsiveContainer>
      </div>
      {bars && (
        <div className="key">
          <span className="green">● Доходи</span>
          <span className="red">● Витрати</span>
        </div>
      )}
    </section>
  )
}
export function Analytics() {
  const { s, m } = useApp()
  const [loan, toggle] = useState(s.includeLoan),
    [gift, choose] = useState(0),
    [job, setJob] = useState(''),
    [kind, set] = useState(false)
  const sim = scenario(s, gift, Math.round(Number(job) * 100), kind, loan, shift(m, 2))
  const periods = Array.from({ length: 6 }, (_, i) => shift(m, i - 3)),
    trend = periods.map((k) => {
      const end = k + '-31',
        q = summary(s, k),
        txs = s.txs.filter((t) => t.paid && t.date <= end)
      return {
        x: fmt(k, { month: 'short' }),
        in: q.income,
        out: q.expenses,
        bal: (balance(s, 'EUR', txs) + eur(s, balance(s, 'UAH', txs), 'UAH')) / 100,
        debt: debtTotal({ ...s, txs }) / 100,
      }
    })
  const result = [m, shift(m, 1), shift(m, 2)].map((k) => ({ k, v: forecast(sim, k).end }))
  return (
    <>
      <section className="panel stack">
        <h2>Симулятор сценаріїв</h2>
        <div className="toolbar">
          {s.debts.some((d) => d.id === 'm5') && (
            <Switch label={s.debts.find((d) => d.id === 'm5')!.title} value={loan} on={toggle} />
          )}
          {s.txs.some((t) => t.id === 'kind') && (
            <Switch
              label={s.txs.find((t) => t.id === 'kind')!.title + ' із лютого'}
              value={kind}
              on={set}
            />
          )}
        </div>
        <div className="fields">
          <label>
            Подарунок
            <select value={gift} onChange={(e) => choose(+e.target.value)}>
              <option value={0}>Без подарунків</option>
              <option value={500000}>5 000 ₴</option>
              <option value={1000000}>10 000 ₴</option>
            </select>
          </label>
          <label>
            Дохід від роботи 15-го щомісяця, €
            <input
              value={job}
              placeholder="0"
              onChange={(e) =>
                setJob(Math.max(0, +e.target.value) === +e.target.value ? e.target.value : '')
              }
              type="number"
              step=".01"
              min="0"
            />
          </label>
        </div>
        <div className="results">
          {result.map((r) => (
            <div key={r.k}>
              <small>{monthName(r.k)}</small>
              <b className={r.v < 0 ? 'red' : 'green'}>{cash(r.v)}</b>
            </div>
          ))}
        </div>
        <p className="hint">
          Прогноз на кінець місяця за внесеними подіями й лімітами. Зміни симулятора не записуються на
          рахунки.
        </p>
      </section>
      <div className="split">
        <ForecastChart data={sim} />
        <Structure />
      </div>
      <div className="pair">
        <Chart
          title="Доходи та витрати, €"
          bars
          data={trend.map((t) => ({ x: t.x, Доходи: t.in / 100, Витрати: t.out / 100 }))}
        />
        <Chart title="Фактичний баланс, €" data={trend.map((t) => ({ x: t.x, Баланс: t.bal }))} />
        <Chart title="Відомий залишок боргів, €" data={trend.map((t) => ({ x: t.x, Борг: t.debt }))} />
        <section className="panel stack">
          <h2>Використання бюджету</h2>
          {summary(s, m)
            .budget.filter((r) => r.max || r.spent)
            .map((r) => (
              <div key={r.id}>
                <div className="row mb-2">
                  <span>{r.title}</span>
                  <span>{r.percent}%</span>
                </div>
                <Bar p={r.percent} />
              </div>
            ))}
        </section>
      </div>
    </>
  )
}
function download(name: string, data: string, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type })),
    a = document.createElement('a')
  a.href = url
  a.download = 'solvia-' + today() + '.' + name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 500)
}
function csv(s: State) {
  const rows = [
    ['Дата', 'Назва', 'Тип', 'Сума', 'Валюта', 'Рахунок', 'Куди', 'Категорія', 'Статус', 'Опис'],
    ...s.txs
      .slice()
      .sort(byDate)
      .map((t) => [
        t.date,
        t.title,
        kinds[t.kind],
        (t.amount / 100).toFixed(2).replace('.', ','),
        currency(s, t),
        s.accounts.find((a) => a.id === t.account)!.title,
        s.accounts.find((a) => a.id === t.to)?.title || '',
        s.cats.find((c) => c.id === t.cat)!.title,
        t.paid ? 'Виконано' : 'Заплановано',
        t.note || '',
      ]),
  ]
  download(
    'csv',
    '\ufeff' +
      rows
        .map((row) =>
          row
            .map(
              (field) =>
                '"' + (/^[=+@\-\t\r]/.test(field) ? "'" : '') + field.replaceAll('"', '""') + '"',
            )
            .join(';'),
        )
        .join('\r\n'),
    'text/csv;charset=utf-8',
  )
}
export function Preferences() {
  const { s, open, save, notice } = useApp()
  const file = useRef<HTMLInputElement>(null)
  const [copy, setCopy] = useState(localStorage.getItem('solvia.backup'))
  function confirm(message: string, action: () => void) {
    open({ type: 'confirm', message, action })
  }
  function restore(raw: string) {
    try {
      const data = schema.parse(JSON.parse(raw))
      confirm('Замінити поточні дані даними з копії?', () => save(data, 'Дані відновлено'))
    } catch {
      notice('Файл пошкоджений або має інший формат')
    }
  }
  return (
    <>
      <div className="pair">
        <section className="panel stack">
          <div className="row">
            <h2>Курс валют</h2>
            <Edit run={() => open({ type: 'rate' })} />
          </div>
          <b>
            1 EUR ={' '}
            {s.fx.toLocaleString('uk-UA', { minimumFractionDigits: 2, maximumFractionDigits: 4 })} UAH
          </b>
          <small>
            {s.manual ? 'Ручний курс' : 'monobank · купівля EUR'}
            {!s.manual && s.asOf ? ' · ' + new Date(s.asOf).toLocaleString('uk-UA') : ''}
          </small>
          <div className="row">
            <h2>Рахунки</h2>
            <Add run={() => open({ type: 'account' })}>Додати</Add>
          </div>
          {s.accounts.map((a) => (
            <div key={a.id} className="row">
              <span>
                {a.title}
                <small>
                  {cash(
                    a.opening +
                      total(
                        s.txs.filter((t) => t.paid),
                        (t) => impact(s, t, a.id),
                      ),
                    a.currency,
                  )}
                </small>
              </span>
              <Edit run={() => open({ type: 'account', item: a })} />
            </div>
          ))}
          <div className="row">
            <h2>Регулярні платежі</h2>
            <Add run={() => open({ type: 'tx', plan: true })}>Додати</Add>
          </div>
          <p className="hint">
            Вкажіть кількість місяців повтору у формі транзакції. Кредитні графіки налаштовуються в
            розділі боргів.
          </p>
          {s.txs
            .filter((t) => t.repeat)
            .map((t) => (
              <TxRow key={t.id} t={t} short />
            ))}
        </section>
        <section className="panel stack">
          <div className="row">
            <h2>Категорії</h2>
            <Add run={() => open({ type: 'cat' })}>Додати</Add>
          </div>
          <div className="categories">
            {s.cats.map((c) => (
              <button className="btn" key={c.id} onClick={() => open({ type: 'cat', item: c })}>
                {c.title}
                <ChevronRight />
              </button>
            ))}
          </div>
        </section>
      </div>
      <section className="panel stack">
        <h2>Дані та резервні копії</h2>
        <p className="hint">
          Дані зберігаються лише в цьому браузері. Завантажте JSON для перенесення на інший пристрій. CSV
          містить збережені операції без автоматичних повторень.
        </p>
        <div className="toolbar">
          <button
            className="btn"
            onClick={() => download('json', JSON.stringify(s, null, 2), 'application/json')}
          >
            <Download />
            Експорт JSON
          </button>
          <button className="btn" onClick={() => file.current?.click()}>
            <Upload />
            Імпорт JSON
          </button>
          <input
            hidden
            ref={file}
            type="file"
            accept=".json,application/json"
            onChange={async (e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) restore(await f.text())
            }}
          />
          <button className="btn" onClick={() => csv(s)}>
            <Download />
            Транзакції CSV
          </button>
        </div>
        <div className="toolbar">
          <button
            className="btn"
            onClick={() => {
              const backup = () => {
                try {
                  localStorage.setItem('solvia.backup', JSON.stringify(s))
                  setCopy(JSON.stringify(s))
                  notice('Копію створено')
                } catch {
                  notice('Недостатньо пам’яті')
                }
              }
              if (copy) confirm('Перезаписати локальну копію?', backup)
              else backup()
            }}
          >
            <ShieldCheck />
            Створити локальну копію
          </button>
          {copy && (
            <button className="btn" onClick={() => restore(copy)}>
              Відновити копію
            </button>
          )}
        </div>
        <div className="toolbar">
          <button
            className="btn danger"
            onClick={() =>
              confirm(
                'Видалити всі фінансові дані та локальну резервну копію? Залишаться стандартні порожні рахунки й категорії.',
                () => {
                  localStorage.removeItem('solvia.backup')
                  localStorage.removeItem('solvia.unreadable')
                  setCopy(null)
                  save(seed())
                },
              )
            }
          >
            Видалити дані
          </button>
        </div>
      </section>
    </>
  )
}
