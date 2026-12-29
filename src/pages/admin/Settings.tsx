import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { PageHead, saved } from '../../components/ui.tsx'
import { useApp } from '../../store.tsx'

export function SettingsPage() {
  const { db, saveSettings, setInstagramAddon, resetDemo, notify, askConfirm } = useApp()
  const addons = db.settings.addons
  const [allAudit, setAllAudit] = useState(false)

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const error = saveSettings(String(data.get('business') ?? ''), Number(data.get('threshold')))
    saved(error, notify, 'Settings saved')
  }

  return (
    <>
      <PageHead title="Workspace settings" lede="Demo preferences for this browser. Reset restores the sample dealership." />
      <div className="split">
        <section className="card">
          <h2>Configuration</h2>
          <form key={`${db.settings.business}-${db.settings.threshold}`} onSubmit={onSubmit}>
            <div className="form-grid">
              <label className="field">
                <span>Business name</span>
                <input name="business" defaultValue={db.settings.business} required />
              </label>
              <label className="field">
                <span>Stock aging threshold (days)</span>
                <input name="threshold" type="number" min={1} max={365} defaultValue={db.settings.threshold} required />
              </label>
            </div>
            <button className="btn primary" type="submit">
              Save settings
            </button>
          </form>
          <p className="muted" style={{ margin: '14px 0' }}>
            Records stay in this browser. There is no production password store and no multi-branch tenancy yet.
          </p>
          <button
            className="btn danger"
            type="button"
            onClick={() =>
              askConfirm('Reset sample data', 'This replaces inventory, leads, deals, and tasks with the original demo.', () => {
                const error = resetDemo()
                saved(error, notify, 'Sample data restored')
              })
            }
          >
            Reset sample data
          </button>
          <h2 style={{ marginTop: 28 }}>Add-ons</h2>
          <form
            key={`${addons.instagram}-${addons.instagramHandle}`}
            onSubmit={(event: FormEvent<HTMLFormElement>) => {
              event.preventDefault()
              const data = new FormData(event.currentTarget)
              const enabled = data.get('instagram') === 'on'
              const error = setInstagramAddon(enabled, String(data.get('handle') ?? ''))
              saved(error, notify, enabled ? 'Instagram add-on on' : 'Instagram add-on off')
            }}
          >
            <label className="check">
              <input type="checkbox" name="instagram" defaultChecked={addons.instagram} /> Instagram publishing
            </label>
            <p className="muted">
              Prepare Instagram posts from public listings, with CEO approval before anything goes out. Adds an Instagram page for the CEO and
              Operations. {addons.instagram && <Link to="/app/social">Open Instagram</Link>}
            </p>
            <div className="form-grid">
              <label className="field">
                <span>Instagram handle</span>
                <input name="handle" defaultValue={addons.instagramHandle} placeholder="legitluxurycars" />
              </label>
            </div>
            <button className="btn" type="submit">
              Save add-ons
            </button>
          </form>
        </section>
        <section className="card">
          <h2>Audit activity</h2>
          {db.audit.length === 0 && <p className="muted">No audit entries yet.</p>}
          {db.audit.length > 0 && (
            <p className="muted">
              {db.audit.length.toLocaleString('en-NG')} {db.audit.length === 1 ? 'entry' : 'entries'} kept in this browser, newest first. The
              log holds the latest 2,000.
            </p>
          )}
          {(allAudit ? db.audit : db.audit.slice(0, 50)).map((entry) => (
            <div className="rowline" key={entry.id}>
              <span>
                {entry.action}
                <small className="muted"> · {entry.actor}</small>
              </span>
              <small className="muted">{entry.time}</small>
            </div>
          ))}
          {db.audit.length > 50 && (
            <button className="btn small" type="button" style={{ marginTop: 12 }} onClick={() => setAllAudit(!allAudit)}>
              {allAudit ? 'Show the latest 50' : `Show all ${db.audit.length.toLocaleString('en-NG')}`}
            </button>
          )}
        </section>
      </div>
    </>
  )
}
