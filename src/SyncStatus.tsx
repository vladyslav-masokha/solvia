import { useEffect, useRef, useState } from 'react'
import { Cloud, CloudOff, RefreshCw } from 'lucide-react'
import { exchange } from './sync'
import type { State } from './model'

export function SyncStatus({ initial, update }: { initial?: State; update: (s: State) => void }) {
  const [status, show] = useState('Підключення…')
  const run = useRef(() => {})
  const phone =
    /iPhone|iPod|Android.+Mobile|Windows Phone/i.test(navigator.userAgent) ||
    (navigator.maxTouchPoints > 1 && navigator.platform === 'MacIntel')
  useEffect(() => {
    const api = window.solviaSync
    if (!api || !initial) return
    let working = false,
      queued = false,
      stopped = false
    const busy = () => stopped || !!document.querySelector('dialog[open]')
    async function check() {
      if (working) {
        queued = true
        return
      }
      if (busy()) return
      working = true
      try {
        const result = await exchange(localStorage, api!, initial!, phone, busy)
        if (!result || stopped) return
        if (result.changed) update(result.state)
        show(
          'Синхронізовано · ' +
            new Date().toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' }),
        )
      } catch {
        if (!stopped) show('Не синхронізовано · дані на пристрої')
      } finally {
        working = false
        if (queued && !stopped) {
          queued = false
          void check()
        }
      }
    }
    run.current = check
    function visible() {
      if (!document.hidden) void check()
    }
    const timer = setInterval(visible, 30000)
    const changed = () => {
      show('Збережено локально…')
      void check()
    }
    window.addEventListener('solvia-change', changed)
    window.addEventListener('online', visible)
    window.addEventListener('pageshow', visible)
    document.addEventListener('visibilitychange', visible)
    void check()
    return () => {
      stopped = true
      clearInterval(timer)
      window.removeEventListener('solvia-change', changed)
      window.removeEventListener('online', visible)
      window.removeEventListener('pageshow', visible)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [initial, phone, update])
  if (window.solviaDisconnected)
    return <p className="warning">Синхронізація недоступна. Відкрийте приватний QR-код повторно.</p>
  if (!window.solviaSync || !initial) return null
  const error = status.startsWith('Не ')
  return (
    <button
      className={'syncStatus ' + (error ? 'amber' : 'muted')}
      onClick={() => run.current()}
      aria-label="Синхронізувати зараз"
    >
      {error ? <CloudOff /> : <Cloud />}
      {status}
      {phone ? ' · Телефон' : ''}
      <RefreshCw />
    </button>
  )
}
