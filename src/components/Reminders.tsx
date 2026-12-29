import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { clockLabel, lagosNow, prettyDate } from '../lib/format.ts'
import { dueReminders } from '../lib/selectors.ts'
import { useApp } from '../store.tsx'
import { ContactLink, saved } from './ui.tsx'

const CHECK_EVERY_MS = 15_000
const RUNG_KEY = 'legit-autoos-rung'

type Alertable = { id: string; due: string; time?: string }

/** One reminder occurrence. Snoozing changes the time, so a snoozed reminder counts as a new one. */
function ringKey(task: Alertable) {
  return `${task.id}@${task.due}T${task.time ?? ''}`
}

/**
 * Claim the right to ring for these reminders, so that with several tabs open only one plays the
 * chime and shows the desktop notification. The check-and-set runs under a Web Lock, which makes it
 * atomic across tabs; without Web Locks each tab rings, as before.
 */
async function claimRing(keys: string[]): Promise<string[]> {
  const claim = () => {
    let rung: Record<string, number> = {}
    try {
      rung = JSON.parse(localStorage.getItem(RUNG_KEY) ?? '{}') as Record<string, number>
    } catch {
      rung = {}
    }
    const won = keys.filter((key) => !(key in rung))
    const now = Date.now()
    for (const key of won) rung[key] = now
    for (const [key, at] of Object.entries(rung)) if (now - at > 3 * 86_400_000) delete rung[key]
    try {
      localStorage.setItem(RUNG_KEY, JSON.stringify(rung))
    } catch {
      /* storage full: ring anyway rather than stay silent */
    }
    return won
  }
  if (typeof navigator !== 'undefined' && navigator.locks) {
    return navigator.locks.request('legit-autoos-ring', claim)
  }
  return claim()
}

/**
 * Watches the signed-in person's reminders and raises an alert when one is due:
 * an in-app panel in every open tab, and a short chime plus a desktop notification (when allowed)
 * from one tab only. It runs only while the workspace is open in a browser; there is no server.
 */
export function ReminderAlerts() {
  const { db, session, markAlerted, toggleTask, rescheduleTask, notify } = useApp()
  const [ringing, setRinging] = useState<string[]>([])
  const latest = useRef({ db, session, markAlerted })
  // Reminders that had already alerted before this tab opened stay quiet here.
  const [seen] = useState(() => new Set(db.tasks.filter((task) => task.alerted).map(ringKey)))

  useEffect(() => {
    latest.current = { db, session, markAlerted }
  })

  // Show the panel in this tab whenever one of my reminders newly alerts, whichever tab marked it.
  useEffect(() => {
    if (!session) return
    const fresh = db.tasks.filter(
      (task) => task.owner === session.name && task.status === 'Open' && task.time && task.alerted && !seen.has(ringKey(task)),
    )
    if (fresh.length === 0) return
    for (const task of fresh) seen.add(ringKey(task))
    setRinging((list) => [...list, ...fresh.map((task) => task.id).filter((id) => !list.includes(id))])
  }, [db.tasks, session, seen])

  useEffect(() => {
    function check() {
      const { db: current, session: who, markAlerted: mark } = latest.current
      if (!who) return
      const due = dueReminders(current, who)
      if (due.length === 0) return
      mark(due.map((task) => task.id))
      void claimRing(due.map(ringKey)).then((won) => {
        const mine = due.filter((task) => won.includes(ringKey(task)))
        if (mine.length === 0) return
        chime()
        if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
        for (const task of mine) {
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
      })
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

  // Done or snoozed in any tab clears the panel everywhere: the task is no longer open, or no longer alerted.
  const tasks = ringing
    .map((id) => db.tasks.find((task) => task.id === id))
    .filter((task) => task && task.status === 'Open' && task.alerted)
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
