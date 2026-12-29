import type { ExpressionSpecification, StyleSpecification } from 'maplibre-gl'
import type { Language } from './i18n'

export const LABEL_LANGUAGE = 'reliq-label-language'

// Configure labels before the first tiles are laid out. Switching languages
// later only changes MapLibre's state, leaving application overlays intact.
export function withLabelLanguage(style: StyleSpecification, language: Language): StyleSpecification {
  return {
    ...style,
    state: { ...style.state, [LABEL_LANGUAGE]: { default: language } },
    layers: style.layers.map(layer => {
      if (layer.type !== 'symbol' || layer.source !== 'maptiler_planet_v4') return layer
      const field = layer.layout?.['text-field']
      // Only localize name fields, never route numbers or other identifiers.
      // MapLibre only expands {name} tokens outside expressions.
      let original: ExpressionSpecification
      if (field === '{name}') original = ['get', 'name']
      else if (Array.isArray(field) && field[0] === 'coalesce' &&
        Array.isArray(field[1]) && field[1][0] === 'get' && field[1][1] === 'name:en') original = field
      else return layer
      return {
        ...layer,
        layout: {
          ...layer.layout,
          'text-field': [
            'case', ['==', ['global-state', LABEL_LANGUAGE], 'ru'],
            ['coalesce', ['get', 'name:ru'], ['get', 'name'], ['get', 'name:en'], ''],
            original,
          ],
        },
      }
    }),
  }
}
