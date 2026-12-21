export const SETTINGS_KEY = 'trailo.scene.v1'
export const defaultSettings = {
  layers: { 'finland-trains': true, 'infra-assets': true, rail: true, buildings: true, roads: true, labels: true } as Record<string, boolean>,
  terrainEnabled: true,
  autoRotate: true,
  followTrain: true,
  trainMode: 'dot' as 'dot' | 'locomotive',
  infraMode: 'icon' as 'point' | 'icon',
  language: 'ru' as 'ru' | 'en',
}

export function readSceneSettings() {
  const settings = { ...defaultSettings, layers: { ...defaultSettings.layers } }
  try {
    const stored = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}')
    if (!stored || typeof stored !== 'object') return settings
    for (const key of ['terrainEnabled', 'autoRotate', 'followTrain'] as const) {
      if (typeof stored[key] === 'boolean') settings[key] = stored[key]
    }
    if (stored.trainMode === 'dot' || stored.trainMode === 'locomotive') settings.trainMode = stored.trainMode
    if (stored.infraMode === 'point' || stored.infraMode === 'icon') settings.infraMode = stored.infraMode
    if (stored.language === 'ru' || stored.language === 'en') settings.language = stored.language
    for (const key of Object.keys(settings.layers)) {
      if (typeof stored.layers?.[key] === 'boolean') settings.layers[key] = stored.layers[key]
    }
  } catch { /* Use defaults when storage is unavailable or contains invalid JSON. */ }
  return settings
}
