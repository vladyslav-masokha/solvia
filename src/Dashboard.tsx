import { period } from './planning'
import { CashPanel } from './Plan'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  ChevronDown,
  CircleAlert,
  CreditCard,
  Info,
  Landmark,
  ShieldCheck,
  Wallet,
} from 'lucide-react'
import {
  Area,
  CartesianGrid,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  ComposedChart,
} from 'recharts'
import { cash, days, fmt, pct, today, total, type State } from './model'
import { balance, debtInfo, debtTotal, forecast, summary } from './finance'
import { Bar, Empty, TxRow, useApp } from './ui'
export const colors = ['#34d399', '#9184f8', '#60a5fa', '#fbbf55', '#f486ac', '#22d3ee']
export const tip = {
  background: '#1c1c20',
  border: '1px solid #343438',
  borderRadius: 10,
  color: '#fafafa',
  fontSize: 12,
}
export const axis = { tick: { fontSize: 11, fill: '#909098' }, tickLine: false, axisLine: false }
export function Jump({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link className="jump" to={to}>
      {children}
      <ArrowRight />
    </Link>
  )
}
export function Stat({
  label,
  icon,
  value,
  sub,
  tone = 'mint',
  hero = false,
}: {
  label: string
  icon: ReactNode
  value: string
  sub: ReactNode
  tone?: string
  hero?: boolean
}) {
  return (
    <section className={'stat panel ' + (hero ? 'hero' : '')}>
      {hero && (
        <svg className="waves" viewBox="0 0 220 124" preserveAspectRatio="none" aria-hidden>
          {Array.from({ length: 24 }, (_, i) => (
            <path
              key={i}
              d={`M-30 ${106 + i * 2} C 64 ${94 + i * 4},104 ${45 + i * 4},148 ${65 + i * 2} S 223 ${52 - i * 2.7},250 ${20 - i * 2}`}
              stroke="currentColor"
              fill="none"
              strokeWidth=".8"
            />
          ))}
        </svg>
      )}
      <div className="statLabel">
        <span className={'statIcon ' + tone}>{icon}</span>
        {label}
      </div>
      <div className="big">{value}</div>
      <div className="statSub">{sub}</div>
    </section>
  )
}
export function ForecastChart({ data }: { data?: State }) {
  const { m, s } = useApp()
  const [spread, change] = useState(true),
    [info, show] = useState(false)
  const { points, negative } = forecast(data || s, m, spread)
  return (
    <section className="panel forecast">
      <div className="row">
        <h2>
          Прогноз балансу{' '}
          <button className="info" aria-label="Як розраховано прогноз" onClick={() => show(!info)}>
            <Info />
          </button>
        </h2>
        <label className="miniSelect">
          <select
            aria-label="Метод прогнозу"
            value={spread ? 'all' : 'events'}
            onChange={(e) => change(e.target.value === 'all')}
          >
            <option value="all">З бюджетом</option>
            <option value="events">Лише події</option>
          </select>
          <ChevronDown />
        </label>
      </div>
      {info && (
        <p className="hint">
          Суми в євро за поточним курсом. Враховано попередні події та заплановані операції. У режимі «З
          бюджетом» залишки лімітів на продукти та побут розподілено за днями. Невикористані суми
          поточного й наступних місяців враховано у прогнозі на майбутнє. Перекази між рахунками потрібно
          виконати окремо.
        </p>
      )}
      <div className="legend">
        <span>
          <i />
          Прогнозований
        </span>
        <span>
          <i />
          Фактичний
        </span>
      </div>
      <div className="plot">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <ComposedChart data={points} margin={{ top: 8, right: 21, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="mintFill" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="#34d399" stopOpacity={0.26} />
                <stop offset="100%" stopColor="#34d399" stopOpacity={0.015} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="#2b2b30" strokeDasharray="3 4" />
            <XAxis
              {...axis}
              dataKey="day"
              tickMargin={10}
              ticks={[1, 5, 10, 15, 20, 25, points.length]}
              interval="preserveStartEnd"
              tickFormatter={(v) => fmt(m + '-' + String(v).padStart(2, '0'))}
            />
            <YAxis {...axis} width={49} tickMargin={8} tickFormatter={(v) => v + ' €'} tickCount={6} />
            <Tooltip
              contentStyle={tip}
              labelFormatter={(v) =>
                fmt(m + '-' + String(v).padStart(2, '0'), { day: 'numeric', month: 'long' })
              }
              formatter={(v) => cash(Math.round(Number(v) * 100))}
              cursor={{ stroke: '#62626b', strokeDasharray: '4 4' }}
            />
            <Area
              type="monotone"
              dataKey="v"
              name="Прогноз"
              stroke="#34d399"
              strokeWidth={2.5}
              baseValue="dataMin"
              fill="url(#mintFill)"
              animationDuration={550}
              dot={(p) => {
                const i = p.index!,
                  a = points[i],
                  b = points[i - 1],
                  c = points[i + 1]
                return (
                  <circle
                    key={i}
                    cx={p.cx}
                    cy={p.cy}
                    r={!b || !c || (a.v - b.v) * (c.v - a.v) < 0 || Math.abs(a.v - b.v) > 30 ? 4 : 0}
                    fill="#34d399"
                    stroke="#111113"
                    strokeWidth={1.5}
                  />
                )
              }}
            />
            <Line
              dataKey="actual"
              name="Фактичний"
              dot={false}
              stroke="#9898a5"
              strokeDasharray="5 5"
              strokeWidth={1.6}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      {negative ? (
        <div className="warning">
          <CircleAlert />
          <span>
            {fmt(negative.date, { day: 'numeric', month: 'long' })} прогнозований баланс стане від’ємним{' '}
            <b>({cash(Math.round(negative.v * 100))})</b>
          </span>
        </div>
      ) : (
        <div className="warning ok">
          <ShieldCheck />
          Дефіциту за прогнозом немає
        </div>
      )}
    </section>
  )
}
export function Structure() {
  const { m, s } = useApp(),
    [actual, set] = useState(false),
    [hover, focus] = useState<number>()
  const groups = summary(s, m)
    .groups.map((g) => ({ name: g.title, v: actual ? g.spent : g.sum }))
    .filter((g) => g.v > 0)
    .sort((a, b) => b.v - a.v)
  const data = (
    groups.length > 5
      ? [...groups.slice(0, 4), { name: 'Решта', v: total(groups.slice(4), (g) => g.v) }]
      : groups
  ).map((g, i) => ({ ...g, fill: colors[i] }))
  const sum = total(data, (g) => g.v),
    active = hover === undefined ? undefined : data[hover]
  return (
    <section className="panel structure">
      <div className="row">
        <h2>Структура витрат</h2>
        <label className="miniSelect">
          <select
            aria-label="Витрати"
            value={actual ? 'actual' : 'plan'}
            onChange={(e) => set(e.target.value === 'actual')}
          >
            <option value="plan">План</option>
            <option value="actual">Факт</option>
          </select>
          <ChevronDown />
        </label>
      </div>
      {sum ? (
        <div className="structureBody">
          <div className="donut">
            <PieChart width={180} height={180}>
              <Pie
                data={data}
                dataKey="v"
                innerRadius={66}
                outerRadius={87}
                paddingAngle={data.length === 1 ? 0 : 2}
                cornerRadius={4}
                stroke="none"
                startAngle={90}
                endAngle={-270}
                animationDuration={500}
                onMouseEnter={(_, i) => focus(i)}
                onMouseLeave={() => focus(undefined)}
              />
            </PieChart>
            <div>
              <small>{active ? active.name : 'Усього'}</small>
              <b>{cash(active?.v ?? sum)}</b>
            </div>
          </div>
          <div className="parts">
            {data.map((g, i) => (
              <div key={i} onMouseEnter={() => focus(i)} onMouseLeave={() => focus(undefined)}>
                <i style={{ background: g.fill }} />
                <span>{g.name}</span>
                <b>{cash(g.v)}</b>
                <small>{pct(g.v, sum)}%</small>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <Empty>Витрат поки немає</Empty>
      )}
    </section>
  )
}
export function Dashboard() {
  const { s, m } = useApp()
  const q = summary(s, m),
    eur = balance(s, 'EUR'),
    uah = balance(s, 'UAH'),
    debt = debtTotal(s, s.display),
    due = period(s, m).near
  const next = due.find((t) => t.kind === 'income'),
    credit = due.find(
      (t) => t.debt && t.kind === 'debt' && !['zeit', 'personal', 'friend'].includes(t.debt),
    )
  const remain = next ? days(today(), next.date) : 0
  const recent = s.txs
    .filter((t) => t.paid)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 5)
  const unknown = s.debts.filter((d) => d.status !== 'plan' && debtInfo(s, d).left === undefined).length
  return (
    <>
      <div className="stats">
        <Stat
          hero
          label="Поточний баланс"
          icon={<Wallet />}
          value={cash(eur)}
          sub={<span className="secondBalance">{cash(uah, 'UAH')}</span>}
        />
        <Stat
          label="Доходи"
          icon={<ArrowDownLeft />}
          value={cash(q.income)}
          sub={
            <>
              План <strong>{cash(q.expected)}</strong>
            </>
          }
        />
        <Stat
          label="Витрати"
          icon={<ArrowUpRight />}
          tone="rose"
          value={cash(q.expenses)}
          sub={
            <>
              План <strong>{cash(q.expectedOut)}</strong>
            </>
          }
        />
        <Stat
          label="Заборгованість"
          icon={<CreditCard />}
          tone="violet"
          value={cash(debt, s.display)}
          sub={
            unknown ? (
              <Link to="/debts">
                Невідомий залишок · {unknown} <ArrowRight />
              </Link>
            ) : (
              'За всіма активними боргами'
            )
          }
        />
      </div>
      <div className="split">
        <ForecastChart />
        <Structure />
      </div>
      <CashPanel />
      <div className="split">
        <section className="panel">
          <div className="row">
            <h2>Найближчі платежі</h2>
            <Jump to="/calendar">Календар</Jump>
          </div>
          <div className="rows">
            {due.length ? (
              due.slice(0, 5).map((t) => <TxRow t={t} key={t.id} short upcoming />)
            ) : (
              <Empty />
            )}
          </div>
        </section>
        <section className="panel budgetPanel">
          <div className="row">
            <h2>Бюджет на місяць</h2>
            <Jump to="/budget">Деталі</Jump>
          </div>
          <div className="balanceLabel">Залишок лімітів</div>
          <div className="big">{cash(q.available)}</div>
          <Bar
            p={pct(
              total(
                q.budget.filter((l) => l.id !== 'reserve'),
                (l) => l.spent,
              ),
              total(
                q.budget.filter((l) => l.id !== 'reserve'),
                (l) => l.max,
              ),
            )}
          />
          <div className="row budgetSub">
            <span>
              Витрачено{' '}
              {cash(
                total(
                  q.budget.filter((l) => l.id !== 'reserve'),
                  (l) => l.spent,
                ),
              )}
            </span>
            <span>
              з{' '}
              {cash(
                total(
                  q.budget.filter((l) => l.id !== 'reserve'),
                  (l) => l.max,
                ),
              )}
            </span>
          </div>
          <div className="details">
            {[
              [<ShieldCheck />, 'Резерв за планом', cash(q.reserve)],
              [
                <Landmark />,
                'Наступний дохід',
                next ? (
                  <>
                    {cash(next.amount, s.accounts.find((a) => a.id === next.account)?.currency)} ·{' '}
                    {fmt(next.date)}
                    <small>{remain >= 0 ? 'через ' + remain + ' дн.' : 'очікується'}</small>
                  </>
                ) : (
                  '—'
                ),
              ],
              [
                <CalendarClock />,
                'Кредитний платіж',
                credit
                  ? fmt(credit.date) +
                    ' · ' +
                    cash(credit.amount, s.accounts.find((a) => a.id === credit.account)?.currency)
                  : '—',
              ],
            ].map(([icon, name, value], i) => (
              <div key={i}>
                {icon}
                <span>{name}</span>
                <b>{value}</b>
              </div>
            ))}
          </div>
        </section>
      </div>
      <section className="panel">
        <div className="row">
          <h2>Останні транзакції</h2>
          <Jump to="/transactions">Усі транзакції</Jump>
        </div>
        <div className="rows">
          {recent.length ? recent.map((t) => <TxRow t={t} key={t.id} />) : <Empty />}
        </div>
      </section>
    </>
  )
}
