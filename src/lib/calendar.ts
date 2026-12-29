import type { Task } from './types.ts'

/** Lagos is UTC+1 all year (no daylight saving), so a Lagos date and time convert to UTC by taking an hour off. */
function utcStamp(date: string, time: string, plusMinutes = 0) {
  const [year = 1970, month = 1, day = 1] = date.split('-').map(Number)
  const [hour = 0, minute = 0] = time.split(':').map(Number)
  const at = new Date(Date.UTC(year, month - 1, day, hour - 1, minute + plusMinutes))
  return at.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
}

/** Escape text for an iCalendar property value (RFC 5545 §3.3.11). */
function text(value: string) {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
}

/** Fold lines longer than 75 octets (UTF-8 bytes, not characters), as calendar apps expect. */
function fold(line: string) {
  const encoder = new TextEncoder()
  const parts: string[] = []
  let current = ''
  let size = 0
  for (const char of line) {
    const bytes = encoder.encode(char).length
    const limit = parts.length === 0 ? 75 : 74 // continuation lines start with a space
    if (size + bytes > limit) {
      parts.push(current)
      current = ''
      size = 0
    }
    current += char
    size += bytes
  }
  parts.push(current)
  return parts.join('\r\n ')
}

/**
 * One calendar event with an alarm at the reminder's time. Opened on a phone, it goes into the
 * phone's own calendar, which rings even when the browser is closed.
 */
export function reminderIcs(task: Task, business: string) {
  if (!task.time) return null
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Legit AutoOS//Reminders//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${task.id}@legit-autoos`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')}`,
    `DTSTART:${utcStamp(task.due, task.time)}`,
    `DTEND:${utcStamp(task.due, task.time, 15)}`,
    `SUMMARY:${text(task.title)}`,
    `DESCRIPTION:${text([task.contact ? `Contact: ${task.contact}` : '', `${business} reminder`].filter(Boolean).join('\n'))}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${text(task.title)}`,
    'TRIGGER:PT0M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  return `${lines.map(fold).join('\r\n')}\r\n`
}

export function downloadReminder(task: Task, business: string) {
  const ics = reminderIcs(task, business)
  if (!ics) return false
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }))
  link.download = `${task.title.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'reminder'}.ics`
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  return true
}
