import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { VehicleMedia } from '../../components/CarArt.tsx'
import { Badge, DataTable, Field, Modal, PageHead, saved } from '../../components/ui.tsx'
import { can } from '../../lib/access.ts'
import { prettyDate } from '../../lib/format.ts'
import { isPublic, vehicleName } from '../../lib/selectors.ts'
import { personName } from '../../lib/seed.ts'
import { draftCaption } from '../../lib/social.ts'
import type { SocialPost } from '../../lib/types.ts'
import { useApp } from '../../store.tsx'

export function SocialPage() {
  const { db, session, savePost, approvePost, markPosted, withdrawPost, notify, askConfirm } = useApp()
  const [params, setParams] = useSearchParams()
  const [composing, setComposing] = useState<{ vehicleId: string; post?: SocialPost } | null>(() => {
    const id = params.get('vehicle')
    return id ? { vehicleId: id } : null
  })
  const [posting, setPosting] = useState<SocialPost | null>(null)
  const [filter, setFilter] = useState('Open')
  if (!session) return null
  const handle = db.settings.addons.instagramHandle
  const listed = db.vehicles.filter(isPublic)
  const busy = new Set(db.posts.filter((post) => post.status === 'Draft' || post.status === 'Approved').map((post) => post.vehicleId))
  const ready = listed.filter((vehicle) => !busy.has(vehicle.id))
  const rows = db.posts.filter((post) =>
    filter === 'All' ? true : filter === 'Open' ? post.status === 'Draft' || post.status === 'Approved' : post.status === filter,
  )

  function close() {
    setComposing(null)
    if (params.has('vehicle')) setParams({}, { replace: true })
  }

  return (
    <>
      <PageHead
        title="Instagram"
        lede={`Add-on. Turn a public listing into an Instagram post for ${handle ? `@${handle}` : 'the dealership page'}. Prepared here, approved by the CEO, then posted.`}
        action={
          can(session.role, 'social.draft') && ready.length > 0 ? (
            <button className="btn primary" type="button" onClick={() => setComposing({ vehicleId: ready[0]?.id ?? '' })}>
              New post
            </button>
          ) : undefined
        }
      />
      <section className="card ig-connect">
        <div>
          <h2>How posting works today</h2>
          <ol>
            <li>Operations or the CEO prepares the post from a car that is already listed on the public catalogue.</li>
            <li>The CEO approves it. Posts the CEO prepares are approved straight away.</li>
            <li>Copy the caption, download the photo, and post it in the Instagram app. Then record it here with the post link.</li>
          </ol>
        </div>
        <div className="ig-status">
          <Badge value="Not connected" tone="muted" />
          <p className="muted">
            Automatic publishing needs a Meta business connection and a small server. See the Instagram add-on brief. Until then this
            page does everything except press the Share button.
          </p>
        </div>
      </section>
      <div className="toolbar">
        <select value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Post status">
          {['Open', 'Draft', 'Approved', 'Posted', 'Withdrawn', 'All'].map((item) => (
            <option key={item}>{item}</option>
          ))}
        </select>
      </div>
      <DataTable
        headers={['Car', 'Prepared', 'Approved by', 'Status', 'Action']}
        rows={rows.map((post) => {
          const vehicle = db.vehicles.find((item) => item.id === post.vehicleId)
          const stillListed = Boolean(vehicle && isPublic(vehicle))
          const open = post.status === 'Draft' || post.status === 'Approved'
          return [
            <span key="car">
              {vehicleName(db, post.vehicleId)}
              {open && !stillListed && <small className="muted"> · no longer on the public list</small>}
            </span>,
            `${prettyDate(post.createdOn)} · ${personName(post.createdBy)}`,
            post.approvedBy ? personName(post.approvedBy) : '—',
            post.status === 'Posted' && post.link ? (
              <a key="status" href={post.link} target="_blank" rel="noreferrer">
                <Badge value="Posted" />
              </a>
            ) : (
              <Badge key="status" value={post.status} />
            ),
            <div className="actions" key="actions">
              {open && can(session.role, 'social.draft') && (
                <button className="btn small" type="button" onClick={() => setComposing({ vehicleId: post.vehicleId, post })}>
                  {post.status === 'Approved' ? 'Open' : 'Edit'}
                </button>
              )}
              {post.status === 'Draft' && can(session.role, 'social.approve') && (
                <button className="btn small primary" type="button" onClick={() => saved(approvePost(post.id), notify, 'Post approved')}>
                  Approve
                </button>
              )}
              {post.status === 'Approved' && can(session.role, 'social.draft') && (
                <button className="btn small primary" type="button" onClick={() => setPosting(post)}>
                  Record as posted
                </button>
              )}
              {post.status !== 'Withdrawn' && can(session.role, 'social.draft') && (
                <button
                  className="btn small danger"
                  type="button"
                  onClick={() =>
                    askConfirm(
                      'Withdraw this post',
                      post.status === 'Posted'
                        ? 'This marks the post withdrawn here. Delete or archive it in the Instagram app as well.'
                        : 'The draft is closed. You can prepare a new one later.',
                      () => saved(withdrawPost(post.id), notify, 'Post withdrawn'),
                    )
                  }
                >
                  Withdraw
                </button>
              )}
            </div>,
          ]
        })}
      />
      {listed.length === 0 && (
        <p className="muted" style={{ marginTop: 12 }}>
          No car is on the public catalogue yet. Publish one from <Link to="/app/inventory">Inventory</Link> first.
        </p>
      )}
      {composing && (
        <Composer
          key={composing.post?.id ?? composing.vehicleId}
          vehicleId={composing.vehicleId}
          post={composing.post}
          onClose={close}
          onSave={(vehicleId, caption) => {
            const error = savePost({ vehicleId, caption }, composing.post?.id)
            if (saved(error, notify, session.role === 'CEO' ? 'Post approved and ready' : 'Draft sent to the CEO for approval')) close()
          }}
        />
      )}
      {posting && (
        <Modal title="Record as posted" onClose={() => setPosting(null)}>
          <form
            onSubmit={(event) => {
              event.preventDefault()
              const link = String(new FormData(event.currentTarget).get('link') ?? '')
              if (saved(markPosted(posting.id, link), notify, 'Recorded as posted')) setPosting(null)
            }}
          >
            <div className="form-grid">
              <Field label="Link to the Instagram post (optional)">
                <input name="link" type="url" placeholder="https://www.instagram.com/p/…" />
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

function Composer({
  vehicleId,
  post,
  onClose,
  onSave,
}: {
  vehicleId: string
  post?: SocialPost
  onClose: () => void
  onSave: (vehicleId: string, caption: string) => void
}) {
  const { db, session, notify } = useApp()
  const listed = db.vehicles.filter(isPublic)
  const busy = new Set(db.posts.filter((item) => item.status === 'Draft' || item.status === 'Approved').map((item) => item.vehicleId))
  const choices = post ? db.vehicles.filter((item) => item.id === vehicleId) : listed.filter((item) => !busy.has(item.id))
  const [picked, setPicked] = useState(choices.some((item) => item.id === vehicleId) ? vehicleId : (choices[0]?.id ?? ''))
  const vehicle = db.vehicles.find((item) => item.id === picked)
  const [caption, setCaption] = useState(post?.caption ?? (vehicle ? draftCaption(vehicle, db.settings.business) : ''))
  const tags = (caption.match(/#[^\s#]+/g) ?? []).length
  const handle = db.settings.addons.instagramHandle
  const approved = post?.status === 'Approved'

  async function copy() {
    try {
      await navigator.clipboard.writeText(caption)
      notify('Caption copied')
    } catch {
      notify('Copy failed. Select the caption and copy it by hand.', 'error')
    }
  }

  if (!vehicle) {
    return (
      <Modal title="New Instagram post" onClose={onClose}>
        <p>Every listed car already has a post in progress, or no car is listed. Publish a car from Inventory first.</p>
      </Modal>
    )
  }

  return (
    <Modal title={post ? `Instagram post · ${post.status}` : 'New Instagram post'} onClose={onClose} wide>
      <div className="ig-compose">
        <div className="ig-preview" aria-label="Preview">
          <header>
            <img src="/brand/legit-logo.jpg" alt="" />
            <b>{handle || db.settings.business}</b>
          </header>
          <div className="ig-photo">
            <VehicleMedia vehicle={vehicle} />
          </div>
          <p>
            <b>{handle || db.settings.business}</b> {caption}
          </p>
        </div>
        <div>
          {!post && (
            <Field label="Car (public listings only)">
              <select
                value={picked}
                onChange={(event) => {
                  setPicked(event.target.value)
                  const next = db.vehicles.find((item) => item.id === event.target.value)
                  if (next) setCaption(draftCaption(next, db.settings.business))
                }}
              >
                {choices.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {!vehicle.image && <p className="notice">This car has no photo. Instagram needs one, so the CEO cannot approve the post until a photo is added.</p>}
          <Field label={`Caption · ${caption.length}/2200 characters · ${tags}/30 hashtags`}>
            <textarea className="ig-caption" value={caption} onChange={(event) => setCaption(event.target.value)} rows={14} />
          </Field>
          <p className="muted">Built from the public listing only. Cost, VIN, owner and internal notes are never included.</p>
          {approved && <p className="muted">Saving a change sends the post back to the CEO for approval.</p>}
          <div className="actions">
            <button className="btn primary" type="button" onClick={() => onSave(vehicle.id, caption)}>
              {post ? 'Save caption' : session?.role === 'CEO' ? 'Save and approve' : 'Send for approval'}
            </button>
            <button className="btn" type="button" onClick={() => void copy()}>
              Copy caption
            </button>
            {vehicle.image && (
              <a className="btn" href={vehicle.image} download={`${vehicle.name.replace(/\s+/g, '-').toLowerCase()}.png`}>
                Download photo
              </a>
            )}
            <a className="btn ghost" href={handle ? `https://www.instagram.com/${handle}/` : 'https://www.instagram.com/'} target="_blank" rel="noreferrer">
              Open Instagram
            </a>
          </div>
        </div>
      </div>
    </Modal>
  )
}
