// Kaupunginosat tiivistettynä seitsemäksi alueeksi (puhelimen syöte-etusivun
// Kaupunginosat-valikko).
//
// MIKSI. Valikossa oli 14 kaupunginosaa (lib/types NEIGHBORHOODS), joiden
// rajaukset menevät päällekkäin. Mitattu 16.12.2026 viikon tapahtumista:
// Hakaniemen 61 tapahtumasta 60 oli myös Kalliossa, Kampin 114:stä 103
// Keskustassa ja Punavuoren 99:stä 97 Keskustassa. Lisäksi 201 tapahtumaa
// 607:stä ei kuulunut mihinkään kaupunginosaan (Pasila, pohjoinen, länsi).
// Omistaja: "kaupunginosat voisi tiivistää tärkeimpiin, esim. Kallion sisään
// Sörnäinen ja Hakaniemi".
//
// RAJAT EIVÄT MENE PÄÄLLEKKÄIN: piste kuuluu ENSIMMÄISEEN alueeseen, jonka
// jokin suorakulmio sen sisältää (alueOf), joten järjestys alla on myös
// etusijajärjestys. Rajat on vedetty tunnettujen paikkojen mukaan
// (testit scripts/test-categories.ts): Finlandia-talo ja Oopperatalo ovat
// Töölöä, Musiikkitalo ja Kiasma Keskustaa, Kaupunginteatteri ja
// Kulttuuritalo Kalliota, Messukeskus Pohjois-Helsinkiä.
//
// NEIGHBORHOODS EI MUUTU: hakusivut (/tapahtumat/kallio), sivukartta ja
// työpöydän valikko käyttävät sitä edelleen, ja vanhat osoitteet toimivat.

/** [minLon, minLat, maxLon, maxLat] */
type Laatikko = readonly [number, number, number, number]

export interface Alue {
  /** Etuliite "alue-" erottaa tunnuksen kaupunginosan tunnuksesta (hoodFilter
   *  kantaa kumpaa tahansa). */
  id: string
  nimi: string
  nimiEn: string
  /** "Tapahtumat Kalliossa" */
  inessiivi: string
  /** Mitä alue sisältää, laatan toiselle riville. */
  sisaltaa: string
  laatikot: readonly Laatikko[]
}

export const ALUEET: readonly Alue[] = [
  {
    id: 'alue-keskusta', nimi: 'Keskusta', nimiEn: 'City centre', inessiivi: 'Keskustassa',
    sisaltaa: 'Kamppi · Kruununhaka · Katajanokka',
    // Länsiosa (Kamppi) ulottuu Musiikkitalon korkeudelle; sen pohjoispuoli
    // (Kansallismuseo, Finlandia-talo) on Töölöä. Itäosan pohjoisraja on
    // Pitkäsilta.
    laatikot: [[24.920, 60.1645, 24.938, 60.1745], [24.938, 60.1645, 24.990, 60.1765]],
  },
  {
    id: 'alue-kallio', nimi: 'Kallio', nimiEn: 'Kallio', inessiivi: 'Kalliossa',
    sisaltaa: 'Sörnäinen · Hakaniemi · Vallila',
    // Hakaniemi, Kallio, Alppila ja Sörnäinen; pohjoisosa vain Vallila ja
    // Hermanni (Itä-Pasila jää Pohjois-Helsinkiin).
    laatikot: [[24.938, 60.1765, 24.992, 60.198], [24.948, 60.198, 24.992, 60.214]],
  },
  {
    id: 'alue-punavuori', nimi: 'Punavuori ja Eira', nimiEn: 'Punavuori & Eira', inessiivi: 'Punavuoressa ja Eirassa',
    sisaltaa: 'Ullanlinna · Jätkäsaari · Suomenlinna',
    // Länsiraja Ruoholahden ja Jätkäsaaren mukaan (Kaapelitehdas, Tanssin
    // talo), ja Suomenlinna omana laatikkonaan: lautta lähtee Kauppatorilta,
    // mutta saari on etelässä.
    laatikot: [[24.895, 60.145, 24.970, 60.1645], [24.970, 60.135, 25.010, 60.155]],
  },
  {
    id: 'alue-toolo', nimi: 'Töölö', nimiEn: 'Töölö', inessiivi: 'Töölössä',
    sisaltaa: 'Meilahti · Munkkiniemi · Olympiastadion',
    laatikot: [[24.860, 60.1745, 24.938, 60.198], [24.895, 60.1645, 24.920, 60.1745]],
  },
  {
    id: 'alue-ita', nimi: 'Itä-Helsinki', nimiEn: 'East Helsinki', inessiivi: 'Itä-Helsingissä',
    sisaltaa: 'Itäkeskus · Vuosaari · Herttoniemi',
    laatikot: [[24.992, 60.140, 25.260, 60.245]],
  },
  {
    id: 'alue-pohjoinen', nimi: 'Pohjois-Helsinki', nimiEn: 'North Helsinki', inessiivi: 'Pohjois-Helsingissä',
    sisaltaa: 'Pasila · Käpylä · Malmi · Kannelmäki',
    laatikot: [[24.830, 60.198, 25.120, 60.262]],
  },
  {
    id: 'alue-espoo-vantaa', nimi: 'Espoo ja Vantaa', nimiEn: 'Espoo & Vantaa', inessiivi: 'Espoossa ja Vantaalla',
    sisaltaa: 'Tapiola · Leppävaara · Tikkurila',
    laatikot: [[24.500, 60.100, 24.830, 60.360], [24.830, 60.262, 25.260, 60.400]],
  },
]

const sisalla = ([minLon, minLat, maxLon, maxLat]: Laatikko, lat: number, lon: number) =>
  lat >= minLat && lat < maxLat && lon >= minLon && lon < maxLon

/** Alue, johon piste kuuluu (ensimmäinen osuma), tai null. */
export function alueOf(lat: number | null | undefined, lon: number | null | undefined): Alue | null {
  if (typeof lat !== 'number' || typeof lon !== 'number') return null
  return ALUEET.find((a) => a.laatikot.some((l) => sisalla(l, lat, lon))) ?? null
}

export const etsiAlue = (id: string | null | undefined): Alue | null => ALUEET.find((a) => a.id === id) ?? null
