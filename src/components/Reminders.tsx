import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { clockLabel, lagosNow, prettyDate } from '../lib/format.ts'
import { dueReminders } from '../lib/selectors.ts'
import { useApp } from '../store.tsx'
import { ContactLink, saved } from './ui.tsx'

const CHECK_EVERY_MS = 15_000

/**
 * Watches the signed-in person's reminders and raises an alert when one is due:
 * an in-app panel, a short chime, and a desktop notification when allowed.
 * It runs only while the workspace is open in a browser tab; there is no server to push alerts.
 */
export function ReminderAlerts() {
  const { db, session, markAlerted, toggleTask, rescheduleTask, notify } = useApp()
  const [ringing, setRinging] = useState<string[]>([])
  const latest = useRef({ db, session, markAlerted })

  useEffect(() => {
    latest.current = { db, session, markAlerted }
  })

  useEffect(() => {
    function check() {
      const { db: current, session: who, markAlerted: mark } = latest.current
      if (!who) return
      const due = dueReminders(current, who)
      if (due.length === 0) return
      mark(due.map((task) => task.id))
      setRinging((list) => [...list, ...due.map((task) => task.id).filter((id) => !list.includes(id))])
      chime()
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        for (const task of due) {
          try {
            new Notification(`Reminder · ${task.time ? clockLabel(task.time) : ''}`, {
              body: [task.title, task.contact].filter(Boolean).join('\n'),
              tag: task.id,
              requireInteraction: true,
            })
          } catch {
            // Android Chrome only allows notifications from a service worker. The in-app alert and chime still run.
          }
        }
      }
    }
    check()
    const timer = window.setInterval(check, CHECK_EVERY_MS)
    const onVisible = () => document.visibilityState === 'visible' && check()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  const tasks = ringing.map((id) => db.tasks.find((task) => task.id === id)).filter((task) => task && task.status === 'Open')
  if (!session || tasks.length === 0) return null
  const dismiss = (id: string) => setRinging((list) => list.filter((item) => item !== id))
  return (
    <aside className="reminder-stack" role="alert" aria-live="assertive">
      {tasks.map((task) =>
        task ? (
          <div className="reminder" key={task.id}>
            <p className="eyebrow">
              Reminder · {prettyDate(task.due)} {task.time ? clockLabel(task.time) : ''}
              {task.due < lagosNow().date ? ' · missed' : ''}
            </p>
            <strong>{task.title}</strong>
            {task.contact && (
              <p>
                <ContactLink value={task.contact} />
              </p>
            )}
            <div className="actions">
              <button
                className="btn small primary"
                type="button"
                onClick={() => {
                  if (saved(toggleTask(task.id), notify, 'Done')) dismiss(task.id)
                }}
              >
                Done
              </button>
              <button
                className="btn small"
                type="button"
                onClick={() => {
                  const later = lagosNow(10)
                  if (saved(rescheduleTask(task.id, later.date, later.time), notify, `Snoozed to ${clockLabel(later.time)}`)) dismiss(task.id)
                }}
              >
                Snooze 10 min
              </button>
              <Link className="btn small ghost" to={`/app/tasks?task=${task.id}`} onClick={() => dismiss(task.id)}>
                Open
              </Link>
            </div>
          </div>
        ) : null,
      )}
    </aside>
  )
}

function chime() {
  try {
    const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    const audio = new AudioCtx()
    ;[0, 0.28].forEach((offset, index) => {
      const tone = audio.createOscillator()
      const gain = audio.createGain()
      tone.frequency.value = index === 0 ? 880 : 1175
      gain.gain.setValueAtTime(0.0001, audio.currentTime + offset)
      gain.gain.exponentialRampToValueAtTime(0.25, audio.currentTime + offset + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + offset + 0.4)
      tone.connect(gain).connect(audio.destination)
      tone.start(audio.currentTime + offset)
      tone.stop(audio.currentTime + offset + 0.45)
    })
    window.setTimeout(() => void audio.close(), 1200)
  } catch {
    /* sound is a bonus; the visual alert still shows */
  }
}
