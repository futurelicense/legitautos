import { useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Badge, ContactLink, DataTable, Field, Modal, PageHead, saved } from '../../components/ui.tsx'
import { downloadReminder } from '../../lib/calendar.ts'
import { clockLabel, hay, lagosNow, prettyDate, todayISO } from '../../lib/format.ts'
import { taskLabel, visibleTasks } from '../../lib/selectors.ts'
import { USERS } from '../../lib/seed.ts'
import type { Task } from '../../lib/types.ts'
import { useApp } from '../../store.tsx'

const CEO_NAME = USERS.find((user) => user.role === 'CEO')?.name ?? 'CEO'

export function TasksPage() {
  const { db, session, saveTask, toggleTask, rescheduleTask, notify } = useApp()
  const [params] = useSearchParams()
  const focus = db.tasks.find((task) => task.id === params.get('task'))
  const [query, setQuery] = useState(focus?.title ?? '')
  const [filter, setFilter] = useState('All')
  const [open, setOpen] = useState(false)
  const [moving, setMoving] = useState<Task | null>(null)
  if (!session) return null
  const today = todayISO()
  const rows = visibleTasks(db, session)
    .filter((task) => {
      const label = taskLabel(task, today)
      const statusMatch =
        filter === 'All' ||
        label === filter ||
        task.status === filter ||
        (filter === 'Reminders' && Boolean(task.time) && task.status === 'Open')
      return statusMatch && hay(task, query)
    })
    .sort((a, b) =>
      a.status === b.status
        ? `${a.due}T${a.time ?? '23:59'}`.localeCompare(`${b.due}T${b.time ?? '23:59'}`)
        : a.status === 'Open'
          ? -1
          : 1,
    )
  const staff = db.staff.filter((person) => person.status === 'Active')
  const owners = [CEO_NAME, ...staff.map((person) => person.name)]
  const now = lagosNow().stamp
  const nextUp = visibleTasks(db, session)
    .filter((task) => task.status === 'Open' && task.time && `${task.due}T${task.time}` >= now)
    .sort((a, b) => `${a.due}T${a.time}`.localeCompare(`${b.due}T${b.time}`))[0]

  return (
    <>
      <PageHead
        title="Tasks and reminders"
        lede={
          nextUp?.time
            ? `Next reminder: ${nextUp.title}, ${prettyDate(nextUp.due)} at ${clockLabel(nextUp.time)}.`
            : session.role === 'CEO'
              ? 'Every open commitment in the dealership. Give a task a time and it becomes a reminder with an alert.'
              : 'Work assigned to you. Give a task a time and it becomes a reminder with an alert.'
        }
        action={
          <button className="btn primary" type="button" onClick={() => setOpen(true)}>
            New task or reminder
          </button>
        }
      />
      <AlertPermission />
      <div className="toolbar">
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search tasks" aria-label="Search tasks" />
        <select value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Task status">
          {['All', 'Reminders', 'Open', 'Due now', 'Overdue', 'Done'].map((item) => (
            <option key={item}>{item}</option>
          ))}
        </select>
      </div>
      <DataTable
        headers={['Task', 'Contact', 'Owner', 'When', 'Status', 'Action']}
        rows={rows.map((task) => {
          const label = taskLabel(task, today)
          const mine = session.role === 'CEO' || task.owner === session.name
          return [
            task.title,
            task.contact ? <ContactLink key="contact" value={task.contact} /> : '—',
            task.owner,
            <span key="when">
              {prettyDate(task.due)}
              {task.time && <strong className="when-time"> · {clockLabel(task.time)}</strong>}
            </span>,
            <Badge key={task.id} value={label} />,
            mine ? (
              <div className="actions" key="actions">
                <button
                  className="btn small"
                  type="button"
                  onClick={() => saved(toggleTask(task.id), notify, task.status === 'Open' ? 'Task completed' : 'Task reopened')}
                >
                  {task.status === 'Open' ? 'Complete' : 'Reopen'}
                </button>
                {task.status === 'Open' && (
                  <button className="btn small ghost" type="button" onClick={() => setMoving(task)}>
                    Reschedule
                  </button>
                )}
                {task.status === 'Open' && task.time && (
                  <button
                    className="btn small ghost"
                    type="button"
                    title="Adds this reminder to your phone or computer calendar, which alarms even when the browser is closed"
                    onClick={() => downloadReminder(task, db.settings.business)}
                  >
                    Add to calendar
                  </button>
                )}
              </div>
            ) : (
              '—'
            ),
          ]
        })}
      />
      {open && (
        <Modal title="New task or reminder" onClose={() => setOpen(false)}>
          <form
            onSubmit={(event: FormEvent<HTMLFormElement>) => {
              event.preventDefault()
              const data = new FormData(event.currentTarget)
              const time = String(data.get('time') ?? '')
              const error = saveTask({
                title: String(data.get('title') ?? ''),
                owner: String(data.get('owner') ?? ''),
                due: String(data.get('due') ?? ''),
                time,
                contact: String(data.get('contact') ?? ''),
              })
              if (saved(error, notify, time ? `Reminder set for ${clockLabel(time)}` : 'Task assigned')) setOpen(false)
            }}
          >
            <div className="form-grid">
              <Field label="What to do">
                <input name="title" required placeholder="Call the driver, contact a client" />
              </Field>
              <Field label="Who to contact (optional)">
                <input name="contact" placeholder="Name and phone number" />
              </Field>
              <Field label="Assigned to">
                <select name="owner" defaultValue={owners.includes(session.name) ? session.name : owners[0]}>
                  {owners.map((name) => (
                    <option key={name} value={name}>
                      {name === session.name ? `${name} (me)` : name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Date">
                <input name="due" type="date" required defaultValue={today} />
              </Field>
              <Field label="Time, Lagos (set a time to get an alert)">
                <input name="time" type="time" />
              </Field>
            </div>
            <p className="muted">
              The alert goes to the person assigned while they have the workspace open in a browser. On a phone, or for early-morning
              reminders, use Add to calendar on the reminder so the phone's own calendar rings even when the browser is closed. Check am
              or pm before you save.
            </p>
            <button className="btn primary" type="submit">
              Save
            </button>
          </form>
        </Modal>
      )}
      {moving && (
        <Modal title="Reschedule" onClose={() => setMoving(null)}>
          <form
            onSubmit={(event: FormEvent<HTMLFormElement>) => {
              event.preventDefault()
              const data = new FormData(event.currentTarget)
              const error = rescheduleTask(moving.id, String(data.get('due') ?? ''), String(data.get('time') ?? ''))
              if (saved(error, notify, 'Rescheduled')) setMoving(null)
            }}
          >
            <p>{moving.title}</p>
            <div className="form-grid">
              <Field label="Date">
                <input name="due" type="date" required defaultValue={moving.due} />
              </Field>
              <Field label="Time, Lagos (leave blank for no alert)">
                <input name="time" type="time" defaultValue={moving.time ?? ''} />
              </Field>
            </div>
            <button className="btn primary" type="submit">
              Save
            </button>
          </form>
        </Modal>
      )}
    </>
  )
}

function AlertPermission() {
  const supported = typeof Notification !== 'undefined'
  const [state, setState] = useState<NotificationPermission>(supported ? Notification.permission : 'denied')
  if (!supported || state === 'granted') return null
  return (
    <p className="notice">
      {state === 'denied'
        ? 'Desktop alerts are blocked in this browser. Reminders still appear inside the workspace with a sound.'
        : 'Allow desktop alerts so a reminder reaches you even when this tab is in the background. On a phone, use Add to calendar on each reminder.'}{' '}
      {state === 'default' && (
        <button className="btn small" type="button" onClick={() => void Notification.requestPermission().then(setState)}>
          Allow alerts
        </button>
      )}
    </p>
  )
}
