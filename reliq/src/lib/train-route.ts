import type { FeatureCollection, LineString } from 'geojson'

const INFRA = 'https://rata.digitraffic.fi/infra-api/0.8'
type InfraStation = { tunniste: string; uicKoodi: number }
type Station = { stationShortCode: string; stationUICCode: number; stationName: string }
let stationList: Promise<Station[]> | undefined
let stationIds: Map<string, string> | undefined
const routes = new Map<string, FeatureCollection<LineString>>()

async function request<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal })
  if (!response.ok) throw new Error(`Route service returned ${response.status}`)
  return response.json() as Promise<T>
}

// Both the inspector and route lookup need this directory. Cancelling one
// route must not abort the shared request or cache a failed response.
export function loadStations() {
  stationList ??= request<Station[]>('https://rata.digitraffic.fi/api/v1/metadata/stations', AbortSignal.timeout(15000))
    .catch(error => {
      stationList = undefined
      throw error
    })
  return stationList
}

async function requestRoute(ids: string[], time: string, signal: AbortSignal): Promise<FeatureCollection<LineString>> {
  const path = ids.length > 2 ? [ids[0], ids.slice(1, -1).join(','), ids[ids.length - 1]] : ids
  const query = new URLSearchParams({ propertyName: 'geometria', time, srsName: 'epsg:4326', laajuus: 'reitti' })
  const data = await request<{ geometria: number[][][] }>(`${INFRA}/reitit/kaikki/${path.join('/')}.json?${query}`, signal)
  const features: FeatureCollection<LineString> = {
    type: 'FeatureCollection',
    features: (data.geometria ?? []).filter((line) => line.length >= 2).map((line) => ({
      type: 'Feature', properties: {},
      // EPSG:4326 from Infra API uses latitude, longitude axis order.
      geometry: { type: 'LineString', coordinates: line.map(([latitude, longitude]) => [longitude, latitude]) },
    })),
  }
  if (!features.features.length) throw new Error('Route geometry unavailable')
  return features
}

async function requestRouteChunks(ids: string[], time: string, signal: AbortSignal): Promise<FeatureCollection<LineString>> {
  const chunks: string[][] = []
  for (let index = 0; index < ids.length - 1; index += 7) {
    chunks.push(ids.slice(index, Math.min(index + 8, ids.length)))
  }
  const features: FeatureCollection<LineString>['features'] = []
  for (const chunk of chunks) {
    try {
      features.push(...(await requestRoute(chunk, time, signal)).features)
    } catch (error) {
      if (signal.aborted) throw error
      // Keep circular and unusually complex services usable by resolving each
      // consecutive timetable leg independently when a waypoint chunk fails.
      for (let index = 0; index < chunk.length - 1; index += 1) {
        if (chunk[index] === chunk[index + 1]) continue
        features.push(...(await requestRoute([chunk[index], chunk[index + 1]], time, signal)).features)
      }
    }
  }
  if (!features.length) throw new Error('Route geometry unavailable')
  return { type: 'FeatureCollection', features }
}

export async function loadTrainRoute(codes: string[], signal: AbortSignal): Promise<FeatureCollection<LineString>> {
  if (!stationIds) {
    const [infra, stations] = await Promise.all([
      request<Record<string, InfraStation[]>>(`${INFRA}/aikataulupaikat.json?propertyName=tunniste,uicKoodi&duration=PT0S`, signal),
      loadStations(),
    ])
    signal.throwIfAborted()
    const byUic = new Map(Object.values(infra).flat().map((station) => [station.uicKoodi, station.tunniste]))
    stationIds = new Map(stations.flatMap((station) => {
      const id = byUic.get(station.stationUICCode)
      return id ? [[station.stationShortCode, id] as const] : []
    }))
  }
  const stops = codes.filter((code, index) => index === 0 || code !== codes[index - 1])
  if (stops.length < 2) throw new Error('Insufficient timetable stops')
  const ids = stops.flatMap((code) => {
    const id = stationIds!.get(code)
    return id ? [id] : []
  }).filter((id, index, all) => index === 0 || id !== all[index - 1])
  if (ids.length < 2) throw new Error('Insufficient infrastructure matches')
  const today = new Date().toISOString().slice(0, 10)
  const key = today + '/' + ids.join(',')
  if (routes.has(key)) return routes.get(key)!
  const start = `${today}T00:00:00Z`
  const end = new Date(Date.parse(start) + 86400000).toISOString().replace('.000Z', 'Z')
  let features: FeatureCollection<LineString>
  try {
    features = await requestRoute(ids, `${start}/${end}`, signal)
  } catch (error) {
    if (signal.aborted || ids.length === 2) throw error
    // Long and circular services can exceed the route API's waypoint handling.
    // Resolve overlapping chunks so the complete timetable path remains visible.
    features = await requestRouteChunks(ids, `${start}/${end}`, signal)
  }
  if (routes.size >= 20) routes.delete(routes.keys().next().value!)
  routes.set(key, features)
  return features
}
