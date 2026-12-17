// Paikat, joita ei näytetä sovelluksessa lainkaan (omistajan päätös).
//
// Ravintoladata tulee OpenStreetMapista, joten paikkaa ei voi poistaa
// lähteestä: se palaisi seuraavassa haussa. Lista suodatetaan /api/restaurants
// -vastauksesta, jolloin paikka katoaa kaikista näkymistä (lista, kartta,
// suunnitelma, haku) samalla kertaa.
//
// Tunniste on NIMI JA SIJAINTI: pelkkä nimi piilottaisi myös samannimisen
// paikan muualta (ketjut, yleiset nimet). OSM-tunnus ei riitä yksin, koska
// kartoittaja voi piirtää kohteen uudelleen ja tunnus vaihtuu.

import { haversineMeters } from './group'

interface Piilotettu { nimi: string; lat: number; lon: number; syy: string }

export const PIILOTETUT_PAIKAT: readonly Piilotettu[] = [
  // Omistaja 17.12.2026 baarilistan läpikäynnissä: "ei tarvi sovellukseen".
  { nimi: 'Suski', lat: 60.2525569, lon: 25.0087101, syy: 'omistaja 17.12.2026' },
  { nimi: 'Felt Bay', lat: 60.1975597, lon: 24.9000614, syy: 'omistaja 17.12.2026' },
  { nimi: 'Malmintori', lat: 60.2533125, lon: 25.011546, syy: 'omistaja 17.12.2026' },
]

/** Sama nimi (kirjainkoosta välittämättä) enintään 300 metrin päässä.
 *  Koordinaatiton paikka piilotetaan pelkällä nimellä: sitä ei voi erottaa. */
export function onPiilotettu(r: { name: string; lat?: number | null; lon?: number | null }): boolean {
  const nimi = r.name.toLowerCase().trim()
  return PIILOTETUT_PAIKAT.some((p) => p.nimi.toLowerCase() === nimi
    && (r.lat == null || r.lon == null || haversineMeters(r.lat, r.lon, p.lat, p.lon) <= 300))
}
