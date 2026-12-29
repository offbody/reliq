import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createExpression, validateStyleMin } from '@maplibre/maplibre-gl-style-spec'
import { LABEL_LANGUAGE, withLabelLanguage } from '../src/lib/map-labels.ts'

const style = JSON.parse(await readFile(new URL('../public/rail-control-style.json', import.meta.url), 'utf8'))
const original = structuredClone(style)
const localized = withLabelLanguage(style, 'ru')
assert.deepEqual(style, original)
assert.deepEqual(validateStyleMin(localized), [])
assert.equal(localized.state[LABEL_LANGUAGE].default, 'ru')
assert.equal(withLabelLanguage(style, 'en').state[LABEL_LANGUAGE].default, 'en')

for (const [index, layer] of localized.layers.entries()) {
  const before = original.layers[index]
  const field = before.layout?.['text-field']
  if (!field) {
    assert.deepEqual(layer, before)
    continue
  }
  const expression = createExpression(layer.layout['text-field'])
  assert.equal(expression.result, 'success', layer.id)
  const label = (language, properties) => expression.value.evaluate(
    { zoom: 12, globalState: { [LABEL_LANGUAGE]: language } }, { type: 1, properties },
  )
  const names = { name: 'Turku', 'name:ru': 'Турку', 'name:en': 'Test English' }
  assert.equal(label('ru', names), 'Турку', layer.id)
  assert.equal(label('en', names), field === '{name}' ? names.name : names['name:en'], layer.id)
  assert.equal(label('ru', { name: 'Katu', 'name:en': 'Street' }), 'Katu', layer.id)
  assert.equal(label('ru', { 'name:en': 'Street' }), 'Street', layer.id)
  assert.equal(label('ru', {}), '', layer.id)
}
console.log('Map label languages, fallbacks and original style passed')
