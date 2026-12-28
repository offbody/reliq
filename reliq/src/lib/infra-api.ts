import type { FeatureCollection, Geometry } from 'geojson'

export type InfraKind =
  | 'track'
  | 'switch'
  | 'signal'
  | 'balise'
  | 'platform'
  | 'tunnel'
  | 'bridge'
  | 'track-circuit'
  | 'axle-counter'

export type InfraEntityDefinition = {
  kind: InfraKind
  label: string
  pluralLabel: string
  color: string
  endpoint: string
  typeName?: string
  filter?: string
  properties: string
}

export type InfraDetail = { label: string; value: string }

export type InfraEntity = {
  key: string
  kind: InfraKind
  label: string
  title: string
  identifier: string
  color: string
  details: InfraDetail[]
  connections: string[]
}

type InfraFeature = {
  type: 'Feature'
  geometry: Exclude<Geometry, { type: 'GeometryCollection' }> | null
  properties?: Record<string, unknown> | null
}

export type InfraFeatureCollection = {
  type: 'FeatureCollection'
  features: InfraFeature[]
}

export const INFRA_API_BASE = 'https://rata.digitraffic.fi/infra-api/0.8'

export const INFRA_ENTITIES: InfraEntityDefinition[] = [
  { kind: 'track', label: 'Track', pluralLabel: 'Tracks', color: '#86B6F6', endpoint: 'raiteet', properties: 'tunniste,tunnus,kuvaus,kaupallinenNumero,paaraide,ratakmvalit,linjaraidetunnukset,seuraavatRaiteet,sahkoistetty,geometria' },
  { kind: 'switch', label: 'Switch', pluralLabel: 'Switches', color: '#F3A6B8', endpoint: 'elementit', typeName: 'vaihde', properties: 'tunniste,tyyppi,nimi,kaytossa,rotaatio,ratakmsijainnit,raiteet,vaihde.tyyppi,vaihde.kasikaantoisyys,vaihde.varmuuslukitus,vaihde.kaarresade,vaihde.kiskopaino,vaihde.risteyssuhde,vaihde.nopeus,vaihde.raideyhteydet,geometria' },
  { kind: 'signal', label: 'Signal', pluralLabel: 'Signals', color: '#B69AE8', endpoint: 'elementit', typeName: 'opastin', properties: 'tunniste,tyyppi,nimi,kaytossa,rotaatio,ratakmsijainnit,raiteet,opastin.suunta,opastin.puoli,opastin.tyyppi,geometria' },
  { kind: 'balise', label: 'Balise', pluralLabel: 'Balises', color: '#F4C77B', endpoint: 'elementit', typeName: 'baliisi', properties: 'tunniste,tyyppi,nimi,kaytossa,rotaatio,ratakmsijainnit,raiteet,baliisi.tyyppi,baliisi.suunta,geometria' },
  { kind: 'platform', label: 'Platform', pluralLabel: 'Platforms', color: '#76CDB0', endpoint: 'laiturit', properties: 'tunniste,tunnus,kuvaus,tyyppi,korkeus,pituus,kaupallinenNumero,ratakmvalit,raiteet,geometria' },
  { kind: 'tunnel', label: 'Tunnel', pluralLabel: 'Tunnels', color: '#9DA7BD', endpoint: 'tunnelit', properties: 'tunniste,nimi,ratakmvalit,ylittavatRaiteet,alittavatRaiteet,geometria' },
  { kind: 'bridge', label: 'Bridge', pluralLabel: 'Bridges', color: '#E7A56F', endpoint: 'sillat', properties: 'tunniste,nimi,kayttotarkoitus,ratakmvalit,ylittavatRaiteet,alittavatRaiteet,geometria' },
  { kind: 'track-circuit', label: 'Track circuit', pluralLabel: 'Track circuits', color: '#74C8D5', endpoint: 'raideosuudet', typeName: 'eristysosuus', properties: 'tunniste,turvalaiteNimi,tyyppi,ratakmvalit,raiteet,vaihteet,rajaavatElementit,geometria' },
  { kind: 'axle-counter', label: 'Axle counter', pluralLabel: 'Axle counters', color: '#C5A36A', endpoint: 'elementit', typeName: 'akselinlaskija', properties: 'tunniste,tyyppi,nimi,kaytossa,rotaatio,ratakmsijainnit,raiteet,raideosuudet,geometria' },
]

export const infraSourceId = (kind: InfraKind) => `trailo-infra-${kind}`
export const infraLayerId = (kind: InfraKind, geometry: 'fill' | 'line' | 'point' | 'icon' | 'label') =>
  `${infraSourceId(kind)}-${geometry}`

const AREA_KINDS = new Set<InfraKind>(['platform', 'tunnel', 'bridge'])

export const INFRA_LAYER_IDS = INFRA_ENTITIES.flatMap(({ kind }) => [
  ...(AREA_KINDS.has(kind) ? [infraLayerId(kind, 'fill')] : []),
  infraLayerId(kind, 'line'),
  infraLayerId(kind, 'point'),
  infraLayerId(kind, 'icon'),
  infraLayerId(kind, 'label'),
])

export const INFRA_HIT_LAYER_IDS = INFRA_ENTITIES.flatMap(({ kind }) => [
  infraLayerId(kind, 'icon'),
  infraLayerId(kind, 'point'),
  infraLayerId(kind, 'line'),
  ...(AREA_KINDS.has(kind) ? [infraLayerId(kind, 'fill')] : []),
])

export const isInfraAreaKind = (kind: InfraKind) => AREA_KINDS.has(kind)

function valueAt(source: Record<string, unknown>, path: string): unknown {
  return path.split('.').reduce<unknown>((value, key) =>
    value && typeof value === 'object' ? (value as Record<string, unknown>)[key] : undefined, source)
}

function asText(value: unknown): string | undefined {
  if (value === undefined || value === null || value === '') return undefined
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (typeof value === 'string' || typeof value === 'number') return String(value)
  if (Array.isArray(value)) {
    if (!value.length) return undefined
    const simple = value.filter((item) => ['string', 'number'].includes(typeof item)).map(String)
    if (simple.length === value.length) return simple.length > 3 ? `${simple.slice(0, 3).join(', ')} +${simple.length - 3}` : simple.join(', ')
  }
  return undefined
}

function formatRailKm(value: unknown): string | undefined {
  if (!Array.isArray(value) || !value.length) return undefined
  const item = value[0] as Record<string, unknown>
  const railway = asText(item.ratanumero)
  const start = item.alku as Record<string, unknown> | undefined
  const end = item.loppu as Record<string, unknown> | undefined
  if (!railway || !start) return undefined
  const position = (point?: Record<string, unknown>) => point
    ? `${String(point.ratakm ?? 0).padStart(3, '0')}+${String(point.etaisyys ?? 0).padStart(4, '0')}`
    : undefined
  return end ? `(${railway}) ${position(start)}–${position(end)}` : `(${railway}) ${position(start)}`
}

function formatConnections(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.slice(0, 8).map((item) => {
    const connection = item as Record<string, unknown>
    const from = asText(connection.mistaRooli) ?? 'track'
    const to = asText(connection.minneRooli) ?? 'track'
    const direction = asText(connection.mistaSuunta)
    return `${from} → ${to}${direction ? ` · ${direction}` : ''}`
  })
}

const DETAIL_FIELDS: Array<[string, string]> = [
  ['Track number', 'tunnus'],
  ['Commercial number', 'kaupallinenNumero'],
  ['Description', 'kuvaus'],
  ['Purpose', 'kayttotarkoitus'],
  ['Object type', 'tyyppi'],
  ['In use', 'kaytossa'],
  ['Main track', 'paaraide'],
  ['Electrified', 'sahkoistetty'],
  ['Railway km', 'ratakmvalit'],
  ['Switch type', 'vaihde.tyyppi'],
  ['Switch speed', 'vaihde.nopeus'],
  ['Curve radius', 'vaihde.kaarresade'],
  ['Crossing ratio', 'vaihde.risteyssuhde'],
  ['Rail weight', 'vaihde.kiskopaino'],
  ['Signal type', 'opastin.tyyppi'],
  ['Direction', 'opastin.suunta'],
  ['Track side', 'opastin.puoli'],
  ['Balise type', 'baliisi.tyyppi'],
  ['Balise direction', 'baliisi.suunta'],
  ['Platform height', 'korkeus'],
  ['Length', 'pituus'],
  ['Safety system name', 'turvalaiteNimi'],
  ['Tracks', 'raiteet'],
  ['Tracks above', 'ylittavatRaiteet'],
  ['Tracks below', 'alittavatRaiteet'],
  ['Bordering elements', 'rajaavatElementit'],
]

function titleFor(definition: InfraEntityDefinition, properties: Record<string, unknown>, identifier: string) {
  return asText(properties.nimi)
    ?? asText(properties.tunnus)
    ?? asText(properties.turvalaiteNimi)
    ?? `${definition.label} ${identifier.split('.').at(-1)}`
}

function buildDetails(properties: Record<string, unknown>): InfraDetail[] {
  const seen = new Set<string>()
  const details: InfraDetail[] = []
  for (const [label, path] of DETAIL_FIELDS) {
    if (seen.has(label)) continue
    const raw = valueAt(properties, path)
    const value = path === 'ratakmvalit' ? formatRailKm(raw) : asText(raw)
    if (!value) continue
    seen.add(label)
    details.push({ label, value: label === 'Switch speed' ? `${value} km/h` : label === 'Length' ? `${value} m` : value })
  }
  return details.slice(0, 12)
}

function describeEntity(definition: InfraEntityDefinition, identifier: string, title: string, properties: Record<string, unknown>): InfraEntity {
  return {
    key: `${definition.kind}:${identifier}`, kind: definition.kind, label: definition.label,
    title, identifier, color: definition.color, details: buildDetails(properties),
    connections: formatConnections(valueAt(properties, 'vaihde.raideyhteydet')),
  }
}

// Keep the anchor on the geometry even for curved or disconnected tracks.
function geometryAnchor(coordinates: unknown): [number, number] | undefined {
  if (!Array.isArray(coordinates) || !coordinates.length) return
  if (typeof coordinates[0] === 'number' && typeof coordinates[1] === 'number') {
    return [coordinates[0], coordinates[1]]
  }
  return geometryAnchor(coordinates[Math.floor(coordinates.length / 2)])
}

export async function locateInfra(kind: InfraKind, id: string, signal: AbortSignal) {
  if (!/^\d+(\.\d+)+$/.test(id)) return
  const definition = INFRA_ENTITIES.find(item => item.kind === kind)!
  const response = await fetch(`${INFRA_API_BASE}/${id}.geojson?srsName=crs:84&duration=PT0S`, {signal})
  if (!response.ok) return
  const collection: InfraFeatureCollection = await response.json()
  const feature = collection.features.find(item => item.properties?.tunniste === id)
  const coordinates = geometryAnchor(feature?.geometry?.coordinates)
  if (!coordinates || !feature?.properties) return
  const title = titleFor(definition, feature.properties, id)
  return {coordinates, entity: describeEntity(definition, id, title, feature.properties)}
}

async function fetchEntityCollection(definition: InfraEntityDefinition, bbox: string, signal: AbortSignal) {
  const params = new URLSearchParams({
    srsName: 'crs:84', bbox, duration: 'PT0S', count: '4000', propertyName: definition.properties,
  })
  if (definition.typeName) params.set('typeNames', definition.typeName)
  if (definition.filter) params.set('cql_filter', definition.filter)
  const request = new AbortController()
  const abort = () => request.abort()
  const timeout = setTimeout(abort, 18_000)
  signal.addEventListener('abort', abort, { once: true })
  try {
    const response = await fetch(`${INFRA_API_BASE}/${definition.endpoint}.geojson?${params}`, { signal: request.signal })
    if (!response.ok) throw new Error(`${definition.label}: ${response.status}`)
    return await response.json() as InfraFeatureCollection
  } finally {
    clearTimeout(timeout)
    signal.removeEventListener('abort', abort)
  }
}

export type InfraLayer = {
  kind: InfraKind
  data: FeatureCollection
  entities: Map<string, () => InfraEntity>
}

function prepareLayer(definition: InfraEntityDefinition, collection: InfraFeatureCollection): InfraLayer {
  const { kind } = definition
  const features: FeatureCollection['features'] = []
  const entities = new Map<string, () => InfraEntity>()
  for (const feature of collection.features) {
    if (!feature.geometry) continue
    const properties = feature.properties ?? {}
    const identifier = asText(properties.tunniste) ?? `${kind}-${features.length}`
    const key = `${kind}:${identifier}`
    const title = titleFor(definition, properties, identifier)
    // Only the clicked object needs the formatted inspector fields.
    entities.set(key, () => describeEntity(definition, identifier, title, properties))
    features.push({
      type: 'Feature', geometry: feature.geometry,
      properties: { infraKey: key, infraKind: kind, title, identifier },
    })
  }
  return { kind, data: { type: 'FeatureCollection', features }, entities }
}

export async function loadInfraData(
  bbox: [number, number, number, number],
  signal: AbortSignal,
  onLayer: (layer: InfraLayer, completed: number) => void,
) {
  signal.throwIfAborted()
  const area = bbox.join(',')
  let completed = 0
  let objects = 0
  let timedOut = false
  const retry: InfraEntityDefinition[] = []
  async function load(definition: InfraEntityDefinition, retrying: boolean) {
    let layer: InfraLayer
    try {
      const collection = await fetchEntityCollection(definition, area, signal)
      if (signal.aborted) return
      layer = prepareLayer(definition, collection)
    } catch (error) {
      if (signal.aborted) return
      if (error instanceof DOMException && error.name === 'AbortError') {
        if (retrying) timedOut = true
        else retry.push(definition)
      }
      return
    }
    objects += layer.data.features.length
    onLayer(layer, ++completed)
  }
  await Promise.all(INFRA_ENTITIES.map(definition => load(definition, false)))
  // A slow feed should not leave a partially loaded area cached indefinitely.
  if (!signal.aborted && completed && retry.length) {
    await Promise.all(retry.map(definition => load(definition, true)))
  } else if (retry.length) {
    timedOut = true
  }
  return { completed, objects, timedOut }
}
