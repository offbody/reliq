import { INFRA_ENTITIES, locateInfra, type InfraEntity } from './infra-api'
import { demoPosition, type Coordinates, type Ticket, type TrainLocation } from './requests'

export const DIGITRAFFIC_API = 'https://rata.digitraffic.fi/api/v1'

export function validPosition(value: unknown): value is Coordinates {
  return Array.isArray(value) && value.length === 2 && value.every(Number.isFinite)
    && Math.abs(value[0]) <= 180 && Math.abs(value[1]) <= 90
}

export async function locateTicket(ticket: Ticket, signal: AbortSignal) {
  const {asset, sample} = ticket
  const {kind, identifier, target} = asset
  if (sample) {
    const coordinates = demoPosition(asset)
    if (!coordinates) return
    if (kind === 'train') return {type:'demo-train' as const, coordinates, asset}
    const definition = INFRA_ENTITIES.find(item => item.kind === kind)!
    const entity: InfraEntity = {
      kind, identifier, title:asset.title, key:kind+':'+identifier, color:definition.color,
      label:definition.label, details:[], connections:[],
    }
    return {type:'infra' as const, coordinates, entity}
  }
  if (kind === 'train') {
    const parts = /^(\d{4}-\d{2}-\d{2}) \/ (\d+)$/.exec(identifier)
    if (!parts) return
    const [,date,number] = parts
    let fix = target?.type === 'train' ? target.fix : undefined
    const response = await fetch(`${DIGITRAFFIC_API}/train-locations/${date}/${number}`, {signal})
      .catch(() => undefined)
    if (response?.ok) {
      const positions: TrainLocation[] = await response.json()
      for (const point of positions) {
        if (point.departureDate === date && point.trainNumber === Number(number)
          && validPosition(point.location?.coordinates) && (!fix || point.timestamp > fix.timestamp)) fix = point
      }
    }
    if (fix) return {type:'train' as const, fix}
    return
  }
  if (target) return target
  const result = await locateInfra(kind, identifier, signal)
  if (result) return {type:'infra' as const, ...result}
}
