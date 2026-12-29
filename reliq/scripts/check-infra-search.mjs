import assert from 'node:assert/strict'
import { loadInfraData, rankInfra, searchInfra, searchInfraByCode } from '../src/lib/infra-api.ts'

const originalFetch = globalThis.fetch
const signal = new AbortController().signal
const track = (id, name) => ({
  type: 'Feature',
  properties: { tunniste: id, tunnus: name },
  geometry: { type: 'MultiLineString', coordinates: [[[24, 60], [25, 61]]] },
})
const tracks = [track('1.2.3', 'HKI 416A'), track('1.2.4', 'HKI 416')]
const layers = []
let requests = 0
try {
  globalThis.fetch = async url => {
    const {pathname, searchParams} = new URL(url)
    if (searchParams.has('cql_filter')) {
      requests++
      assert.equal(searchParams.get('cql_filter'), "tunnus ILIKE 'hki 416%'")
      assert.ok(!searchParams.has('count') && !searchParams.has('bbox'))
    }
    return Response.json({type:'FeatureCollection', features: pathname.endsWith('/raiteet.geojson') ? tracks : []})
  }
  await loadInfraData([24, 60, 25, 61], signal, layer => layers.push(layer))
  const local = searchInfra(layers, ' HKI   416 ')
  assert.deepEqual(local.map(m => m.entity.title), ['HKI 416', 'HKI 416A'])
  assert.deepEqual(local[0].coordinates, [24.5, 60.5])
  assert.equal(searchInfra(layers, '1.2.4')[0].entity.title, 'HKI 416')
  const remote = await searchInfraByCode('hki416', signal)
  assert.deepEqual(remote, local)
  assert.equal(rankInfra([...remote, ...local], 'HKI 416').length, 2)
  for (const text of ['Helsinki', 'HKI %', "HKI 416'", 'a']) {
    assert.deepEqual(await searchInfraByCode(text, signal), [])
  }
  assert.equal(requests, 1)
  console.log('Infrastructure search, ranking, deduplication and geometry passed')
} finally {
  globalThis.fetch = originalFetch
}
