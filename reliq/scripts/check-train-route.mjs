import assert from 'node:assert/strict'
import { loadStations, loadTrainRoute } from '../src/lib/train-route.ts'

const originalFetch = globalThis.fetch
const directory = Promise.withResolvers()
let stationRequests = 0
let routeRequests = 0
try {
  globalThis.fetch = async url => {
    if (url.endsWith('/metadata/stations')) {
      stationRequests++
      if (stationRequests === 1) return new Response(null, { status: 503 })
      return directory.promise
    }
    if (url.includes('/aikataulupaikat.json')) {
      return Response.json({ stations: [{ uicKoodi: 1, tunniste: 'a' }, { uicKoodi: 2, tunniste: 'b' }] })
    }
    assert.ok(url.includes('/reitit/kaikki/a/b.json'))
    routeRequests++
    return Response.json({ geometria: [[[60, 24], [61, 25]]] })
  }

  // A transient error must allow retry. The inspector and both routes then
  // share a single pending request, even when the first selection is cleared.
  await assert.rejects(loadStations(), /503/)
  const stations = loadStations()
  const old = new AbortController()
  const cancelled = loadTrainRoute(['A', 'B'], old.signal)
  old.abort()
  const current = new AbortController()
  const route = loadTrainRoute(['A', 'B'], current.signal)
  directory.resolve(Response.json([
    { stationUICCode: 1, stationShortCode: 'A', stationName: 'Alpha' },
    { stationUICCode: 2, stationShortCode: 'B', stationName: 'Beta' },
  ]))
  await assert.rejects(cancelled, { name: 'AbortError' })
  assert.equal((await stations)[0].stationName, 'Alpha')
  const data = await route
  assert.deepEqual(data.features[0].geometry.coordinates, [[24, 60], [25, 61]])
  assert.equal(await loadTrainRoute(['A', 'B'], current.signal), data)
  assert.equal(stationRequests, 2)
  assert.equal(routeRequests, 1)
  console.log('Station directory retry, request sharing, cancellation and route cache passed')
} finally {
  globalThis.fetch = originalFetch
}
