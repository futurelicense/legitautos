import { km, modelYear, money } from './format.ts'
import type { Vehicle } from './types.ts'

const MAKES: Record<string, string> = {
  'mercedes-benz': 'MercedesBenz',
  'land rover': 'LandRover',
  'range rover': 'RangeRover',
}

function makeTag(name: string) {
  const lower = name.toLowerCase()
  for (const [key, tag] of Object.entries(MAKES)) if (lower.startsWith(key)) return tag
  return (name.split(/\s+/)[0] ?? '').replace(/[^A-Za-z0-9]/g, '')
}

function modelTag(name: string) {
  return name.replace(/[^A-Za-z0-9]/g, '')
}

/** A first-draft caption from the public listing only. Never uses cost, VIN, owner, or internal notes. */
export function draftCaption(vehicle: Vehicle, business: string) {
  const lines = [
    `${modelYear(vehicle.year)} ${vehicle.name}`,
    '',
    `• ${km(vehicle.mileage)}`,
    `• ${vehicle.condition} condition · ${vehicle.type}`,
    `• Viewing at ${vehicle.location}`,
    '',
    `Asking ${money(vehicle.price)}`,
  ]
  if (vehicle.summary) lines.push('', vehicle.summary)
  lines.push('', `Send us a DM or call ${business} to book an inspection.`)
  const tags = ['LegitLuxuryCars', makeTag(vehicle.name), modelTag(vehicle.name), 'LagosCars', 'CarsForSaleInLagos', 'NaijaCars', 'LuxuryCars']
  lines.push('', [...new Set(tags.filter(Boolean))].map((tag) => `#${tag}`).join(' '))
  return lines.join('\n')
}
