import type { Language } from './i18n'

export type Station = {
  stationShortCode: string
  stationUICCode: number
  stationName: string
  latitude?: number
  longitude?: number
  passengerTraffic?: boolean
}

// Use conventional names before applying the phonetic fallback. A qualifier
// can distinguish two different stops in the same city.
const russianNames = new Map(Object.entries({
  Helsinki: 'Хельсинки', Pasila: 'Пасила', Tampere: 'Тампере', Turku: 'Турку',
  Rovaniemi: 'Рованиеми', Jyväskylä: 'Ювяскюля', Joensuu: 'Йоэнсуу',
  Hämeenlinna: 'Хямеэнлинна', Seinäjoki: 'Сейняйоки', Riihimäki: 'Рийхимяки',
  Hyvinkää: 'Хювинкяа', Järvenpää: 'Ярвенпяа', Lappeenranta: 'Лаппеэнранта',
  Iisalmi: 'Ийсалми', Iittala: 'Ииттала', Pieksämäki: 'Пиексямяки',
  Lentoasema: 'Аэропорт Хельсинки-Вантаа', 'Pasila autojuna-asema': 'Пасила (автопоезда)',
  'Turku satama': 'Порт Турку', 'Kotkan satama': 'Порт Котка',
  'Loviisan satama': 'Порт Ловииса', 'Mustolan satama': 'Порт Мустола',
  'Haaparanta pohjoinen': 'Хапаранда-Северная', 'Hanko-Pohjoinen': 'Ханко-Северный',
  'Tornio-Itäinen': 'Торнио-Восточный', Ähtäri: 'Эхтяри', 'Eläinpuisto-Zoo': 'Эхтяри (зоопарк)',
  'Pohjois-Haaga': 'Северная Хаага', 'Pohjois-Louko': 'Северный Лоуко',
  'Moskova_(Leningradski)': 'Москва (Ленинградский вокзал)',
  'Pietari_(Finljandski)': 'Санкт-Петербург (Финляндский вокзал)',
  'Pietari_(Ladozhski)': 'Санкт-Петербург (Ладожский вокзал)',
  'Petroskoi / Petrozavodsk': 'Петрозаводск', Tver: 'Тверь', Viipuri: 'Выборг',
  Buslovskaja: 'Бусловская', Svetogorsk: 'Светогорск', Värtsilä: 'Вяртсиля',
  keskusta: '(центр)', tavara: '(грузовая)', lajittelu: '(сортировочная)',
  ratapiha: '(парк путей)', väliratapiha: '(промежуточный парк)',
  erkanemisvaihde: '(стрелка примыкания)',
}))

const letters: Record<string, string> = {
  a:'а', b:'б', c:'к', d:'д', e:'е', f:'ф', g:'г', h:'х', i:'и', j:'й',
  k:'к', l:'л', m:'м', n:'н', o:'о', p:'п', q:'к', r:'р', s:'с', t:'т',
  u:'у', v:'в', w:'в', x:'кс', y:'ю', z:'з', ä:'я', ö:'ё', å:'о',
  ja:'я', jä:'я', ju:'ю', je:'е', ää:'яа',
}

function transcribe(word: string) {
  const known = russianNames.get(word)
  if (known) return known
  const result = word.toLowerCase().replace(/j[aäue]|ää|[a-zäöå]/g, (part, i, source) => {
    if (part === 'e' && (!i || /[aouyöä]/.test(source[i - 1]))) return 'э'
    if (part === 'i' && i && /[aeouyöä]/.test(source[i - 1])) return 'й'
    return letters[part]
  })
  return word[0] === word[0].toUpperCase() ? result[0].toUpperCase() + result.slice(1) : result
}

function russianStationName(name: string) {
  const base = name.replace(/ asema$/i, '')
  return russianNames.get(base) ?? base.replace(/-raja$/, ' (граница)')
    .replace(/\([^)]*\)|[a-zäöå]+/gi, word => word.startsWith('(') ? word : transcribe(word))
}

function normalize(value: string) {
  return value.trim().toLowerCase().replace(/ё/g, 'е').replace(/[äå]/g, 'a').replace(/ö/g, 'o')
}

type StationEntry = {
  code: string
  center: [number, number]
  passenger: boolean
  aliases: string[]
}

export function buildStationDirectory(stations: Station[]) {
  const names = { ru: new Map<string, string>(), en: new Map<string, string>() }
  const entries: StationEntry[] = []
  for (const { stationShortCode: code, stationName, latitude, longitude, passengerTraffic } of stations) {
    if (!stationName?.trim()) continue
    const ru = russianStationName(stationName.trim())
    names.ru.set(code, ru)
    names.en.set(code, stationName)
    if (typeof latitude !== 'number' || typeof longitude !== 'number' ||
        !Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) continue
    entries.push({
      code, center: [longitude, latitude], passenger: !!passengerTraffic,
      aliases: [normalize(stationName), normalize(stationName.replace(/ asema$/i, '')), normalize(ru)],
    })
  }
  return { names, entries }
}

export type StationDirectory = ReturnType<typeof buildStationDirectory>

export function searchStations(directory: StationDirectory, query: string, language: Language) {
  const term = normalize(query)
  if (term.length < 2) return []
  const matches = []
  for (const { code, center, aliases, passenger } of directory.entries) {
    const exact = code.toLowerCase() === term || aliases.includes(term)
    if (!exact && !aliases.some(name => name.startsWith(term))) continue
    matches.push({
      id: 'station-' + code, stationCode: code, center, place_name: directory.names[language].get(code)!,
      rank: (exact ? 0 : 2) + (passenger ? 0 : 1),
    })
  }
  return matches.sort((a, b) => a.rank - b.rank).slice(0, 4)
}
