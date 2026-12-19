import { useEffect, useState } from 'react'
import { z } from 'zod'
import type { State } from './model'
const rate = z.object({
  currencyCodeA: z.literal(978),
  currencyCodeB: z.literal(980),
  date: z.int().positive(),
  rateBuy: z.number().min(0.0001).max(100000),
  rateSell: z.number().positive(),
})
export function monoRate(rows: unknown) {
  if (!Array.isArray(rows)) throw Error()
  const row = rate.parse(rows.find((r) => r?.currencyCodeA === 978 && r?.currencyCodeB === 980))
  return { fx: row.rateBuy, sell: row.rateSell, asOf: row.date * 1000, fetched: Date.now() }
}
export const stamp = (n: number) =>
  new Date(n).toLocaleString('uk-UA', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
export function useRate(s: State, update: (fn: (old: State) => State) => void) {
  const [error, setError] = useState(false)
  useEffect(() => {
    if (s.manual) {
      setError(false)
      return
    }
    const controller = new AbortController()
    let busy = false
    async function refresh() {
      if (busy || Date.now() - (s.fetched || 0) < 300000 || document.hidden) return
      busy = true
      try {
        const response = await fetch('https://api.monobank.ua/bank/currency', {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
          referrerPolicy: 'no-referrer',
          credentials: 'omit',
        })
        if (!response.ok) throw Error()
        const result = monoRate(await response.json())
        if (!controller.signal.aborted) {
          update((old) => (old.manual ? old : { ...old, ...result }))
          setError(false)
        }
      } catch {
        if (!controller.signal.aborted) setError(true)
      } finally {
        busy = false
      }
    }
    refresh()
    const timer = setInterval(refresh, 300000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(timer)
      controller.abort()
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [s.manual, s.fetched])
  return error
}
