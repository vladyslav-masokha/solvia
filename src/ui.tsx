import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Banknote,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  HandCoins,
  Landmark,
  Pencil,
  Plus,
  Smartphone,
  TrainFront,
  Trash2,
  X,
} from 'lucide-react'
import {
  cash,
  fmt,
  kinds,
  monthName,
  shift,
  type Account,
  type Block,
  type Debt,
  type Goal,
  type State,
  type Tx,
} from './model'
import { amountLabel, currency, included, out } from './finance'
export type Popup =
  | { type: 'tx'; item?: Tx; date?: string; plan?: boolean }
  | { type: 'debt'; item?: Debt }
  | { type: 'goal'; item?: Goal }
  | { type: 'account'; item?: Account }
  | { type: 'cat'; item?: { id: string; title: string } }
  | { type: 'limit'; item: Block; cat?: string }
  | { type: 'detail' | 'early'; item: Debt }
  | { type: 'alerts' | 'rate' | 'zeit' | 'menu' | 'profile' }
  | { type: 'confirm'; message: string; action: () => void }
interface AppData {
  s: State
  m: string
  setMonth: (m: string) => void
  save: (s: State, message?: string) => void
  open: (p: Popup | null) => void
  notice: (msg: string) => void
}
export const Context = createContext<AppData>(null!)
export const useApp = () => useContext(Context)
export function Modal({
  title,
  children,
  dismiss,
}: {
  title: string
  children: ReactNode
  dismiss?: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null),
    { open } = useApp()
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      aria-label={title}
      ref={ref}
      onCancel={() => (dismiss ? dismiss() : open(null))}
      onClick={(e) => {
        if (e.target === ref.current) dismiss ? dismiss() : open(null)
      }}
    >
      <div className="dialogBody">
        <div className="row mb-5">
          <h2>{title}</h2>
          <button
            aria-label="Закрити"
            onClick={() => (dismiss ? dismiss() : open(null))}
            className="icon"
          >
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function Month() {
  const { m, setMonth } = useApp(),
    [expanded, toggle] = useState(false),
    [year, setYear] = useState(+m.slice(0, 4))
  return (
    <div
      className="month"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) toggle(false)
      }}
      onKeyDown={(e) => e.key === 'Escape' && toggle(false)}
    >
      <button className="icon" aria-label="Попередній місяць" onClick={() => setMonth(shift(m, -1))}>
        <ChevronLeft />
      </button>
      <button
        className="monthText"
        aria-expanded={expanded}
        onClick={() => {
          setYear(+m.slice(0, 4))
          toggle(!expanded)
        }}
      >
        <CalendarDays />
        {monthName(m)}
        <ChevronDown size={14} />
      </button>
      <button className="icon" aria-label="Наступний місяць" onClick={() => setMonth(shift(m, 1))}>
        <ChevronRight />
      </button>
      {expanded && (
        <div className="picker panel">
          <div className="row">
            <button aria-label="Попередній рік" onClick={() => setYear(year - 1)}>
              <ChevronLeft />
            </button>
            {year}
            <button aria-label="Наступний рік" onClick={() => setYear(year + 1)}>
              <ChevronRight />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {Array.from({ length: 12 }, (_, i) => {
              const a = shift(year + '-01', i)
              return (
                <button
                  key={i}
                  className={a === m ? 'active' : ''}
                  onClick={() => {
                    setMonth(a)
                    toggle(false)
                  }}
                >
                  {fmt(a, { month: 'short' })}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
export function Edit({ run, label = 'Редагувати' }: { run: () => void; label?: string }) {
  return (
    <button type="button" className="icon" aria-label={label} title={label} onClick={run}>
      <Pencil />
    </button>
  )
}
export function Delete({ run, message = 'Видалити цей запис?' }: { run: () => void; message?: string }) {
  const { open } = useApp()
  return (
    <button
      type="button"
      className="icon red"
      aria-label="Видалити"
      onClick={() => open({ type: 'confirm', message, action: run })}
    >
      <Trash2 />
    </button>
  )
}
export function Add({ run, children }: { run: () => void; children: ReactNode }) {
  return (
    <button className="btn" onClick={run}>
      <Plus />
      {children}
    </button>
  )
}
export function Empty({ children }: { children?: ReactNode }) {
  return <div className="empty">{children || 'Записів за цей період немає'}</div>
}
export function Bar({ p, color }: { p: number; color?: string }) {
  return (
    <div className="bar">
      <div
        style={{
          width: Math.max(0, Math.min(p, 100)) + '%',
          background: color || (p > 100 ? 'var(--red)' : p >= 80 ? 'var(--orange)' : 'var(--green)'),
        }}
      />
    </div>
  )
}
export function TxIcon({ t }: { t: Tx }) {
  const Icon =
    t.cat === 'transport'
      ? TrainFront
      : t.cat === 'phone'
        ? Smartphone
        : t.kind === 'income'
          ? Landmark
          : t.kind === 'debt'
            ? HandCoins
            : t.kind === 'transfer'
              ? ArrowLeftRight
              : t.kind === 'loan'
                ? Banknote
                : out(t)
                  ? ArrowUpRight
                  : ArrowDownLeft
  const brand =
    t.account === 'mono' && t.debt ? 'mono' : t.debt === 'mac' || t.debt === 'apple' ? 'apple' : ''
  return (
    <span className={'txIcon ' + (brand || t.kind)}>
      {brand === 'mono' ? (
        <b>mono</b>
      ) : brand === 'apple' ? (
        <svg viewBox="0 0 24 24" fill="currentColor">
          <path d="M17 12.6c0-2 1.5-3.4 2.4-4-1.6-2.2-3.7-2.3-4.3-2.3-1.7 0-3.2 1-4 1-1 0-2.2-1-3.7-.9C4 6.5 2 9.5 2 13c0 3 2.5 9.4 5.3 9.4 1.2 0 2.1-.9 3.8-.9 1.8 0 2.5.9 3.9.9 2.3 0 4.3-4 4.9-5.7-1.8-.8-2.9-2.3-2.9-4.1ZM15.7 1c-3.3.3-5.1 3-4.8 5 2.7.2 5-2.6 4.8-5Z" />
        </svg>
      ) : (
        <Icon />
      )}
    </span>
  )
}
export function TxRow({
  t,
  after,
  short = false,
  upcoming = false,
}: {
  t: Tx
  after?: { sum: number; local: number; actual: number; account: number }
  short?: boolean
  upcoming?: boolean
}) {
  const { s, open } = useApp()
  return (
    <button
      className={'txrow ' + (t.paid ? 'done' : t.kind + 'Row')}
      onClick={() => open({ type: 'tx', item: t })}
    >
      <TxIcon t={t} />
      <span className="grow min-w-0">
        <strong>{t.title}</strong>
        <small>
          {upcoming
            ? t.account === 'mono'
              ? 'Monobank'
              : kinds[t.kind]
            : fmt(t.date) + (t.estimate ? ' ≈' : '') + ' · ' + s.cats.find((c) => c.id === t.cat)?.title}
        </small>
      </span>
      {!short && (
        <span className="accountName">{s.accounts.find((a) => a.id === t.account)?.title}</span>
      )}
      {upcoming ? (
        <span className="dueDate">
          {fmt(t.date)}
          {t.estimate ? ' ≈' : ''}
        </span>
      ) : (
        !short && (
          <span className={'pill ' + (t.paid ? 'green' : '')}>
            {t.paid ? (
              <>
                <CircleCheck size={13} /> Виконано
              </>
            ) : included(s, t) ? (
              'Заплановано'
            ) : (
              'Не враховано'
            )}
          </span>
        )
      )}
      <span className="txvalue">
        <strong className={t.kind === 'income' ? 'green' : !short && out(t) ? 'red' : ''}>
          {amountLabel(s, t)}
        </strong>
        {after ? (
          <small className={after.account < 0 ? 'red' : ''}>
            Рахунок {cash(after.account, currency(s, t))}
            <br />
            Факт {cash(after.actual, currency(s, t))}
          </small>
        ) : short && !upcoming ? (
          <small>{t.paid ? 'Виконано' : 'Заплановано'}</small>
        ) : null}
      </span>
    </button>
  )
}
