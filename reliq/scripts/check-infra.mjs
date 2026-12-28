import assert from 'node:assert/strict'
import { INFRA_ENTITIES, loadInfraData } from '../src/lib/infra-api.ts'

const bbox = [24.84, 60.125, 25.04, 60.23]
const originalFetch = globalThis.fetch
const empty = () => Response.json({ features: [] })
try {
  const slow = Promise.withResolvers()
  const first = Promise.withResolvers()
  const progress = []
  globalThis.fetch = async url => {
    if (url.includes('/raiteet.')) return slow.promise
    if (url.includes('/sillat.')) return new Response(null, { status: 503 })
    if (url.includes('/laiturit.')) return Response.json({ features: [{
      type: 'Feature', properties: { tunniste: '1.2', tunnus: 'P1' },
      geometry: { type: 'Point', coordinates: [24.94, 60.17] },
    }] })
    return empty()
  }
  const loading = loadInfraData(bbox, new AbortController().signal, (layer, count) => {
    progress.push(count)
    if (layer.kind === 'platform') first.resolve(layer)
  })
  // The platform and its inspector must work while tracks are still pending.
  const platform = await first.promise
  const key = platform.data.features[0].properties.infraKey
  assert.equal(platform.entities.get(key)().title, 'P1')
  slow.resolve(empty())
  const result = await loading
  assert.equal(result.completed, INFRA_ENTITIES.length - 1)
  assert.equal(result.objects, 1)
  assert.deepEqual(progress, Array.from({ length: result.completed }, (_, i) => i + 1))

  let requests = 0
  let trackAttempts = 0
  globalThis.fetch = async url => {
    requests++
    if (url.includes('/raiteet.') && ++trackAttempts === 1) throw new DOMException('Timed out', 'AbortError')
    return empty()
  }
  const recovered = await loadInfraData(bbox, new AbortController().signal, () => {})
  assert.equal(requests, INFRA_ENTITIES.length + 1)
  assert.equal(recovered.completed, INFRA_ENTITIES.length)
  assert.equal(recovered.timedOut, false)

  const controller = new AbortController()
  const late = Promise.withResolvers()
  globalThis.fetch = async () => late.promise.then(empty)
  const stale = loadInfraData(bbox, controller.signal, () => assert.fail('Stale layer published'))
  controller.abort()
  late.resolve()
  assert.equal((await stale).completed, 0)

  globalThis.fetch = async () => { throw new DOMException('Timed out', 'AbortError') }
  const failed = await loadInfraData(bbox, new AbortController().signal, () => assert.fail('Failed layer published'))
  assert.deepEqual(failed, { completed: 0, objects: 0, timedOut: true })
  console.log('Infra API: progressive loading, inspector, partial failure, cancellation and timeout passed')
} finally {
  globalThis.fetch = originalFetch
}
