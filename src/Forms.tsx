import { useState, type ReactNode } from 'react'
import { stamp } from './rates'
import { Link } from 'react-router-dom'
import { Check, CircleAlert } from 'lucide-react'
import { cash, fmt, kinds, month, states, today, uid, type Debt, type Tx } from './model'
import { debtInfo, forecast, payZeit, replaceTx, schedule, summary } from './finance'
import { Bar, Delete, Empty, Modal, TxRow, useApp, type Popup } from './ui'

function Field({
  label,
  name,
  type = 'text',
  value,
  optional = false,
  min,
  step,
  max,
}: {
  label: string
  name: string
  type?: string
  value?: string | number
  optional?: boolean
  min?: number
  step?: number
  max?: number
}) {
  return (
    <label>
      {label}
      <input
        type={type}
        name={name}
        defaultValue={value}
        min={min}
        max={max}
        step={step}
        required={!optional}
        pattern={type === 'text' ? '.*\\S.*' : undefined}
      />
    </label>
  )
}
function Money({
  label,
  name,
  value,
  optional = false,
  min = 0,
}: {
  label: string
  name: string
  value?: number
  optional?: boolean
  min?: number
}) {
  return (
    <Field
      label={label}
      name={name}
      type="number"
      step={0.01}
      min={min}
      max={1e11}
      value={value === undefined ? '' : value / 100}
      optional={optional}
    />
  )
}
type Values = (name: string) => string
function Form({
  children,
  on,
  del,
  button = 'Зберегти',
  message,
}: {
  children: ReactNode
  on: (v: Values, n: (key: string) => number | undefined) => void
  del?: () => void
  button?: string
  message?: string
}) {
  const [err, set] = useState('')
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        const f = new FormData(e.currentTarget),
          v = (k: string) => String(f.get(k) || '').trim()
        try {
          on(v, (k) => (v(k) ? Math.round(+v(k) * 100) : undefined))
        } catch (e) {
          set((e as Error).message)
        }
      }}
    >
      {children}
      {err && (
        <p role="alert" className="red">
          {err}
        </p>
      )}
      <div className="row submit">
        {del && <Delete run={del} message={message} />}
        <button type="submit" className="primary ml-auto">
          {button}
        </button>
      </div>
    </form>
  )
}
function TxForm({ item: t, date, plan }: Extract<Popup, { type: 'tx' }>) {
  const { s, m, save } = useApp()
  const [kind, change] = useState<Tx['kind']>(t?.kind || 'expense'),
    [a, setAcc] = useState(t?.account || s.accounts[0].id),
    [paid, setPaid] = useState(t?.paid ?? !plan),
    [debt, link] = useState(t?.debt || '')
  const cur = s.accounts.find((x) => x.id === a)!.currency
  const linked = kind === 'loan' || kind === 'debt'
  const auto = t?.id.includes(':')
  const del = () =>
    save(
      { ...s, txs: s.txs.filter((x) => x.id !== t!.id), skip: auto ? [...s.skip, t!.id] : s.skip },
      'Запис видалено',
    )
  return (
    <Modal title={t ? 'Редагувати транзакцію' : 'Нова транзакція'}>
      <Form
        del={t ? del : undefined}
        message={t?.repeat ? 'Видалити цю операцію й майбутні повторення?' : 'Видалити транзакцію?'}
        button={t && !t.paid && paid ? 'Підтвердити операцію' : t ? 'Зберегти' : 'Додати транзакцію'}
        on={(v, n) => {
          const amount = n('amount')!
          if (!v('title')) throw Error('Вкажіть назву операції.')
          const d = s.debts.find((x) => x.id === debt)
          if (t?.debt === 'm5' && !d?.issued) throw Error('Спочатку перевірте дані оформлення.')
          if (kind === 'debt' && d && debtInfo(s, d).closed && !t?.paid)
            throw Error('Цей борг уже погашено.')
          if (linked && d && d.currency !== cur) throw Error('Валюти рахунку й боргу мають збігатися.')
          if (kind === 'debt' && d) {
            const rest = debtInfo({ ...s, txs: s.txs.filter((x) => x.id !== t?.id) }, d).left
            if (rest !== undefined && amount > rest && !t?.close && !t?.historical)
              throw Error('Платіж перевищує залишок боргу.')
          }
          if (kind === 'transfer' && !v('to')) throw Error('Спочатку додайте інший рахунок.')
          const row: Tx = {
            id: t?.id || uid(),
            kind,
            paid,
            account: a,
            date: v('date'),
            amount,
            cat: v('cat'),
            title: v('title'),
            note: v('note'),
            debt: (linked && debt) || undefined,
            to: v('to') || undefined,
            fx: kind === 'transfer' ? +v('fx') : undefined,
            month: v('month') || undefined,
            repeat: v('repeat') ? +v('repeat') : undefined,
            estimate: !paid && !!v('estimate'),
            historical: !!v('historical') && paid,
            gift: !!t?.gift,
            close: !!t?.close,
          }
          save(replaceTx(s, row))
        }}
      >
        <div className="fields">
          <label>
            Тип операції
            <select
              value={kind}
              onChange={(e) => {
                change(e.target.value as Tx['kind'])
                link('')
              }}
            >
              {Object.entries(kinds).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Статус
            <select
              value={paid ? 'paid' : 'planned'}
              onChange={(e) => setPaid(e.target.value === 'paid')}
            >
              <option value="paid">Виконано</option>
              <option value="planned">Заплановано</option>
            </select>
          </label>
        </div>
        {t && !t.paid && !paid && (
          <button type="button" className="btn green" onClick={() => setPaid(true)}>
            <Check />
            {kind === 'income' || kind === 'loan' ? 'Отримано' : 'Сплачено'}
          </button>
        )}
        {t?.gift && !paid && (
          <p className="hint">
            Подарунок не впливає на прогноз до підтвердження. Вкажіть фактичну дату та суму.
          </p>
        )}
        <Field name="title" label="Назва" value={t?.title} />
        <div className="fields">
          <Money name="amount" label={'Сума, ' + cur} min={0.01} value={t?.amount} />
          <Field
            name="date"
            type="date"
            label="Дата"
            value={t?.date || date || (month(today()) === m ? today() : m + '-01')}
          />
        </div>
        <label>
          Рахунок і валюта
          <select value={a} onChange={(e) => setAcc(e.target.value)}>
            {s.accounts.map((x) => (
              <option value={x.id} key={x.id}>
                {x.title} · {x.currency}
              </option>
            ))}
          </select>
        </label>
        {kind === 'transfer' && (
          <div className="fields">
            <label>
              Куди
              <select name="to" defaultValue={t?.to} required>
                {s.accounts
                  .filter((x) => x.id !== a)
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.title} · {x.currency}
                    </option>
                  ))}
              </select>
            </label>
            <Field
              type="number"
              min={0.0001}
              max={100000}
              step={0.0001}
              name="fx"
              key={cur}
              label="Курс EUR / UAH"
              value={t?.fx || (!s.manual && cur === 'UAH' && s.sell) || s.fx}
            />
          </div>
        )}
        {linked && (
          <label>
            Пов’язаний борг
            <select
              value={debt}
              onChange={(e) => {
                link(e.target.value)
                const d = s.debts.find((x) => x.id === e.target.value)
                if (d) setAcc(d.account)
              }}
            >
              <option value="">Без прив’язки</option>
              {s.debts
                .filter((d) => d.id !== 'm5' || d.issued)
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.title}
                  </option>
                ))}
            </select>
          </label>
        )}
        <div className="fields">
          <label>
            Категорія
            <select
              name="cat"
              key={kind}
              defaultValue={
                t?.kind === kind ? t.cat : linked ? 'debt' : kind === 'income' ? 'income' : 'other'
              }
            >
              {s.cats.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.title}
                </option>
              ))}
            </select>
          </label>
          {!auto && !t?.gift && !debt && (
            <Field
              name="repeat"
              type="number"
              label="Повторювати щомісяця, разів"
              value={t?.repeat}
              min={1}
              max={600}
              optional
            />
          )}
          {t?.month && (
            <Field name="month" type="month" label="Бюджет місяця" value={t.month} optional />
          )}
        </div>
        {!paid && (
          <label className="check">
            <input type="checkbox" name="estimate" defaultChecked={t?.estimate} />
            Орієнтовна дата
          </label>
        )}
        {t?.historical && (
          <label className="check">
            <input type="checkbox" name="historical" defaultChecked />
            Вже враховано в початковому балансі
          </label>
        )}
        <label>
          Опис
          <textarea name="note" defaultValue={t?.note} />
        </label>
        {auto && <p className="hint">Зміни стосуються лише цього платежу.</p>}
      </Form>
    </Modal>
  )
}
function DebtForm({ item: d }: Extract<Popup, { type: 'debt' }>) {
  const { s, save } = useApp()
  const paid = d ? debtInfo(s, d).paid : 0
  return (
    <Modal title={d ? 'Редагувати борг' : 'Додати борг'}>
      <Form
        del={
          d
            ? () =>
                save({
                  ...s,
                  debts: s.debts.filter((x) => x.id !== d.id),
                  txs: s.txs
                    .filter((t) => t.debt !== d.id || t.paid)
                    .map((t) => (t.debt === d.id ? { ...t, debt: undefined } : t)),
                })
            : undefined
        }
        message="Видалити борг і його майбутні платежі? Виконані операції залишаться в історії."
        on={(v, n) => {
          const account = v('account'),
            currency = s.accounts.find((a) => a.id === account)!.currency
          if (d && d.currency !== currency && s.txs.some((t) => t.debt === d.id))
            throw Error('Цей борг уже має операції в іншій валюті.')
          if (v('next') && !n('payment')) throw Error('Вкажіть суму платежу.')
          const item: Debt = {
            ...d,
            personal: !!v('personal'),
            id: d?.id || uid(),
            title: v('title'),
            who: v('who'),
            account,
            currency,
            initial: n('initial'),
            left: n('left') === undefined ? undefined : n('left')! + paid,
            early: n('early'),
            payment: n('payment'),
            next: v('next') || undefined,
            count: +v('count') || undefined,
            rate: v('rate') ? +v('rate') : undefined,
            status: v('status') as Debt['status'],
            note: v('note'),
          }
          save({ ...s, debts: d ? s.debts.map((x) => (x.id === d.id ? item : x)) : [...s.debts, item] })
        }}
      >
        <div className="fields">
          <Field label="Назва" name="title" value={d?.title} />
          <Field label="Кредитор" name="who" value={d?.who} optional />
        </div>
        <label>
          Рахунок і валюта
          <select name="account" defaultValue={d?.account}>
            {s.accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.title} · {a.currency}
              </option>
            ))}
          </select>
        </label>
        <div className="fields">
          <Money label="Початкова сума" name="initial" value={d?.initial} optional />
          <Money label="Залишок зараз" name="left" value={d && debtInfo(s, d).left} optional />
          <Money label="Дострокове закриття" name="early" value={d?.early} min={0.01} optional />
          <Money label="Щомісячний платіж" name="payment" value={d?.payment} min={0.01} optional />
          <Field
            label="Ставка, % на місяць"
            name="rate"
            value={d?.rate}
            type="number"
            min={0}
            step={0.001}
            optional
          />
          <Field
            label="Платежів за графіком"
            name="count"
            value={d?.count}
            type="number"
            min={1}
            max={600}
            optional
          />
          <Field label="Початок графіка" name="next" value={d?.next} type="date" optional />
          <label>
            Статус
            <select name="status" defaultValue={d?.status || 'active'}>
              {Object.entries(states).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
        </div>
        {!d?.lender && (
          <label className="check">
            <input
              type="checkbox"
              name="personal"
              defaultChecked={d?.personal || ['personal', 'friend', 'zeit'].includes(d?.id || '')}
            />
            Особистий борг або рахунок
          </label>
        )}
        <label>
          Примітки
          <textarea name="note" defaultValue={d?.note} />
        </label>
        <p className="hint">
          Залиште невідомі суми порожніми. Графік використовує вказаний платіж із відсотками. Без залишку
          та кількості планується лише один платіж.
        </p>
      </Form>
    </Modal>
  )
}
function Detail({ item: d }: Extract<Popup, { type: 'detail' | 'early' }>) {
  const { s, open } = useApp(),
    q = debtInfo(s, d),
    due = schedule(s, '9999-12-31').filter((t) => t.debt === d.id && !t.paid && t.kind === 'debt')
  return (
    <Modal title={d.title}>
      <div className="stack">
        <p>
          {d.who} · {q.closed ? 'Погашений' : states[d.status]}
        </p>
        <div className="row">
          <b>{q.left === undefined ? 'Залишок невідомий' : cash(q.left, d.currency)}</b>
          <span>
            {q.progress === undefined
              ? 'Немає даних про прогрес'
              : q.progress + '% погашено' + (!d.initial ? ' від початку обліку' : '')}
          </span>
        </div>
        <Bar p={q.progress || 0} color="var(--green)" />
        <div className="contractFacts">
          {d.issued && (
            <div className="row">
              Оформлено<b>{fmt(d.issued, { dateStyle: 'long' })}</b>
            </div>
          )}
          {d.initial !== undefined && (
            <div className="row">
              Початкова сума<b>{cash(d.initial, d.currency)}</b>
            </div>
          )}
          {d.fee !== undefined && (
            <div className="row">
              Комісія<b>{cash(d.fee, d.currency)}</b>
            </div>
          )}
          {d.cost !== undefined && (
            <div className="row">
              Вартість договору<b>{cash(d.cost, d.currency)}</b>
            </div>
          )}
          <div className="row">
            Сплачено<b>{cash(q.settled, d.currency)}</b>
          </div>
          {!q.closed && !d.early && <small>Точну суму дострокового закриття не вказано.</small>}
          {d.lender === 'openbank' && (
            <small>Після січня дати прогнозовані. Останній платіж скориговано до залишку.</small>
          )}
        </div>
        <p className="hint">{d.note}</p>
        {d.rate !== undefined && <p>Ставка за місяць · {d.rate.toLocaleString('uk-UA')}%</p>}
        {d.early !== undefined && <p>Дострокове закриття · {cash(d.early, d.currency)}</p>}
        <div className="toolbar">
          <button className="btn" onClick={() => open({ type: 'debt', item: d })}>
            Редагувати
          </button>
          {!q.closed && (
            <button
              className="btn green"
              onClick={() =>
                d.id === 'zeit' && due[0]
                  ? open({ type: 'tx', item: { ...due[0], date: today(), paid: true, estimate: false } })
                  : open({ type: 'early', item: d })
              }
            >
              {d.id === 'zeit' ? 'Оплатити власними коштами' : 'Погасити достроково'}
            </button>
          )}
        </div>
        {d.id === 'zeit' && !q.closed && !s.debts.some((x) => x.id === 'friend') && (
          <button className="primary" onClick={() => open({ type: 'zeit' })}>
            Підтвердити позику й оплату рахунку
          </button>
        )}
        <h3>Графік погашення {d.count && '· залишилося ' + due.length}</h3>
        {due.length ? due.map((t) => <TxRow short t={t} key={t.id} />) : <Empty />}
        <h3>Історія платежів</h3>
        {q.history.length ? q.history.map((t) => <TxRow short key={t.id} t={t} />) : <Empty />}
      </div>
    </Modal>
  )
}
export function Forms({ popup: p }: { popup: Popup }) {
  const { s, m, open, save } = useApp()
  if (p.type === 'tx') return <TxForm {...p} />
  if (p.type === 'debt') return <DebtForm {...p} />
  if (p.type === 'detail') return <Detail {...p} />
  if (p.type === 'confirm')
    return (
      <Modal title="Підтвердження">
        <p>{p.message}</p>
        <div className="row submit">
          <button className="btn" onClick={() => open(null)}>
            Скасувати
          </button>
          <button
            className="btn danger"
            onClick={() => {
              open(null)
              p.action()
            }}
          >
            Підтвердити
          </button>
        </div>
      </Modal>
    )
  if (p.type === 'early') {
    const d = p.item
    return (
      <Modal title="Дострокове погашення">
        <Form
          button="Погасити й закрити"
          on={(v, n) =>
            save(
              replaceTx(s, {
                id: uid(),
                title: d.title,
                kind: 'debt',
                cat: 'debt',
                amount: n('amount')!,
                date: v('date'),
                paid: true,
                close: true,
                account: d.account,
                debt: d.id,
              }),
            )
          }
        >
          <p>
            {d.title} · {s.accounts.find((a) => a.id === d.account)?.title}
          </p>
          <p className="hint">
            Введіть суму за довідкою кредитора на дату погашення. Після підтвердження залишок буде
            закрито.
          </p>
          <Money
            label={'Підтверджена кредитором сума закриття, ' + d.currency}
            name="amount"
            min={0.01}
            value={d.early}
          />
          <Field label="Дата" type="date" name="date" value={today()} />
        </Form>
      </Modal>
    )
  }
  if (p.type === 'zeit')
    return (
      <Modal title="Оплата рахунку">
        <Form button="Підтвердити обидві операції" on={(v) => save(payZeit(s, v('date')))}>
          <p>
            Буде записано позику від знайомих та оплату рахунку на однакову суму. Залишиться один
            особистий борг із поверненням 16 січня.
          </p>
          <Field label="Дата позики й оплати" type="date" name="date" value={today()} />
        </Form>
      </Modal>
    )
  if (p.type === 'rate')
    return (
      <Modal title="Курс валют">
        <Form
          button="Зберегти ручний курс"
          on={(v) => save({ ...s, manual: true, fx: +v('fx'), fetched: undefined })}
        >
          <p className="hint">
            {s.manual ? 'Використовується ручний курс.' : 'Автоматичний курс купівлі EUR від monobank.'}{' '}
            {s.asOf &&
              !s.manual &&
              'Дані на ' + stamp(s.asOf) + '. Продаж EUR банком — ' + s.sell + ' ₴.'}
          </p>
          <button
            className="btn"
            type="button"
            onClick={() => save({ ...s, manual: false, fetched: undefined }, 'Автооновлення увімкнено')}
          >
            {s.manual ? 'Увімкнути курс monobank' : 'Оновити з monobank'}
          </button>
          <Field
            label="Гривень за 1 EUR"
            type="number"
            name="fx"
            value={s.fx}
            min={0.0001}
            max={100000}
            step={0.0001}
          />
        </Form>
      </Modal>
    )
  if (p.type === 'goal') {
    const g = p.item
    return (
      <Modal title="Фінансова ціль">
        <Form
          del={g ? () => save({ ...s, goals: s.goals.filter((x) => x.id !== g.id) }) : undefined}
          on={(v, n) => {
            const item = {
              id: g?.id || uid(),
              title: v('title'),
              note: v('note'),
              current: n('current') || 0,
              target: n('target'),
              done: !!v('done'),
              until: v('until') || undefined,
            }
            save({
              ...s,
              goals: g ? s.goals.map((x) => (x.id === g.id ? item : x)) : [...s.goals, item],
            })
          }}
        >
          <Field label="Назва" name="title" value={g?.title} />
          <label>
            Опис
            <textarea name="note" defaultValue={g?.note} />
          </label>
          <div className="fields">
            <Money label="Цільова сума, €" name="target" min={0.01} value={g?.target} optional />
            <Money label="Поточна сума, €" name="current" value={g?.current} optional />
          </div>
          <Field label="Термін" name="until" type="date" value={g?.until} optional />
          <label className="check">
            <input name="done" type="checkbox" defaultChecked={g?.done} />
            Ціль досягнуто
          </label>
        </Form>
      </Modal>
    )
  }
  if (p.type === 'limit') {
    const b = p.item,
      k = p.cat
    function update(cat?: string, max = 0) {
      const limits = { ...b.limits }
      if (k) delete limits[k]
      if (cat) limits[cat] = max
      save({
        ...s,
        blocks: [...s.blocks.filter((x) => x.from !== b.from || x.type !== b.type), { ...b, limits }],
      })
    }
    return (
      <Modal title="Ліміт витрат">
        <Form del={k ? () => update() : undefined} on={(v, n) => update(v('cat'), n('max'))}>
          <p>
            {fmt(b.from)} – {fmt(b.until)}
          </p>
          <label>
            Категорія
            <select name="cat" defaultValue={k} required>
              {s.cats
                .filter((c) => c.id === k || !(c.id in b.limits))
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
            </select>
          </label>
          <Money label="Ліміт, €" name="max" value={k ? b.limits[k] : undefined} />
        </Form>
      </Modal>
    )
  }
  if (p.type === 'account' || p.type === 'cat') {
    const a = p.item,
      is = p.type === 'account',
      acc = is ? p.item : undefined
    const used =
      a &&
      (is
        ? s.accounts.length === 1 ||
          s.expectedGift?.account === a.id ||
          s.txs.some((t) => [t.account, t.to].includes(a.id)) ||
          s.debts.some((d) => d.account === a.id)
        : s.cats.length === 1 ||
          s.expectedGift?.cat === a.id ||
          s.txs.some((t) => t.cat === a.id) ||
          s.blocks.some((b) => a.id in b.limits) ||
          a.id === 'debt')
    return (
      <Modal title={is ? 'Рахунок' : 'Категорія'}>
        <Form
          del={
            a && !used
              ? () =>
                  save(
                    is
                      ? { ...s, accounts: s.accounts.filter((x) => x.id !== a.id) }
                      : { ...s, cats: s.cats.filter((x) => x.id !== a.id) },
                  )
              : undefined
          }
          on={(v, n) => {
            const row = { id: a?.id || uid(), title: v('title') },
              account = {
                ...row,
                opening: n('opening') || 0,
                currency: acc?.currency || (v('currency') as 'EUR' | 'UAH'),
              }
            if (
              (is ? s.accounts : s.cats).some(
                (x) => x.id !== a?.id && x.title.toLowerCase() === row.title.toLowerCase(),
              )
            )
              throw Error('Назва вже існує.')
            save(
              is
                ? {
                    ...s,
                    accounts: a
                      ? s.accounts.map((x) => (x.id === a.id ? account : x))
                      : [...s.accounts, account],
                  }
                : { ...s, cats: a ? s.cats.map((x) => (x.id === a.id ? row : x)) : [...s.cats, row] },
            )
          }}
        >
          <Field label="Назва" name="title" value={a?.title} />
          {is && (
            <>
              <label>
                Валюта
                <select name="currency" defaultValue={acc?.currency} disabled={!!acc}>
                  <option>EUR</option>
                  <option>UAH</option>
                </select>
              </label>
              <Money label="Початковий баланс" name="opening" min={-1e11} value={acc?.opening || 0} />
            </>
          )}
          {used && <p className="hint">Задіяні й обов’язкові записи захищені від видалення.</p>}
        </Form>
      </Modal>
    )
  }
  if (p.type === 'profile')
    return (
      <Modal title="Мій профіль">
        <div className="stack">
          <p>Особистий профіль · SOLVIA</p>
          <p className="hint">
            {window.solviaSync
              ? 'Синхронізація через Netlify. Пріоритет змін із телефона.'
              : 'Дані зберігаються у цьому браузері. Збережіть копію перед зміною пристрою.'}
          </p>
          <Link className="btn" to="/settings" onClick={() => open(null)}>
            Налаштування та резервні копії
          </Link>
        </div>
      </Modal>
    )
  const negative = forecast(s, m).negative,
    high = summary(s, m).budget.filter((l) => l.percent >= 80)
  const urgent = s.debts.filter(
    (d) => (d.status === 'late' || d.id === 'zeit') && !debtInfo(s, d).closed,
  )
  return (
    <Modal title="Сповіщення">
      <div className="stack">
        {negative && (
          <div className="warning">
            <CircleAlert />
            Ризик дефіциту {fmt(negative.date)} · {cash(Math.round(negative.v * 100))}
          </div>
        )}
        {urgent.map((d) => (
          <button className="btn" key={d.id} onClick={() => open({ type: 'detail', item: d })}>
            {d.title} · {d.status === 'late' ? 'Прострочено' : 'Терміновий рахунок'}
          </button>
        ))}
        {high.map((l) => (
          <div key={l.id} className="warning">
            {l.title} · {l.rest < 0 ? 'Ліміт перевищено' : l.percent + '% ліміту'}
          </div>
        ))}
        {!negative && !urgent.length && !high.length && <Empty>Немає нових сповіщень</Empty>}
      </div>
    </Modal>
  )
}
