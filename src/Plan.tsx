import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { CalendarCheck, ChevronDown, ArrowRight, Gift } from 'lucide-react'
import {
  cash,
  days,
  fmt,
  monthName,
  month,
  shift,
  today,
  total,
  type State,
  type Currency,
} from './model'
import {
  payBill,
  pendingBills,
  balance,
  currency,
  debtInfo,
  debtTotal,
  equivalent,
  forecast,
} from './finance'
import { activate, months, period, simulate, timeline, type LoanInput, type Scenario } from './planning'
import { Bar, Modal, useApp } from './ui'
import { axis, tip } from './Dashboard'

const amount = (n: number) => <span className={n < 0 ? 'red' : ''}>{cash(n)}</span>
const fullDate = (s: string) => fmt(s, { day: 'numeric', month: 'long', year: 'numeric' })
function Figures({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="figures">
      {items.map(([name, v]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  )
}
export function Equivalents() {
  const { s, save } = useApp()
  const c = s.display || 'EUR'
  return (
    <div className="row wrap eq">
      <span>
        Активи <b>{cash(equivalent(s, balance(s, 'EUR'), balance(s, 'UAH'), c), c)}</b>
      </span>
      <span>
        Борги <b>{cash(debtTotal(s, c), c)}</b>
      </span>
      <select
        aria-label="Валюта еквівалента"
        value={c}
        onChange={(e) => save({ ...s, display: e.target.value as Currency })}
      >
        <option>EUR</option>
        <option>UAH</option>
      </select>
    </div>
  )
}
export function PendingGift() {
  const { s, save } = useApp()
  const [show, set] = useState(false)
  const g = s.expectedGift
  if (!g) return null
  const cur = s.accounts.find((a) => a.id === g.account)?.currency || 'UAH'
  return (
    <>
      <div className="row wrap giftLine">
        <div className="flex items-center gap-3">
          <span className="statIcon violet">
            <Gift />
          </span>
          <div>
            <strong>{g.title}</strong>
            <small>
              Очікується · дата невідома · {cash(g.min, cur, true)} – {cash(g.max, cur, true)}
            </small>
          </div>
        </div>
        <button className="btn" onClick={() => set(true)}>
          Підтвердити отримання
        </button>
      </div>
      {show && (
        <Modal title="Отримання подарунка" dismiss={() => set(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const f = new FormData(e.currentTarget)
              const date = String(f.get('date')),
                sum = Math.round(Number(f.get('sum')) * 100)
              if (!date || !sum || date > today() || s.txs.some((t) => t.id === g.id)) return
              save({
                ...s,
                expectedGift: undefined,
                txs: [
                  ...s.txs,
                  {
                    id: g.id,
                    title: g.title,
                    amount: sum,
                    date,
                    account: g.account,
                    cat: g.cat,
                    kind: 'income',
                    gift: true,
                    paid: true,
                  },
                ],
              })
              set(false)
            }}
          >
            <p className="hint">
              Фактичне зарахування на {s.accounts.find((a) => a.id === g.account)?.title}. До
              підтвердження баланс не змінюється.
            </p>
            <label>
              Отримано, {cur}
              <input type="number" step=".01" name="sum" min=".01" required />
            </label>
            <label>
              Дата отримання
              <input type="date" name="date" max={today()} required />
            </label>
            <button className="primary">Зарахувати</button>
          </form>
        </Modal>
      )}
    </>
  )
}
export function UndatedBills() {
  const { s, m, save, notice } = useApp()
  const [selected, select] = useState('')
  const bills = pendingBills(s, m)
  if (!bills.length) return null
  const active = bills.find((b) => b.id === selected)
  const net = balance(s, 'EUR') - total(bills, (b) => b.amount)
  const zeit = s.debts.find((d) => d.id === 'zeit' && d.status !== 'plan')
  const due = zeit && debtInfo(s, zeit).left
  return (
    <section className="panel stack">
      <h2>Платежі без дати · {monthName(m)}</h2>
      {bills.map((b) => (
        <div key={b.id} className="row wrap">
          <span>
            <strong>
              {b.title} · {cash(b.amount)}
            </strong>
            <small>Щомісяця · не сплачено</small>
          </span>
          <button className="btn" onClick={() => select(b.id)}>
            Підтвердити оплату
          </button>
        </div>
      ))}
      <small>Суму враховано в прогнозі як резерв. Фактичний баланс зміниться після оплати.</small>
      {m === month(today()) && (
        <p className="hint">
          З поточного балансу EUR після оплати залишиться {cash(net)}.
          {!!due && (
            <>
              {' '}
              Після додаткової оплати {zeit!.title} власними коштами — {cash(net - due)}.
            </>
          )}
        </p>
      )}
      {active && (
        <Modal title={active.title} dismiss={() => select('')}>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              try {
                save(payBill(s, m, active.id, String(new FormData(e.currentTarget).get('date'))))
                select('')
              } catch (e) {
                notice((e as Error).message)
              }
            }}
          >
            <p>
              {monthName(m)} · {cash(active.amount)} ·{' '}
              {s.accounts.find((a) => a.id === active.account)?.title}
            </p>
            <label>
              Фактична дата оплати
              <input type="date" name="date" required max={today()} />
            </label>
            <button className="primary">Підтвердити списання</button>
          </form>
        </Modal>
      )}
    </section>
  )
}
export function CashPanel() {
  const { s, m } = useApp()
  const p = period(s, m)
  const next = (t: typeof p.income) =>
    t
      ? t.title + ' · ' + (t.estimate ? '≈ ' : '') + fmt(t.date) + ' · ' + cash(t.amount, currency(s, t))
      : 'Не заплановано'
  const miss = p.q.all.find(
    (t) => !t.paid && month(t.date) === m && (p.flow.after.get(t.id)?.account ?? 0) < 0,
  )
  return (
    <>
      <UndatedBills />
      <section className="panel stack">
        <Equivalents />
        <Figures
          items={[
            ['Доступно після резерву', amount(p.available)],
            ['Резерв за планом', cash(p.reserve)],
            ['Обов’язкові платежі', cash(p.mandatorySum)],
            ['До наступного доходу', amount(Math.max(0, p.budgetToIncome))],
            ['Зарезервовано на платежі', cash(p.committed)],
            [
              'Дефіцит до виплати',
              <span className={p.budgetToIncome < 0 ? 'red' : ''}>
                {cash(Math.max(0, -p.budgetToIncome))}
              </span>,
            ],
          ]}
        />
        <div className="row wrap">
          <span>Наступна виплата</span>
          <strong>{next(p.income)}</strong>
        </div>
        <div className="row wrap">
          <span>Наступний платіж</span>
          <strong>{next(p.payment)}</strong>
        </div>
        {miss && (
          <p className="warning">
            {fmt(miss.date)} · {s.accounts.find((a) => a.id === miss.account)?.title} · бракує{' '}
            {cash(-p.flow.after.get(miss.id)!.account, currency(s, miss))}. Кошти між рахунками не
            переказуються автоматично.
          </p>
        )}
        <PendingGift />
      </section>
    </>
  )
}

export function Contracts() {
  const { s } = useApp()
  const mono = s.debts.filter((d) => d.lender === 'mono' && d.status !== 'plan')
  if (!mono.length) return null
  const sum = (f: (d: (typeof mono)[number]) => number) => cash(total(mono, f), 'UAH')
  return (
    <section className="panel stack">
      <div className="row wrap">
        <h2>Monobank · договорів {mono.length}</h2>
        <Link to="/plan" className="jump">
          План на рік <ArrowRight />
        </Link>
      </div>
      <Figures
        items={[
          ['Отримано', sum((d) => d.initial || 0)],
          ['Комісії', sum((d) => d.fee || 0)],
          ['Вартість договорів', sum((d) => d.cost || 0)],
          ['Сплачено', sum((d) => debtInfo(s, d).settled)],
          ['Залишок платежів', sum((d) => debtInfo(s, d).left || 0)],
          ['Еквівалент залишку', cash(Math.round(total(mono, (d) => debtInfo(s, d).left || 0) / s.fx))],
        ]}
      />
      <small>
        Залишок за графіком може відрізнятися від суми дострокового закриття. Точну суму вкажіть за
        даними кредитора.
      </small>
    </section>
  )
}
export function DebtTimeline({ data }: { data?: State }) {
  const { s: current, open } = useApp(),
    s = data || current
  const { items, open: unpaid, finish, free } = timeline(s)
  const dataPoints = months.map((m) => ({
    x: fmt(m, { month: 'short' }),
    Борг: period(s, m).debt.left / 100,
  }))
  if (!items.length) return null
  return (
    <section className="panel stack">
      <div className="row wrap">
        <h2>Вихід із боргів</h2>
        <span className="pill green">
          <CalendarCheck />{' '}
          {finish
            ? 'Прогноз · ' + fullDate(finish)
            : unpaid.length
              ? 'Графік неповний'
              : 'Борги закрито'}
        </span>
      </div>
      {free && (
        <p className="hint">
          Перший місяць без поточних кредитних платежів — {monthName(free).toLowerCase()}.
        </p>
      )}
      <div className="smallPlot">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={dataPoints} margin={{ right: 15, top: 8 }}>
            <CartesianGrid vertical={false} stroke="#29292e" strokeDasharray="3 4" />
            <XAxis {...axis} dataKey="x" />
            <YAxis {...axis} width={55} tickFormatter={(v) => v + ' €'} />
            <Tooltip contentStyle={tip} formatter={(v) => cash(Math.round(Number(v) * 100))} />
            <Area
              type="monotone"
              dataKey="Борг"
              dot={{ r: 3, fill: '#34d399' }}
              stroke="#34d399"
              strokeWidth={2}
              fill="#34d399"
              fillOpacity={0.11}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <div className="pair">
        {items.map(({ d, q, due, final, days: left }) => (
          <button key={d.id} className="milestone" onClick={() => open({ type: 'detail', item: d })}>
            <div className="row">
              <strong>{d.title}</strong>
              <small>
                {q.closed
                  ? 'Погашено'
                  : final
                    ? (final.estimate ? '≈ ' : '') + fmt(final.date)
                    : 'Немає дати'}
              </small>
            </div>
            <Bar p={q.progress || 0} color="var(--green)" />
            <div className="row">
              <small>
                Сплачено {cash(q.settled, d.currency)} · {q.progress ?? '—'}%
              </small>
              <b>{q.left === undefined ? '—' : cash(q.left, d.currency)}</b>
            </div>
            {!q.closed && (
              <small>
                Платежів залишилося · {due.length}
                {left !== undefined
                  ? ' · ' + (left < 0 ? 'прострочено на ' + -left : 'до закриття ' + left) + ' дн.'
                  : ''}
              </small>
            )}
          </button>
        ))}
      </div>
    </section>
  )
}
export function AnnualPlan() {
  const { s, m, setMonth } = useApp()
  const plan = months.map((key) => period(s, key))
  const sums = (fn: (r: (typeof plan)[number]) => number) => cash(total(plan, fn))
  return (
    <>
      <section className="panel stack">
        <div className="row wrap">
          <h2>2027 рік</h2>
          <Link className="jump" to="/analytics">
            Сценарії <ArrowRight />
          </Link>
        </div>
        <Figures
          items={[
            ['Очікувані доходи', sums((r) => r.q.expected)],
            ['Кредитні виплати', sums((r) => r.repayments)],
            ['Прогноз на 31 грудня', amount(plan.at(-1)!.flow.end)],
          ]}
        />
        <p className="hint">
          У таблиці показано рух коштів за датами. Виплату наприкінці місяця віднесено до бюджету
          наступного. Розгорніть місяць для звірки.
        </p>
      </section>
      <section className="panel yearTable">
        <div className="monthRow muted">
          <span>Місяць</span>
          <span>Дохід</span>
          <span>Monobank</span>
          <span>Борг</span>
          <span>Прогноз</span>
          <span />
        </div>
        {plan.map((p) => (
          <details key={p.m} open={m === p.m}>
            <summary className="monthRow">
              <strong>{monthName(p.m).split(' ')[0]}</strong>
              <span>{cash(p.q.expected)}</span>
              <span>{cash(p.mono, 'UAH')}</span>
              <span>{cash(p.debt.left)}</span>
              {amount(p.flow.end)}
              <ChevronDown />
            </summary>
            <div className="expandedMonth stack">
              <Figures
                items={[
                  ['Баланс на початок', amount(p.flow.opening)],
                  ['Очікувані доходи', cash(p.q.expected)],
                  ['Фактичні доходи', cash(p.q.income)],
                  ['Постійні витрати', cash(p.fixed)],
                  ['Кредитні платежі', cash(p.repayments)],
                  ['Разові витрати й борги', cash(p.once)],
                  ['Бюджет на життя', cash(p.essentials)],
                  ['Резерв', cash(p.reserve)],
                  ['У постійних витратах без дати', cash(p.q.unassigned)],
                  ['Вільно після резерву без наступної виплати', amount(p.budgetEnd - p.reserve)],
                  ['Активні кредити на кінець', p.debt.credits],
                  ['Баланс за фактом', amount(p.flow.actual)],
                  ['Залишок боргу', amount(p.debt.left)],
                  ['Без виплати на наступний місяць', amount(p.budgetEnd)],
                ]}
              />
              <small>
                Уже в початковому прогнозі · {cash(p.priorIncome)}. У кінцевому прогнозі на наступний
                бюджет · {cash(p.futureIncome)}.
              </small>
              <div className="row wrap">
                <span className={p.deficits.length ? 'amber' : 'muted'}>
                  {p.deficits.length
                    ? 'Перший дефіцит ' + fmt(p.deficits[0].date) + ' · мінімум ' + cash(p.min)
                    : 'Без дефіциту'}
                </span>
                <Link to="/calendar" className="jump" onClick={() => setMonth(p.m)}>
                  У календар <ArrowRight />
                </Link>
              </div>
            </div>
          </details>
        ))}
      </section>
      <DebtTimeline />
    </>
  )
}
function ShortfallDays({ dates }: { dates: string[] }) {
  if (!dates.length) return <>Немає</>
  const intervals: string[][] = []
  for (const date of dates) {
    const group = intervals.at(-1)
    if (!group || days(group.at(-1)!, date) > 1) intervals.push([date])
    else group.push(date)
  }
  return (
    <>
      {intervals
        .map((a) => (a.length === 1 ? fmt(a[0]) : Number(a[0].slice(-2)) + '–' + fmt(a.at(-1)!)))
        .join(', ')}
    </>
  )
}
function Num({
  label,
  n,
  on,
  min = 0,
  step = 0.01,
}: {
  label: string
  n?: number
  on: (n: number) => void
  min?: number
  step?: number
}) {
  return (
    <label>
      {label}
      <input
        type="number"
        step={step}
        min={min}
        max={1e9}
        value={n || ''}
        placeholder="0"
        onChange={(e) => on(Math.max(0, Number(e.target.value)))}
      />
    </label>
  )
}
export function Simulator({ children }: { children: (s: State) => ReactNode }) {
  const { s, m, save } = useApp()
  const [kind, setKind] = useState(false),
    [job, setJob] = useState(0),
    [revision, setRev] = useState(false),
    [revised, revise] = useState(s.txs.find((t) => t.id === 'job')?.amount || 0)
  const [gift, choose] = useState(0),
    [custom, setCustom] = useState(0),
    [giftDate, dateGift] = useState('')
  const offer = s.offer
  const [loanMode, mode] = useState(0),
    [confirm, ask] = useState(false),
    [earlyDate, early] = useState(''),
    [quote, price] = useState(0)
  const [loan, update] = useState<LoanInput>({
    issued: '',
    first: '',
    account: s.accounts.find((a) => a.currency === 'UAH')?.id || '',
    amount: offer?.amount || 0,
    months: offer?.months || 3,
    fee: offer?.fee || 0,
    rate: offer?.rate || 0,
    payment: offer ? Math.round((offer.amount + offer.fee) / offer.months) : 0,
  })
  function edit(change: Partial<LoanInput>) {
    const l = { ...loan, ...change }
    if (change.amount !== undefined || change.rate !== undefined || change.months !== undefined)
      l.fee = Math.round((l.amount * l.rate * l.months) / 100)
    if (change.payment === undefined) l.payment = Math.round((l.amount + l.fee) / Math.max(1, l.months))
    update(l)
  }
  const issued = s.debts.some((d) => d.id === 'm5')
  const received = s.txs.some((t) => t.gift && t.paid)
  const x: Scenario = {
    kind,
    job,
    revised: revision ? revised : undefined,
    gift: received ? 0 : gift === -1 ? custom : gift,
    giftDate,
    loan: loanMode && !issued ? loan : undefined,
    early: loanMode === 2 ? { date: earlyDate, amount: quote } : undefined,
  }
  let result: ReturnType<typeof simulate> | undefined,
    err = ''
  try {
    result = simulate(s, x)
  } catch (e) {
    err = (e as Error).message
  }
  const sim = result?.copy || s,
    p = period(sim, m)
  return (
    <>
      <section className="panel stack simulator">
        <div className="row wrap">
          <h2>Симулятор сценаріїв</h2>
          <span className="pill">Без запису на рахунки</span>
        </div>
        <div className="fields">
          <label>
            {s.txs.find((t) => t.id === 'kind')?.title || 'Щомісячна виплата'} із лютого
            <select value={+kind} onChange={(e) => setKind(!!+e.target.value)}>
              <option value="0">Без продовження</option>
              <option value="1">Продовжено</option>
            </select>
          </label>
          <Num
            label="Дохід від роботи 15-го щомісяця, €"
            n={job / 100}
            on={(v) => setJob(Math.round(v * 100))}
          />
          <label>
            {s.txs.find((t) => t.id === 'job')?.title || 'Попередня виплата'}
            <select value={+revision} onChange={(e) => setRev(!!+e.target.value)}>
              <option value="0">Поточні умови</option>
              <option value="1">Перерахунок</option>
            </select>
          </label>
          {revision && (
            <Num label="Нова виплата, €" n={revised / 100} on={(v) => revise(Math.round(v * 100))} />
          )}
          {!received && (
            <label>
              Подарунок
              <select value={gift} onChange={(e) => choose(+e.target.value)}>
                <option value="0">Без подарунків</option>
                {s.expectedGift &&
                  [s.expectedGift.min, s.expectedGift.max].map((n) => (
                    <option key={n} value={n}>
                      {cash(n, 'UAH', true)}
                    </option>
                  ))}
                <option value="-1">Власна сума</option>
              </select>
            </label>
          )}
          {gift === -1 && (
            <Num label="Сума подарунка, ₴" n={custom / 100} on={(v) => setCustom(Math.round(v * 100))} />
          )}
          {gift !== 0 && (
            <label>
              Можлива дата отримання
              <input type="date" value={giftDate} onChange={(e) => dateGift(e.target.value)} />
            </label>
          )}
        </div>
        {offer && !issued && (
          <>
            <h3>Потенційна розстрочка №5</h3>
            <div className="fields">
              <label>
                Кредитний сценарій
                <select value={loanMode} onChange={(e) => mode(+e.target.value)}>
                  <option value="0">Без нової розстрочки</option>
                  <option value="1">З новою розстрочкою</option>
                  <option value="2">Дострокове закриття</option>
                </select>
              </label>
              <p className="hint">
                {cash(offer.amount, 'UAH')} на {offer.months} міс. · {offer.rate.toLocaleString('uk-UA')}
                % за місяць. Дати невідомі до оформлення.
              </p>
            </div>
            {!!loanMode && (
              <>
                <div className="fields">
                  <label>
                    Дата оформлення
                    <input
                      type="date"
                      value={loan.issued}
                      onChange={(e) => edit({ issued: e.target.value })}
                    />
                  </label>
                  <label>
                    Перший платіж
                    <input
                      type="date"
                      value={loan.first}
                      min={loan.issued}
                      onChange={(e) => edit({ first: e.target.value })}
                    />
                  </label>
                  <Num
                    label="Сума, ₴"
                    n={loan.amount / 100}
                    on={(v) => edit({ amount: Math.round(v * 100) })}
                  />
                  <Num
                    label="Місяців"
                    n={loan.months}
                    step={1}
                    min={1}
                    on={(v) => edit({ months: Math.min(600, Math.floor(v)) })}
                  />
                  <Num label="Комісія за місяць, %" n={loan.rate} on={(v) => edit({ rate: v })} />
                  <Num
                    label="Комісія за весь строк, ₴"
                    n={loan.fee / 100}
                    on={(v) => edit({ fee: Math.round(v * 100) })}
                  />
                  <Num
                    label="Щомісячний платіж, ₴"
                    n={loan.payment / 100}
                    on={(v) => edit({ payment: Math.round(v * 100) })}
                  />
                  <label>
                    Рахунок
                    <select value={loan.account} onChange={(e) => edit({ account: e.target.value })}>
                      {s.accounts
                        .filter((a) => a.currency === 'UAH')
                        .map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.title}
                          </option>
                        ))}
                    </select>
                  </label>
                  {loanMode === 2 && (
                    <>
                      <label>
                        Дата закриття
                        <input type="date" value={earlyDate} onChange={(e) => early(e.target.value)} />
                      </label>
                      <Num
                        label="Сума закриття за даними банку, ₴"
                        n={quote / 100}
                        on={(v) => price(Math.round(v * 100))}
                      />
                    </>
                  )}
                </div>
                <div className="row wrap">
                  <span>Повна вартість · {cash(loan.amount + loan.fee, 'UAH')}</span>
                  {loanMode === 1 && (
                    <button
                      className="btn"
                      disabled={!!err || loan.issued > today()}
                      onClick={() => ask(true)}
                    >
                      Оформлено в банку
                    </button>
                  )}
                </div>
                {loan.issued > today() && (
                  <small>Підтвердження доступне з фактичної дати оформлення.</small>
                )}
              </>
            )}
          </>
        )}
        {err ? (
          <p className="warning">{err}</p>
        ) : (
          <>
            <h3>{monthName(m)} · сценарій</h3>
            <Figures
              items={[
                ['Дохід за бюджетом', cash(p.q.expected)],
                ['Витрати з урахуванням сплаченого', cash(p.q.expectedOut)],
                [
                  'Майбутні платежі й бюджет на життя',
                  cash(p.mandatorySum + total(p.q.groups, (g) => g.extra)),
                ],
                ['Мінімальний баланс', amount(p.min)],
                ['Дні дефіциту', <ShortfallDays dates={p.deficits.map((d) => d.date)} />],
                ['Борг наприкінці місяця', cash(p.debt.left)],
                ['Додаткова переплата', cash(result!.overpay, 'UAH')],
              ]}
            />
            <div className="results">
              {[m, shift(m, 1), shift(m, 2)].map((k) => {
                const end = forecast(sim, k).end
                return (
                  <div key={k}>
                    <small>{monthName(k)}</small>
                    <b className={end < 0 ? 'red' : 'green'}>{cash(end)}</b>
                  </div>
                )
              })}
            </div>
            <p className="hint">
              Залишки за календарем включають надходження наприкінці місяця для наступного бюджету.
              Статистика фактичних операцій нижче не змінюється.
            </p>
          </>
        )}
      </section>
      {confirm && (
        <Modal title="Підтвердження оформлення" dismiss={() => ask(false)}>
          <div className="stack">
            <p>
              Банк зарахував {cash(loan.amount, 'UAH')} {fullDate(loan.issued)}. Перший платіж{' '}
              {cash(loan.payment, 'UAH')} заплановано на {fullDate(loan.first)}. Додати реальний кредит і
              зарахування до обліку?
            </p>
            <button
              className="primary"
              onClick={() => {
                save(activate(s, loan, true))
                ask(false)
                mode(0)
              }}
            >
              Підтвердити оформлення
            </button>
          </div>
        </Modal>
      )}
      {result && children(sim)}
    </>
  )
}
