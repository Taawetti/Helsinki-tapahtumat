// Esikatselun kello: paikallisella kehityspalvelimella osoitteen ?kello=18:30
// siirtää sovelluksen "nyt"-hetken tämän päivän kyseiseen kellonaikaan
// (Helsingin aikaa). Kello käy siitä eteenpäin normaalisti.
//
// MIKSI. Kellonajasta riippuvat näkymät (Seuraavaksi, jo alkaneiden karsinta)
// näyttävät eri sisällön aamulla, illalla ja yöllä, ja omistajan pitää nähdä
// ne puhelimellaan ennen julkaisua eikä vasta kello 23 (16.12.2026).
//
// VAIN KEHITYSPALVELIMELLA: tuotantokäännöksessä ehto on vakio false ja
// funktio palauttaa aina oikean kellon.

import { helsinkiISO, helsinkiToday } from './helsinki-time'

/** Siirtymä millisekunteina, tai 0 kun osoitteessa ei ole kelvollista kelloa. */
export function kellonSiirto(haku: string, oikeaNyt: number, tanaan: string): number {
  const m = /^(\d{1,2})[:.](\d{2})$/.exec(new URLSearchParams(haku).get('kello') ?? '')
  if (!m) return 0
  const h = Number(m[1]), min = Number(m[2])
  if (h > 23 || min > 59) return 0
  const [v, k, p] = tanaan.split('-').map(Number)
  return new Date(helsinkiISO(v, k, p, h, min)).getTime() - oikeaNyt
}

let siirto: number | undefined

export function esikatseluNyt(): number {
  if (process.env.NODE_ENV !== 'development' || typeof window === 'undefined') return Date.now()
  // Luetaan kerran: sovellus voi kirjoittaa osoitteen uudelleen myöhemmin.
  siirto ??= kellonSiirto(window.location.search, Date.now(), helsinkiToday())
  return Date.now() + siirto
}
