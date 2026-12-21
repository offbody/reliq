import type { InfraEntity, InfraKind } from './infra-api'
import type { LineString, MultiLineString } from 'geojson'

export type Coordinates = [number, number]
export type RailTarget = {coordinates: Coordinates; geometry: LineString | MultiLineString; kind: string}
export type TrainLocation = {
  accuracy: number
  departureDate: string
  isGpsLocation: boolean
  location: { coordinates: Coordinates; type: 'Point' }
  speed: number
  timestamp: string
  trainNumber: number
}
export type Asset = {
  kind: InfraKind | 'train'
  title: string
  identifier: string
  target?: {type:'infra'; coordinates: Coordinates; entity: InfraEntity}
    | {type:'rail'; rail: RailTarget}
    | {type:'train'; fix: TrainLocation}
}
export const conditions = ['good', 'warning', 'broken'] as const
export const authors = ['worker', 'inspector', 'engineer'] as const
export const stages = ['new', 'active', 'review', 'done'] as const
export type Condition = typeof conditions[number]
export type Stage = typeof stages[number]
export type StageChange = { stage: Stage; at?: number }
export type Author = typeof authors[number]
export type Ticket = {
  id: number
  asset: Asset
  current: Condition
  next: Condition
  comment: string
  author: Author
  stage: Stage
  history?: StageChange[]
  resolved?: number
  sample?: boolean
}
export const storageKey = 'reliq.requests.v1'
export const sameAsset = (a: Asset,b: Asset) => a.kind === b.kind && a.identifier === b.identifier

function isNewerResolution(ticket: Ticket, latest?: Ticket) {
  return ticket.stage === 'done' && (!latest || (ticket.resolved ?? 0) > (latest.resolved ?? 0))
}

export function currentCondition(items: Ticket[], asset: Asset): Condition {
  let latest: Ticket | undefined
  for (const ticket of items) {
    if (sameAsset(asset, ticket.asset) && isNewerResolution(ticket, latest)) latest = ticket
  }
  return latest?.next ?? 'good'
}

export type InfraAlert = Exclude<Condition, 'good'> | 'review'

// Review is a workflow flag. Other stages show only the confirmed condition.
export function infraAlerts(items: Ticket[]) {
  const latest = new Map<string, Ticket>()
  for (const ticket of items) {
    const { kind, identifier } = ticket.asset
    if (ticket.sample || kind === 'train' || identifier.startsWith('MAP-')) continue
    const key = `${kind}:${identifier}`
    const previous = latest.get(key)
    if (ticket.stage === 'review' || (previous?.stage !== 'review' && isNewerResolution(ticket, previous))) {
      latest.set(key, ticket)
    }
  }
  const alerts = new Map<InfraKind, Map<string, InfraAlert>>()
  for (const [key, {asset, next, stage}] of latest) {
    const level = stage === 'review' ? 'review' : next
    if (asset.kind === 'train' || level === 'good') continue
    const byKind = alerts.get(asset.kind) ?? new Map<string, InfraAlert>()
    byKind.set(key, level)
    alerts.set(asset.kind, byKind)
  }
  return alerts
}

type Sample = [Asset['kind'], string, Condition, string, string]
// Illustrative locations for the prototype only. Never match a demo ID
// to an operational asset or a live train by its display name.
const demoPositions: Coordinates[] = [
  [24.941416,60.175838], [24.927024,60.20499], [24.942004,60.174972], [24.939433,60.17733],
  [24.934077,60.208834], [24.937541,60.183275], [24.936564,60.186261], [24.93474,60.209987],
  [24.941586,60.17357], [24.939433,60.17733], [24.933437,60.198062], [24.937541,60.183275],
  [24.933905,60.199351], [24.934201,60.198698], [24.926141,60.205827], [24.941623,60.173211],
  [24.934077,60.208834], [24.934201,60.198698], [24.933578,60.199555], [24.941416,60.175838],
]
export function demoPosition(asset: Asset): Coordinates | undefined {
  return demoPositions[Number(asset.identifier.replace(/^DEMO-/, '')) - 2840]
}
const samples: Sample[] = [
  ['track-circuit','Er223','warning','Проверить нестабильный сигнал занятости участка.','Check intermittent occupancy signal.'],
  ['switch','V471','broken','Нет подтверждения положения стрелки.','Switch position is not confirmed.'],
  ['platform','L12','warning','Обнаружен скол у края платформы.','Chipped platform edge.'],
  ['train','IC 966','good','Связь восстановлена после проверки антенны.','Antenna checked and connection restored.'],
  ['track','442','broken','Нужен осмотр креплений на стыке.','Inspect the rail joint fasteners.'],
  ['signal','S218','warning','Проверить видимость сигнала.','Check signal visibility.'],
  ['axle-counter','A-42','good','Контрольный подсчёт осей совпал.','Axle counts verified.'],
  ['balise','B015','good','Повторное считывание прошло успешно.','Second read successful.'],
  ['train','P 8724','warning','Пропадают данные о скорости.','Speed readings drop out.'],
  ['bridge','M-07','broken','Повреждено ограждение служебного прохода.','Damaged walkway railing.'],
  ['tunnel','T-09','warning','Проверить освещение у входа.','Check portal lighting.'],
  ['track-circuit','Er164','good','Заменён кабель. Сигнал стабилен.','Cable replaced. Signal stable.'],
  ['platform','L04','warning','Тактильная полоса требует замены.','Replace tactile strip.'],
  ['track','119','good','Завершена проверка геометрии пути.','Track geometry checked.'],
  ['switch','V244','broken','Повреждён кожух привода.','Drive housing damaged.'],
  ['signal','S191','good','Оптика очищена, видимость восстановлена.','Optics cleaned. Visibility restored.'],
  ['balise','B204','broken','Считыватель не получает ответ.','Reader receives no response.'],
  ['train','IC 26','warning','Проверить датчик дверей второго вагона.','Check the door sensor in coach two.'],
  ['bridge','M-18','good','Завершён осмотр пролёта.','Span inspection completed.'],
  ['axle-counter','A-09','good','После настройки ошибок нет.','No errors after adjustment.'],
]
export function sampleComment(t: Ticket, english: boolean) {
  return t.sample && english ? samples[320-t.id]?.[4] ?? t.comment : t.comment
}
export function readTickets(): Ticket[] {
  try {
    const data = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
    if (Array.isArray(data) && data.every(t=>t?.asset?.identifier && stages.includes(t.stage) && authors.includes(t.author) && conditions.includes(t.current) && conditions.includes(t.next))) {
      return data.map(t => ({...t, history: validHistory(t) ? t.history : undefined}))
    }
  } catch { /* Storage is optional for the local prototype. */ }
  return samples.map(([kind,title,next,comment],i)=>({
    id:320-i, asset:{kind,title,identifier:'DEMO-'+String(2840+i)}, sample:true,
    current:next==='good'?'warning':'good', next, comment, author:authors[i%3], stage:stages[i%4],
  }))
}
function validHistory(ticket: Ticket) {
  const entries = ticket.history
  return Array.isArray(entries) && entries.at(-1)?.stage === ticket.stage &&
    entries.every(entry => stages.includes(entry?.stage) &&
      (entry.at === undefined || (Number.isFinite(entry.at) && Math.abs(entry.at) <= 8.64e15)))
}

export function ticketHistory(ticket: Ticket): StageChange[] {
  return ticket.history ?? [ticket.resolved === undefined
    ? {stage: ticket.stage} : {stage: ticket.stage, at: ticket.resolved}]
}

export function moveTicket(items: Ticket[], id: number, stage: Stage, at = Date.now()) {
  return items.map(t=>t.id===id && t.stage!==stage && t.stage!=='done'
    ? {...t,stage, history:[...ticketHistory(t), {stage, at}], resolved:stage==='done'?at:undefined} : t)
}
