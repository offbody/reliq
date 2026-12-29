import assert from 'node:assert/strict'
import { buildStationDirectory, searchStations } from '../src/lib/stations.ts'

const examples = [
  ['HKI', 'Helsinki asema', 'Хельсинки'],
  ['PSL', 'Pasila asema', 'Пасила'],
  ['TPE', 'Tampere asema', 'Тампере'],
  ['TKU', 'Turku asema', 'Турку'],
  ['TUS', 'Turku satama', 'Порт Турку'],
  ['ROI', 'Rovaniemi', 'Рованиеми'],
  ['JY', 'Jyväskylä', 'Ювяскюля'],
  ['KV', 'Kouvola asema', 'Коувола'],
  ['R060', 'Riihimäki (R060)', 'Рийхимяки (R060)'],
]
const stations = examples.map(([stationShortCode, stationName], i) => ({
  stationShortCode, stationName, stationUICCode: i + 1, latitude: 60, longitude: 24, passengerTraffic: true,
}))
const directory = buildStationDirectory([...stations, { stationShortCode: 'X', stationName: 'Oulu asema' }])
for (const [code, original, ru] of examples) {
  assert.equal(directory.names.ru.get(code), ru)
  assert.equal(directory.names.en.get(code), original)
  assert.equal(searchStations(directory, ru, 'en')[0].place_name, original)
  assert.equal(searchStations(directory, original, 'ru')[0].place_name, ru)
}
assert.equal(searchStations(directory, ' JYVASKYLA ', 'ru')[0].stationCode, 'JY')
assert.equal(searchStations(directory, 'хел', 'en')[0].stationCode, 'HKI')
assert.deepEqual(searchStations(directory, 'hki', 'ru')[0].center, [24, 60])
assert.deepEqual(searchStations(directory, 'HKI 416', 'ru'), [])
assert.equal(directory.names.ru.get('X'), 'Оулу')
assert.deepEqual(searchStations(directory, 'Оулу', 'ru'), [])
console.log('Station localization and bilingual search passed')
