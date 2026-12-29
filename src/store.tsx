import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { can } from './lib/access.ts'
import { answerQuestion } from './lib/agent.ts'
import { todayISO, uid } from './lib/format.ts'
import {
  captureInquiry,
  mutateApprovePrice,
  mutateCancelDeal,
  mutateConsignor,
  mutateInstagramAddon,
  mutatePostApprove,
  mutatePostDraft,
  mutatePostPosted,
  mutatePostWithdraw,
  mutateRescheduleTask,
  mutateDeal,
  mutateDeliver,
  mutateIssueInvoice,
  mutateVoidInvoice,
  mutateLead,
  mutateMoney,
  mutatePayment,
  mutatePublish,
  mutateRecord,
  mutateRefund,
  mutateReject,
  mutateReviseDeal,
  mutateRunRules,
  mutateSettings,
  mutateStaff,
  mutateTask,
  mutateToggleRule,
  mutateToggleTask,
  mutateVehicle,
  mutateVerify,
  type LeadInput,
  type TaskInput,
  type VehicleInput,
} from './lib/mutations.ts'
import { isPublic } from './lib/selectors.ts'
import { SUMMARY_REWRITES } from './lib/rewrites.ts'
import { createSeed, USERS } from './lib/seed.ts'
import type { Consignor, DB, MoneyType, RecordBucket, Session } from './lib/types.ts'

const DB_KEY = 'legit-autoos-app-v1'
const SESSION_KEY = 'legit-autoos-session-v1'
const COMPARE_KEY = 'legit-autoos-compare'
/** About 120 bytes an entry, so the full log stays well inside the browser's storage quota. */
const AUDIT_LIMIT = 2000

type Toast = { id: string; text: string; tone: 'ok' | 'error' }
type ConfirmState = { title: string; body: string; onYes: () => void }

const STORAGE_FULL = 'This browser has run out of space for the workspace, so the change was not saved. Nothing was lost. Ask the CEO to export reports, then reset the sample data in Settings.'

/** Write to localStorage. Returns false instead of throwing when the browser refuses (storage full or blocked). */
function persist(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

/** Parse and migrate a stored workspace. Returns null when there is nothing usable. */
function parseDb(raw: string | null): DB | null {
  try {
    if (raw) {
      const parsed = JSON.parse(raw) as { version?: number; vehicles?: unknown; settings?: unknown }
      if ((parsed.version === 4 || parsed.version === 5 || parsed.version === 6) && Array.isArray(parsed.vehicles) && parsed.settings) {
        const next = parsed as DB
        if (!Array.isArray(next.invoices)) next.invoices = []
        if (!Array.isArray(next.consignors)) next.consignors = []
        if (!Array.isArray(next.posts)) next.posts = []
        if (!next.settings.addons) next.settings.addons = { instagram: false, instagramHandle: '' }
        if (next.settings?.business === 'Legit Luxury Naija Cars') next.settings.business = 'Legit Luxury NaijaCars'
        for (const vehicle of next.vehicles) {
          const rewrite = SUMMARY_REWRITES[vehicle.id]
          if (rewrite && vehicle.summary === rewrite.from) vehicle.summary = rewrite.to
        }
        next.version = 6
        return next
      }
    }
  } catch {
    /* unreadable: the caller decides what to fall back to */
  }
  return null
}

function loadDb(): DB {
  const stored = parseDb(localStorage.getItem(DB_KEY))
  if (stored) return stored
  const fresh = createSeed()
  persist(DB_KEY, fresh)
  return fresh
}

/** The display name follows the linked staff record, so a rename in People carries into the sign-in. */
function sessionFor(user: (typeof USERS)[number], db: DB): Session {
  const staff = user.staffId ? db.staff.find((person) => person.id === user.staffId) : undefined
  return { id: user.id, name: staff?.name ?? user.name, email: user.email, role: user.role, staffId: user.staffId }
}

function loadSession(db: DB): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Session
    const user = USERS.find((item) => item.id === parsed.id)
    if (!user) return null
    return sessionFor(user, db)
  } catch {
    return null
  }
}

function loadCompare(): string[] {
  try {
    const raw = sessionStorage.getItem(COMPARE_KEY)
    const parsed = raw ? (JSON.parse(raw) as unknown) : []
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === 'string') : []
  } catch {
    return []
  }
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [db, setDb] = useState<DB>(loadDb)
  const [session, setSession] = useState<Session | null>(() => loadSession(db))
  const [toast, setToast] = useState<Toast | null>(null)
  const [confirm, setConfirm] = useState<ConfirmState | null>(null)
  const [compareIds, setCompareIds] = useState<string[]>(loadCompare)
  const dbRef = useRef(db)
  const sessionRef = useRef(session)
  dbRef.current = db
  sessionRef.current = session

  const compare = useMemo(
    () =>
      compareIds.filter((id) => {
        const vehicle = db.vehicles.find((item) => item.id === id)
        return Boolean(vehicle && isPublic(vehicle))
      }),
    [compareIds, db.vehicles],
  )

  useEffect(() => {
    try {
      sessionStorage.setItem(COMPARE_KEY, JSON.stringify(compare))
    } catch {
      /* compare still works for this visit */
    }
  }, [compare])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 3200)
    return () => window.clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    if (!session?.staffId) return
    const staff = db.staff.find((person) => person.id === session.staffId)
    if (staff && staff.status === 'Active') {
      if (staff.name !== session.name) {
        const renamed = { ...session, name: staff.name }
        persist(SESSION_KEY, renamed)
        setSession(renamed)
      }
      return
    }
    localStorage.removeItem(SESSION_KEY)
    setSession(null)
    setToast({ id: uid('N'), text: 'This account is deactivated.', tone: 'error' })
  }, [db.staff, session])

  useEffect(() => {
    if (!confirm) return
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setConfirm(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [confirm])

  // Keep every open tab on the same workspace: another tab's save arrives here instead of being overwritten.
  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (event.storageArea !== localStorage) return
      if (event.key === DB_KEY) {
        const next = parseDb(event.newValue)
        if (!next) return
        dbRef.current = next
        setDb(next)
      }
      if (event.key === SESSION_KEY) setSession(loadSession(dbRef.current))
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  /** The newest saved workspace, in case another tab wrote after this one last rendered. */
  function latest() {
    return parseDb(localStorage.getItem(DB_KEY)) ?? dbRef.current
  }

  function notify(text: string, tone: 'ok' | 'error' = 'ok') {
    setToast({ id: uid('N'), text, tone })
  }

  function askConfirm(title: string, body: string, onYes: () => void) {
    setConfirm({ title, body, onYes })
  }

  function apply(run: (draft: DB, actor: Session) => { ok: true; audit: string } | { ok: false; error: string }) {
    const actor = sessionRef.current
    if (!actor) return 'Sign in to continue.'
    const next = structuredClone(latest())
    const result = run(next, actor)
    if (!result.ok) return result.error
    next.audit.unshift({
      id: uid('A'),
      time: new Date().toLocaleString('en-NG', { timeZone: 'Africa/Lagos' }),
      action: result.audit,
      actor: actor.name,
    })
    next.audit = next.audit.slice(0, AUDIT_LIMIT)
    if (!persist(DB_KEY, next)) return STORAGE_FULL
    dbRef.current = next
    setDb(next)
    return null
  }

  function login(email: string, password: string) {
    const user = USERS.find((item) => item.email.toLowerCase() === email.trim().toLowerCase() && item.password === password)
    if (!user) return 'Those credentials do not match a demo account.'
    if (user.staffId) {
      const staff = dbRef.current.staff.find((person) => person.id === user.staffId)
      if (!staff || staff.status !== 'Active') return 'This account is deactivated.'
    }
    const next = sessionFor(user, dbRef.current)
    if (!persist(SESSION_KEY, next)) return STORAGE_FULL
    setSession(next)
    return null
  }

  function logout() {
    localStorage.removeItem(SESSION_KEY)
    setSession(null)
  }

  function toggleCompare(id: string) {
    if (compareIds.includes(id)) {
      setCompareIds(compareIds.filter((item) => item !== id))
      return
    }
    if (compare.length >= 3) {
      notify('Compare up to 3 vehicles.', 'error')
      return
    }
    setCompareIds([...compare, id])
  }

  function clearCompare() {
    setCompareIds([])
  }

  function saveVehicle(input: VehicleInput, id?: string) {
    return apply((draft, actor) => mutateVehicle(draft, actor, input, id))
  }
  function publishVehicle(id: string) {
    return apply((draft, actor) => mutatePublish(draft, actor, id))
  }
  function approvePrice(id: string) {
    return apply((draft, actor) => mutateApprovePrice(draft, actor, id))
  }
  function saveLead(input: LeadInput, id?: string) {
    return apply((draft, actor) => mutateLead(draft, actor, input, id))
  }
  function createDeal(input: { leadId: string; vehicleId: string; amount: number }) {
    return apply((draft, actor) => mutateDeal(draft, actor, input))
  }
  function reviseDeal(id: string, amount: number) {
    return apply((draft, actor) => mutateReviseDeal(draft, actor, id, amount))
  }
  function submitPayment(dealId: string, input: { amount: number; ref: string }) {
    return apply((draft, actor) => mutatePayment(draft, actor, dealId, input))
  }
  function submitRefund(dealId: string, input: { amount: number; ref: string }) {
    return apply((draft, actor) => mutateRefund(draft, actor, dealId, input))
  }
  function verifyMoney(id: string) {
    return apply((draft, actor) => mutateVerify(draft, actor, id))
  }
  function rejectMoney(id: string) {
    return apply((draft, actor) => mutateReject(draft, actor, id))
  }
  function deliverDeal(id: string) {
    return apply((draft, actor) => mutateDeliver(draft, actor, id))
  }
  function issueInvoice(dealId: string) {
    return apply((draft, actor) => mutateIssueInvoice(draft, actor, dealId))
  }
  function voidInvoice(id: string) {
    return apply((draft, actor) => mutateVoidInvoice(draft, actor, id))
  }
  function cancelDeal(id: string) {
    return apply((draft, actor) => mutateCancelDeal(draft, actor, id))
  }
  function saveMoney(input: { type: MoneyType; category: string; amount: number; ref: string }) {
    return apply((draft, actor) => mutateMoney(draft, actor, input))
  }
  function saveStaff(input: { name: string; role: string; status: 'Active' | 'Inactive'; target: number; email: string }, id?: string) {
    return apply((draft, actor) => mutateStaff(draft, actor, input, id))
  }
  function saveTask(input: TaskInput) {
    return apply((draft, actor) => mutateTask(draft, actor, input))
  }
  function rescheduleTask(id: string, due: string, time: string) {
    return apply((draft, actor) => mutateRescheduleTask(draft, actor, id, due, time))
  }
  /** Record that reminder alerts have fired. Not an audited business action, so it skips the audit log. */
  function markAlerted(ids: string[]) {
    if (ids.length === 0) return
    const next = structuredClone(latest())
    for (const task of next.tasks) if (ids.includes(task.id)) task.alerted = true
    // Even if the flag cannot be saved, keep it in memory so the alert does not repeat every check.
    persist(DB_KEY, next)
    dbRef.current = next
    setDb(next)
  }
  function saveConsignor(input: Omit<Consignor, 'id'>, id?: string) {
    return apply((draft, actor) => mutateConsignor(draft, actor, input, id))
  }
  function setInstagramAddon(enabled: boolean, handle: string) {
    return apply((draft, actor) => mutateInstagramAddon(draft, actor, enabled, handle))
  }
  function savePost(input: { vehicleId: string; caption: string }, id?: string) {
    return apply((draft, actor) => mutatePostDraft(draft, actor, input, id))
  }
  function approvePost(id: string) {
    return apply((draft, actor) => mutatePostApprove(draft, actor, id))
  }
  function markPosted(id: string, link: string) {
    return apply((draft, actor) => mutatePostPosted(draft, actor, id, link))
  }
  function withdrawPost(id: string) {
    return apply((draft, actor) => mutatePostWithdraw(draft, actor, id))
  }
  function toggleTask(id: string) {
    return apply((draft, actor) => mutateToggleTask(draft, actor, id))
  }
  function toggleRule(id: string) {
    return apply((draft, actor) => mutateToggleRule(draft, actor, id))
  }
  function runRules() {
    return apply((draft, actor) => mutateRunRules(draft, actor, todayISO()))
  }
  function saveRecord(bucket: RecordBucket, values: Record<string, string | number>, id?: string) {
    return apply((draft, actor) => mutateRecord(draft, actor, bucket, values, id))
  }
  function saveSettings(business: string, threshold: number) {
    return apply((draft, actor) => mutateSettings(draft, actor, business, threshold))
  }

  function inquiry(input: { name: string; contact: string; note: string; vehicleId: string; kind: string }) {
    const next = structuredClone(latest())
    const result = captureInquiry(next, input)
    if (!result.ok) return result.error
    next.audit.unshift({
      id: uid('A'),
      time: new Date().toLocaleString('en-NG', { timeZone: 'Africa/Lagos' }),
      action: result.audit,
      actor: sessionRef.current?.name ?? 'Marketplace',
    })
    next.audit = next.audit.slice(0, AUDIT_LIMIT)
    if (!persist(DB_KEY, next)) return 'We could not save your enquiry on this device. Please call or message the dealership directly.'
    dbRef.current = next
    setDb(next)
    return null
  }

  function ask(question: string) {
    if (sessionRef.current?.role !== 'CEO') return 'The executive agent is limited to the CEO.'
    const text = question.trim()
    if (!text) return 'Enter a question.'
    const answer = answerQuestion(dbRef.current, text, todayISO())
    return apply((draft) => {
      draft.chat.push({ role: 'user', text }, { role: 'assistant', text: answer })
      draft.chat = draft.chat.slice(-40)
      return { ok: true, audit: 'Executive agent query' }
    })
  }

  function resetDemo() {
    const actor = sessionRef.current
    if (!actor || !can(actor.role, 'settings.write')) return 'Only the CEO can reset the demo.'
    const next = createSeed()
    next.audit.unshift({
      id: uid('A'),
      time: new Date().toLocaleString('en-NG', { timeZone: 'Africa/Lagos' }),
      action: 'Demo data reset',
      actor: actor.name,
    })
    if (!persist(DB_KEY, next)) return 'This browser would not save the sample workspace. Clear site data for this page and try again.'
    dbRef.current = next
    setDb(next)
    return null
  }

  const value = {
    db,
    session,
    compare,
    login,
    logout,
    notify,
    askConfirm,
    toggleCompare,
    clearCompare,
    saveVehicle,
    publishVehicle,
    approvePrice,
    saveLead,
    createDeal,
    reviseDeal,
    submitPayment,
    submitRefund,
    verifyMoney,
    rejectMoney,
    deliverDeal,
    cancelDeal,
    issueInvoice,
    voidInvoice,
    saveMoney,
    saveStaff,
    saveTask,
    rescheduleTask,
    markAlerted,
    saveConsignor,
    setInstagramAddon,
    savePost,
    approvePost,
    markPosted,
    withdrawPost,
    toggleTask,
    toggleRule,
    runRules,
    saveRecord,
    saveSettings,
    inquiry,
    ask,
    resetDemo,
  }

  return (
    <AppContext.Provider value={value}>
      {children}
      {toast && (
        <div className={toast.tone === 'error' ? 'toast error' : 'toast'} role="status">
          {toast.text}
        </div>
      )}
      {confirm && (
        <div className="modal-back" onMouseDown={() => setConfirm(null)}>
          <div
            className="modal confirm"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-title"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <h2 id="confirm-title">{confirm.title}</h2>
            <p>{confirm.body}</p>
            <div className="actions">
              <button className="btn ghost" type="button" onClick={() => setConfirm(null)}>
                Back
              </button>
              <button
                className="btn primary"
                type="button"
                onClick={() => {
                  const run = confirm.onYes
                  setConfirm(null)
                  run()
                }}
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}
    </AppContext.Provider>
  )
}

type AppContextValue = {
  db: DB
  session: Session | null
  compare: string[]
  login: (email: string, password: string) => string | null
  logout: () => void
  notify: (text: string, tone?: 'ok' | 'error') => void
  askConfirm: (title: string, body: string, onYes: () => void) => void
  toggleCompare: (id: string) => void
  clearCompare: () => void
  saveVehicle: (input: VehicleInput, id?: string) => string | null
  publishVehicle: (id: string) => string | null
  approvePrice: (id: string) => string | null
  saveLead: (input: LeadInput, id?: string) => string | null
  createDeal: (input: { leadId: string; vehicleId: string; amount: number }) => string | null
  reviseDeal: (id: string, amount: number) => string | null
  submitPayment: (dealId: string, input: { amount: number; ref: string }) => string | null
  submitRefund: (dealId: string, input: { amount: number; ref: string }) => string | null
  verifyMoney: (id: string) => string | null
  rejectMoney: (id: string) => string | null
  deliverDeal: (id: string) => string | null
  cancelDeal: (id: string) => string | null
  issueInvoice: (dealId: string) => string | null
  voidInvoice: (id: string) => string | null
  saveMoney: (input: { type: MoneyType; category: string; amount: number; ref: string }) => string | null
  saveStaff: (input: { name: string; role: string; status: 'Active' | 'Inactive'; target: number; email: string }, id?: string) => string | null
  saveTask: (input: TaskInput) => string | null
  rescheduleTask: (id: string, due: string, time: string) => string | null
  markAlerted: (ids: string[]) => void
  saveConsignor: (input: Omit<Consignor, 'id'>, id?: string) => string | null
  setInstagramAddon: (enabled: boolean, handle: string) => string | null
  savePost: (input: { vehicleId: string; caption: string }, id?: string) => string | null
  approvePost: (id: string) => string | null
  markPosted: (id: string, link: string) => string | null
  withdrawPost: (id: string) => string | null
  toggleTask: (id: string) => string | null
  toggleRule: (id: string) => string | null
  runRules: () => string | null
  saveRecord: (bucket: RecordBucket, values: Record<string, string | number>, id?: string) => string | null
  saveSettings: (business: string, threshold: number) => string | null
  inquiry: (input: { name: string; contact: string; note: string; vehicleId: string; kind: string }) => string | null
  ask: (question: string) => string | null
  resetDemo: () => string | null
}

const AppContext = createContext<AppContextValue | null>(null)

export function useApp() {
  const context = useContext(AppContext)
  if (!context) throw new Error('useApp must be used inside AppProvider')
  return context
}
