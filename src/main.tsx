import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { AnimatePresence, motion, MotionConfig } from 'framer-motion'
import {
  ArrowLeftRight,
  Bell,
  CalendarDays,
  ChartNoAxesCombined,
  ChevronRight,
  CreditCard,
  Ellipsis,
  LayoutDashboard,
  ChartSpline,
  Plus,
  Settings,
  Target,
  Wallet,
} from 'lucide-react'
import '@fontsource-variable/inter'
import './style.css'
import { useRate, stamp } from './rates'
import { jan, schema, seed, type State } from './model'
import { debtInfo, forecast, summary } from './finance'
import { Context, Edit, Modal, Month, type Popup, useApp } from './ui'
import { Dashboard } from './Dashboard'
import { Forms } from './Forms'
import { Transactions, Budget, Debts, Goals, Preferences, Analytics } from './Pages'
import { AnnualPlan } from './Plan'
import { legacyPlan, migrateStored, storageKey } from './migrate'
import { SyncStatus } from './SyncStatus'
let initial: State | undefined
const routes = [
  { path: '/', title: 'Огляд', icon: LayoutDashboard, page: <Dashboard /> },
  { path: '/transactions', title: 'Транзакції', icon: ArrowLeftRight, page: <Transactions /> },
  { path: '/budget', title: 'Бюджет', icon: Wallet, page: <Budget /> },
  { path: '/debts', title: 'Борги та кредити', icon: CreditCard, page: <Debts /> },
  { path: '/calendar', title: 'Календар платежів', icon: CalendarDays, page: <Transactions calendar /> },
  { path: '/plan', title: 'Фінансовий план', icon: ChartSpline, page: <AnnualPlan /> },
  { path: '/goals', title: 'Фінансові цілі', icon: Target, page: <Goals /> },
  { path: '/analytics', title: 'Аналітика', icon: ChartNoAxesCombined, page: <Analytics /> },
  { path: '/settings', title: 'Налаштування', icon: Settings, page: <Preferences /> },
]
function Links({ mobile = false }) {
  const { open } = useApp()
  return (
    <>
      {routes.slice(0, mobile ? 4 : routes.length).map(({ path, title, icon: Icon }, i) => (
        <NavLink aria-label={title} key={path} to={path} onClick={() => open(null)}>
          <Icon />
          {mobile && i === 3 ? 'Борги' : title}
        </NavLink>
      ))}
      {mobile && (
        <button onClick={() => open({ type: 'menu' })}>
          <Ellipsis />
          Більше
        </button>
      )}
    </>
  )
}
const key = storageKey
let invalid = false
function load() {
  const boot = window as Window & { solviaTemplate?: unknown }
  try {
    const ref = boot.solviaTemplate ? schema.parse(boot.solviaTemplate) : undefined
    initial = ref
    delete boot.solviaTemplate
    const state = migrateStored(localStorage, ref)
    if (state) return state
  } catch {
    invalid = true
    try {
      return schema.parse(JSON.parse(localStorage.getItem(key) || ''))
    } catch {}
  }
  return seed()
}
function App() {
  const [s, set] = useState(load),
    [m, setMonth] = useState(() => localStorage.getItem('solvia.month') || jan)
  const [popup, open] = useState<Popup | null>(null),
    [msg, notify] = useState(''),
    timer = useRef<number>(0)
  const fxError = useRate(s, set)
  useEffect(() => {
    if (!invalid)
      try {
        const previous = localStorage.getItem(key)
        if (previous && JSON.parse(previous).planRevision && !s.planRevision) return
        localStorage.setItem(key, JSON.stringify(s))
      } catch {
        notice('Не вдалося записати дані')
      }
  }, [s])
  const path = useLocation().pathname,
    page = routes.find((r) => r.path === path) || routes[0]
  function notice(v: string) {
    notify(v)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => notify(''), 3400)
  }
  function save(next: State, message = 'Зміни збережено') {
    const parsed = schema.safeParse(next)
    if (!parsed.success) {
      notice('Перевірте дані та пов’язані записи')
      return
    }
    try {
      if (invalid) {
        const old = localStorage.getItem(key)
        if (old) localStorage.setItem('solvia.unreadable', old)
        invalid = false
      }
      localStorage.setItem(key, JSON.stringify(parsed.data))
      set(parsed.data)
      open(null)
      notice(message)
      setTimeout(() => window.dispatchEvent(new Event('solvia-change')), 100)
    } catch {
      notice('Не вдалося зберегти зміни у браузері')
    }
  }
  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key !== key || !event.newValue) return
      try {
        const next = schema.parse(JSON.parse(event.newValue))
        if (JSON.stringify(next) !== JSON.stringify(s)) {
          set(next)
          notice('Дані оновлено в іншій вкладці')
        }
      } catch {
        notice('Не вдалося прочитати зміни з іншої вкладки')
      }
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [s])
  useEffect(() => {
    window.scrollTo(0, 0)
    document.title = page.title + ' — SOLVIA'
  }, [page])
  useEffect(() => {
    localStorage.setItem('solvia.month', m)
  }, [m])
  const alerts =
    !!forecast(s, m).negative ||
    summary(s, m).budget.some((l) => l.percent >= 80) ||
    s.debts.some((d) => (d.status === 'late' || d.id === 'zeit') && !debtInfo(s, d).closed)
  return (
    <Context.Provider value={{ s, m, setMonth, save, open, notice }}>
      <MotionConfig reducedMotion="user">
        <aside>
          <NavLink className="brand" to="/">
            <img src="./solvia.svg" alt="" />
            SOLVIA
          </NavLink>
          <nav>
            <Links />
          </nav>
          <div className="sideBottom">
            <div className="exchange">
              <div className="row">
                {s.manual ? 'Ручний курс' : 'Курс monobank'}
                <Edit label="Змінити курс" run={() => open({ type: 'rate' })} />
              </div>
              <div>
                <span className="eurFlag">€</span>1 EUR <span className="equals">=</span>{' '}
                {s.fx.toLocaleString('uk-UA', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}{' '}
                UAH
              </div>
              {!s.manual && (
                <small className={fxError ? 'amber' : ''}>
                  {fxError ? 'Не вдалося оновити' : s.asOf ? 'Купівля · ' + stamp(s.asOf) : 'Оновлення…'}
                </small>
              )}
            </div>
            <button className="profile" onClick={() => open({ type: 'profile' })}>
              <span className="avatar">Я</span>
              <span>
                Мій профіль<small>{window.solviaSync ? 'Netlify · шифрування' : 'Локальні дані'}</small>
              </span>
              <ChevronRight />
            </button>
          </div>
        </aside>
        <nav className="bottom">
          <Links mobile />
        </nav>
        <main>
          <div className="containerMain">
            <header>
              <h1>{page.title}</h1>
              {!['/plan', '/goals', '/settings'].includes(page.path) && <Month />}
              <div className="actions">
                <button
                  aria-label="Сповіщення"
                  className="bell"
                  onClick={() => open({ type: 'alerts' })}
                >
                  <Bell />
                  {alerts && <i />}
                </button>
                <button
                  className="primary"
                  aria-label="Додати транзакцію"
                  onClick={() => open({ type: 'tx' })}
                >
                  <Plus />
                  <span>Додати транзакцію</span>
                </button>
              </div>
            </header>
            {!invalid && s.planRevision && <SyncStatus initial={initial} update={set} />}
            {!s.txs.length && !s.debts.length && (
              <p className="hint mb-4">
                На новому пристрої відкрийте приватний QR-код SOLVIA або імпортуйте JSON у налаштуваннях.
                Дані зберігаються окремо в кожному браузері.
              </p>
            )}
            {legacyPlan(s) && (
              <p className="warning mb-4">
                Для оновлення договорів відкрийте приватний QR-код SOLVIA в цьому браузері або завантажте
                умови у налаштуваннях. Поточні записи збережено.
              </p>
            )}
            {s.debts.some((d) => d.id === 'm5' && !d.issued) && (
              <p className="warning">
                Є виконані операції за непідтвердженим кредитом. Перевірте історію перед оформленням.
              </p>
            )}
            {invalid && (
              <p className="warning">
                Не вдалося прочитати локальні дані. Показано початковий план. Під час збереження
                попередні дані буде скопійовано окремо.
              </p>
            )}
            <motion.div
              key={path}
              className="page"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2 }}
            >
              <Routes>
                {routes.map((r) => (
                  <Route key={r.path} path={r.path} element={r.page} />
                ))}
                <Route path="*" element={<Dashboard />} />
              </Routes>
            </motion.div>
            <footer>© 2026 Vladyslav Masokha. All rights reserved.</footer>
          </div>
        </main>
        {popup?.type === 'menu' ? (
          <Modal title="Меню">
            <nav>
              <Links />
            </nav>
            <button className="btn mt-4" onClick={() => open({ type: 'rate' })}>
              {s.manual ? 'Ручний курс' : 'monobank'} · 1 € = {s.fx} ₴
            </button>
          </Modal>
        ) : (
          popup && <Forms key={popup.type} popup={popup} />
        )}
        <AnimatePresence>
          {msg && (
            <motion.div
              role="status"
              className="toast"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
            >
              {msg}
            </motion.div>
          )}
        </AnimatePresence>
      </MotionConfig>
    </Context.Provider>
  )
}
createRoot(document.getElementById('root')!).render(
  <HashRouter>
    <App />
  </HashRouter>,
)
