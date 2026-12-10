import { useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { can } from '../../lib/access.ts'
import { BarList, Lens, LensGrid, StackBar } from '../../components/Insight.tsx'
import { hay, koboFromNaira, modelYear, money, moneyCompact, nairaFromKobo, stockAge, todayISO } from '../../lib/format.ts'
import { ageBand, askingSum, priceBand, tally } from '../../lib/picture.ts'
import { Badge, DataTable, Field, Modal, PageHead, saved } from '../../components/ui.tsx'
import { type VehicleInput } from '../../lib/mutations.ts'
import { ownerLabel } from '../../lib/selectors.ts'
import { BODY_TYPES, CONDITIONS, MANUAL_STATUSES, type Consignor, type DB, type Vehicle } from '../../lib/types.ts'
import { useApp } from '../../store.tsx'

const MODEL_YEAR = new Date().getFullYear()

/** Owner filter values: '' for all stock, 'company' for dealership stock, 'unassigned', or a consignor id. */
type OwnerKey = string

function inCustody(vehicle: Vehicle) {
  return vehicle.status !== 'Sold' && vehicle.status !== 'Withdrawn'
}

function ownerKey(vehicle: Vehicle): OwnerKey {
  if (vehicle.owner === 'Company') return 'company'
  return vehicle.consignorId || 'unassigned'
}

export function InventoryPage() {
  const { db, session, saveVehicle, publishVehicle, approvePrice, saveConsignor, notify } = useApp()
  const [params, setParams] = useSearchParams()
  const focus = params.get('vehicle')
  const owner: OwnerKey = params.get('owner') ?? ''
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('All')
  const [editing, setEditing] = useState<string | null>(focus && db.vehicles.some((vehicle) => vehicle.id === focus) ? focus : null)
  const [editingOwner, setEditingOwner] = useState<string | null>(null)
  if (!session) return null
  function pickOwner(key: OwnerKey) {
    const next = new URLSearchParams(params)
    next.delete('vehicle')
    if (key) next.set('owner', key)
    else next.delete('owner')
    setParams(next, { replace: true })
  }
  const rows = db.vehicles.filter(
    (vehicle) =>
      (filter === 'All' || vehicle.status === filter) &&
      (!owner || ownerKey(vehicle) === owner) &&
      hay({ ...vehicle, ownerName: ownerLabel(db, vehicle) }, query),
  )
  const profile = db.consignors.find((item) => item.id === owner)
  const currentOwner = editingOwner && editingOwner !== 'new' ? db.consignors.find((item) => item.id === editingOwner) : undefined
  const current = editing && editing !== 'new' ? db.vehicles.find((vehicle) => vehicle.id === editing) : undefined
  const today = todayISO()
  const companyAsk = askingSum(db.vehicles.filter((vehicle) => vehicle.owner === 'Company'))
  const consignAsk = askingSum(db.vehicles.filter((vehicle) => vehicle.owner === 'Consignment'))
  const ageLabels = ['0–30 days', '31–60 days', `61–${db.settings.threshold} days`, `Past ${db.settings.threshold} days`]

  return (
    <>
      <PageHead
        title="Vehicle inventory"
        lede="Stock, ownership, price approval, and what the public catalogue is allowed to show."
        action={
          can(session.role, 'vehicle.write') ? (
            <button className="btn primary" type="button" onClick={() => setEditing('new')}>
              Register vehicle
            </button>
          ) : undefined
        }
      />
      <OwnerStrip
        db={db}
        active={owner}
        onPick={pickOwner}
        onAdd={can(session.role, 'consignor.write') ? () => setEditingOwner('new') : undefined}
      />
      {profile && (
        <OwnerProfile
          db={db}
          consignor={profile}
          onEdit={can(session.role, 'consignor.write') ? () => setEditingOwner(profile.id) : undefined}
        />
      )}
      <LensGrid>
        <Lens title="Where the stock sits" note="Select a status to narrow the register.">
          <BarList
            active={filter === 'All' ? '' : filter}
            onPick={(id) => setFilter(id || 'All')}
            items={tally(db.vehicles.map((vehicle) => vehicle.status))
              .sort((a, b) => b.value - a.value)
              .map((item) => ({ ...item, display: String(item.value) }))}
          />
        </Lens>
        <Lens title="Days on the floor" note={`A review is due after ${db.settings.threshold} days.`}>
          <BarList
            items={ageLabels.map((label) => {
              const value = db.vehicles.filter((vehicle) => ageBand(stockAge(vehicle, today), db.settings.threshold) === label).length
              return { id: label, label, value, display: String(value) }
            })}
          />
        </Lens>
        <Lens title="Asking price on record" note="A blank price stays out of the naira total. Consignment asking prices are not dealership revenue.">
          <StackBar
            parts={[
              { id: 'company', label: 'Company holding', value: companyAsk, display: moneyCompact(companyAsk) },
              { id: 'consign', label: 'Consignment', value: consignAsk, display: moneyCompact(consignAsk) },
            ]}
          />
          <BarList items={tally(db.vehicles.map((vehicle) => priceBand(vehicle.price))).map((item) => ({ ...item, display: String(item.value) }))} />
        </Lens>
      </LensGrid>
      <div className="toolbar">
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search stock" aria-label="Search stock" />
        <select value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Status">
          {['All', 'Draft', 'Inspection', 'Ready', 'Available', 'Hold', 'Reserved', 'Sold', 'Withdrawn'].map((item) => (
            <option key={item}>{item}</option>
          ))}
        </select>
      </div>
      <DataTable
        headers={['Vehicle', 'VIN', 'Year', 'Owner', 'Asking price', 'Age', 'Status', 'Listing', 'Action']}
        rows={rows.map((vehicle) => [
          vehicle.image ? (
            <span key="name" className="stock-name">
              <img src={vehicle.image} alt="" />
              {vehicle.name}
            </span>
          ) : (
            vehicle.name
          ),
          vehicle.vin,
          modelYear(vehicle.year),
          vehicle.owner === 'Company' ? (
            'Company stock'
          ) : (
            <button key="owner" className="link-btn" type="button" onClick={() => pickOwner(ownerKey(vehicle))}>
              {ownerLabel(db, vehicle)}
            </button>
          ),
          <span key="price">
            {vehicle.price > 0 ? money(vehicle.price) : 'Price not stated'}
            {!vehicle.priceApproved && (
              <>
                {' '}
                <Badge value="Pending" />
              </>
            )}
          </span>,
          <span key="age" title={vehicle.ageFrom === 'availability' ? 'From the availability date' : 'From the acquisition date'}>
            {stockAge(vehicle, todayISO())}d
          </span>,
          <Badge key="status" value={vehicle.status} />,
          <Badge key="list" value={vehicle.published ? 'Listed' : 'Hidden'} />,
          <div className="actions" key="actions">
            {can(session.role, 'vehicle.write') && (
              <button className="btn small" type="button" onClick={() => setEditing(vehicle.id)}>
                Edit
              </button>
            )}
            {can(session.role, 'vehicle.approvePrice') && !vehicle.priceApproved && vehicle.status !== 'Sold' && (
              <button
                className="btn small"
                type="button"
                onClick={() => {
                  const error = approvePrice(vehicle.id)
                  saved(error, notify, 'Price approved')
                }}
              >
                Approve price
              </button>
            )}
            {can(session.role, 'vehicle.publish') && vehicle.status === 'Available' && (
              <button
                className="btn small ghost"
                type="button"
                onClick={() => {
                  const error = publishVehicle(vehicle.id)
                  saved(error, notify, vehicle.published ? 'Listing hidden' : 'Listing published')
                }}
              >
                {vehicle.published ? 'Hide' : 'Publish'}
              </button>
            )}
            {db.settings.addons.instagram && can(session.role, 'social.draft') && vehicle.published && vehicle.status === 'Available' && (
              <Link className="btn small ghost" to={`/app/social?vehicle=${vehicle.id}`}>
                Instagram
              </Link>
            )}
          </div>,
        ])}
      />
      {editing && (editing === 'new' || current) && (
        <VehicleForm
          key={editing}
          vehicle={current}
          consignors={db.consignors}
          defaultHolder={owner && owner !== 'unassigned' ? owner : 'company'}
          onClose={() => setEditing(null)}
          onSave={(input, id) => {
            const error = saveVehicle(input, id)
            if (saved(error, notify, 'Vehicle saved')) setEditing(null)
          }}
        />
      )}
      {editingOwner && (editingOwner === 'new' || currentOwner) && (
        <ConsignorForm
          key={editingOwner}
          consignor={currentOwner}
          onClose={() => setEditingOwner(null)}
          onSave={(input, id) => {
            const error = saveConsignor(input, id)
            if (saved(error, notify, 'Vehicle owner saved')) setEditingOwner(null)
          }}
        />
      )}
    </>
  )
}

function OwnerStrip({ db, active, onPick, onAdd }: { db: DB; active: OwnerKey; onPick: (key: OwnerKey) => void; onAdd?: () => void }) {
  const held = (key: OwnerKey) => db.vehicles.filter((vehicle) => ownerKey(vehicle) === key && inCustody(vehicle)).length
  const unassigned = db.vehicles.filter((vehicle) => ownerKey(vehicle) === 'unassigned').length
  const chips: { key: OwnerKey; label: string; count: number; muted?: boolean }[] = [
    { key: '', label: 'All stock', count: db.vehicles.filter(inCustody).length },
    { key: 'company', label: 'Company stock', count: held('company') },
    ...[...db.consignors]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((item) => ({ key: item.id, label: item.name, count: held(item.id), muted: item.status !== 'Active' })),
    ...(unassigned ? [{ key: 'unassigned', label: 'Owner not set', count: unassigned }] : []),
  ]
  return (
    <section className="owner-strip" aria-label="Vehicle owners">
      <div className="owner-strip-head">
        <div>
          <h2>Vehicle owners</h2>
          <p>Pick a name to see every car that person or business has placed in our custody. Counts show cars still with us.</p>
        </div>
        {onAdd && (
          <button className="btn small" type="button" onClick={onAdd}>
            Add owner
          </button>
        )}
      </div>
      <div className="owner-chips" role="tablist">
        {chips.map((chip) => (
          <button
            key={chip.key || 'all'}
            type="button"
            role="tab"
            aria-selected={active === chip.key}
            className={['owner-chip', active === chip.key ? 'on' : '', chip.muted ? 'muted' : ''].filter(Boolean).join(' ')}
            onClick={() => onPick(chip.key)}
          >
            <span>{chip.label}</span>
            <b>{chip.count}</b>
          </button>
        ))}
      </div>
    </section>
  )
}

function OwnerProfile({ db, consignor, onEdit }: { db: DB; consignor: Consignor; onEdit?: () => void }) {
  const cars = db.vehicles.filter((vehicle) => vehicle.consignorId === consignor.id)
  const custody = cars.filter(inCustody)
  const sold = cars.filter((vehicle) => vehicle.status === 'Sold').length
  const returned = cars.filter((vehicle) => vehicle.status === 'Withdrawn').length
  const locations = [...new Set(custody.map((vehicle) => vehicle.location))]
  return (
    <section className="owner-profile">
      <div>
        <p className="eyebrow">{consignor.kind} · {consignor.status}</p>
        <h2>{consignor.name}</h2>
        <p>
          {consignor.phone ? <a href={`tel:${consignor.phone.replace(/\s+/g, '')}`}>{consignor.phone}</a> : 'No phone on record'}
          {consignor.note && <> · {consignor.note}</>}
        </p>
      </div>
      <dl>
        <div>
          <dt>In custody</dt>
          <dd>{custody.length}</dd>
        </div>
        <div>
          <dt>Sold</dt>
          <dd>{sold}</dd>
        </div>
        <div>
          <dt>Returned</dt>
          <dd>{returned}</dd>
        </div>
        <div>
          <dt>Asking, in custody</dt>
          <dd>{moneyCompact(askingSum(custody))}</dd>
        </div>
      </dl>
      <p className="owner-where">{locations.length ? `Held at ${locations.join(' · ')}` : 'No car in custody right now.'}</p>
      {onEdit && (
        <button className="btn small" type="button" onClick={onEdit}>
          Edit owner
        </button>
      )}
    </section>
  )
}

function ConsignorForm({
  consignor,
  onClose,
  onSave,
}: {
  consignor?: Consignor
  onClose: () => void
  onSave: (input: Omit<Consignor, 'id'>, id?: string) => void
}) {
  return (
    <Modal title={consignor ? 'Edit vehicle owner' : 'Add vehicle owner'} onClose={onClose}>
      <form
        onSubmit={(event: FormEvent<HTMLFormElement>) => {
          event.preventDefault()
          const data = new FormData(event.currentTarget)
          onSave(
            {
              name: String(data.get('name') ?? ''),
              kind: String(data.get('kind')) as Consignor['kind'],
              phone: String(data.get('phone') ?? ''),
              note: String(data.get('note') ?? ''),
              status: String(data.get('status')) as Consignor['status'],
            },
            consignor?.id,
          )
        }}
      >
        <div className="form-grid">
          <Field label="Name of person or business">
            <input name="name" required defaultValue={consignor?.name ?? ''} />
          </Field>
          <Field label="Type">
            <select name="kind" defaultValue={consignor?.kind ?? 'Individual'}>
              <option>Individual</option>
              <option>Business</option>
            </select>
          </Field>
          <Field label="Phone">
            <input name="phone" type="tel" defaultValue={consignor?.phone ?? ''} />
          </Field>
          <Field label="Note">
            <textarea name="note" defaultValue={consignor?.note ?? ''} placeholder="Agreed fee, custody terms, preferred contact time" />
          </Field>
          <Field label="Status">
            <select name="status" defaultValue={consignor?.status ?? 'Active'}>
              <option>Active</option>
              <option>Inactive</option>
            </select>
          </Field>
        </div>
        <button className="btn primary" type="submit">
          Save owner
        </button>
      </form>
    </Modal>
  )
}

function VehicleForm({
  vehicle,
  consignors,
  defaultHolder,
  onClose,
  onSave,
}: {
  vehicle?: Vehicle
  consignors: Consignor[]
  defaultHolder: string
  onClose: () => void
  onSave: (input: VehicleInput, id?: string) => void
}) {
  const locked = vehicle?.status === 'Reserved' || vehicle?.status === 'Sold'
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const holder = String(data.get('holder') ?? 'company')
    onSave(
      {
        name: String(data.get('name') ?? ''),
        year: Number(data.get('year')),
        type: String(data.get('type')) as Vehicle['type'],
        vin: String(data.get('vin') ?? ''),
        mileage: Number(data.get('mileage')),
        condition: String(data.get('condition')) as Vehicle['condition'],
        location: String(data.get('location') ?? ''),
        color: String(data.get('color') ?? '#52645d'),
        cost: koboFromNaira(Number(data.get('cost'))),
        price: koboFromNaira(Number(data.get('price'))),
        owner: holder === 'company' ? 'Company' : 'Consignment',
        consignorId: holder === 'company' || holder === 'unassigned' ? '' : holder,
        status: String(data.get('status')) as Vehicle['status'],
        acquiredOn: String(data.get('acquiredOn') ?? ''),
        availableOn: String(data.get('availableOn') ?? ''),
        ageFrom: String(data.get('ageFrom')) as Vehicle['ageFrom'],
        summary: String(data.get('summary') ?? ''),
        commissionNote: String(data.get('commissionNote') ?? ''),
      },
      vehicle?.id,
    )
  }
  return (
    <Modal title={vehicle ? 'Edit vehicle' : 'Register vehicle'} onClose={onClose} wide>
      <form onSubmit={onSubmit}>
        <div className="form-grid two">
          <Field label="Make and model">
            <input name="name" required defaultValue={vehicle?.name ?? ''} />
          </Field>
          <Field label="Model year">
            <input name="year" type="number" min={1980} max={2035} required defaultValue={vehicle?.year ?? MODEL_YEAR} />
          </Field>
          <Field label="Body">
            <select name="type" defaultValue={vehicle?.type ?? 'SUV'}>
              {BODY_TYPES.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </Field>
          <Field label="VIN / chassis">
            <input name="vin" required defaultValue={vehicle?.vin ?? ''} />
          </Field>
          <Field label="Mileage (km)">
            <input name="mileage" type="number" min={0} required defaultValue={vehicle?.mileage ?? 0} />
          </Field>
          <Field label="Condition">
            <select name="condition" defaultValue={vehicle?.condition ?? 'Good'}>
              {CONDITIONS.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </Field>
          <Field label="Location">
            <input name="location" defaultValue={vehicle?.location ?? 'Lekki, Lagos'} />
          </Field>
          <Field label="Paint sample">
            <input name="color" type="color" defaultValue={vehicle?.color ?? '#52645d'} />
          </Field>
          <Field label="Acquisition cost (₦)">
            <input name="cost" type="number" min={0} required defaultValue={vehicle ? nairaFromKobo(vehicle.cost) : 0} />
          </Field>
          <Field label="Asking price (₦)">
            <input name="price" type="number" min={0} required defaultValue={vehicle ? nairaFromKobo(vehicle.price) : 0} />
          </Field>
          <Field label="Owner">
            <select
              name="holder"
              defaultValue={vehicle ? (vehicle.owner === 'Company' ? 'company' : vehicle.consignorId || 'unassigned') : defaultHolder}
            >
              <option value="company">Company stock</option>
              {vehicle?.owner === 'Consignment' && !vehicle.consignorId && <option value="unassigned">Consignment, choose an owner</option>}
              {consignors
                .filter((item) => item.status === 'Active' || item.id === vehicle?.consignorId)
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    Consignment · {item.name}
                  </option>
                ))}
            </select>
          </Field>
          {locked ? (
            <Field label="Status">
              <input value={vehicle?.status ?? ''} disabled />
              <input type="hidden" name="status" value={vehicle?.status ?? 'Available'} />
            </Field>
          ) : (
            <Field label="Status">
              <select name="status" defaultValue={vehicle && MANUAL_STATUSES.includes(vehicle.status as (typeof MANUAL_STATUSES)[number]) ? vehicle.status : 'Inspection'}>
                {MANUAL_STATUSES.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </Field>
          )}
          <Field label="Acquired on">
            <input name="acquiredOn" type="date" required defaultValue={vehicle?.acquiredOn ?? todayISO()} />
          </Field>
          <Field label="Available on">
            <input name="availableOn" type="date" defaultValue={vehicle?.availableOn ?? todayISO()} />
          </Field>
          <Field label="Measure age from" className="span-2">
            <select name="ageFrom" defaultValue={vehicle?.ageFrom ?? 'availability'}>
              <option value="availability">Availability date</option>
              <option value="acquisition">Acquisition date</option>
            </select>
          </Field>
          <Field label="Public summary" className="span-2">
            <textarea name="summary" defaultValue={vehicle?.summary ?? ''} />
          </Field>
          <Field label="Consignment note" className="span-2">
            <textarea name="commissionNote" defaultValue={vehicle?.commissionNote ?? ''} placeholder="For consignment, state the fee. The full price is not dealership revenue." />
          </Field>
        </div>
        <div className="actions">
          <button className="btn ghost" type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" type="submit">
            Save vehicle
          </button>
        </div>
      </form>
    </Modal>
  )
}
