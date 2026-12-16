// Puhelimen ravintolasyöte: mitä kortteja ja missä järjestyksessä.
//
// MIKSI (omistaja 15.–16.12.2026): tapahtumien etusivu vaihtui syötteeksi
// ("tämä tuntuu vain niin paljon paremmalta"), ja omistaja halusi saman
// ravintoloihin. Yöksi sovittu muoto: kellonaikaan sidotut poiminnat isoina
// kortteina, keittiöt koostekortteina, suodattimet napin takana. Uutta-
// välilehti pysyy erillään, ja paikan infokortti on sama kuin ennen.
//
// SÄÄNNÖT
//  1. Ensin "Pöydät nyt" -poiminnat (lib/poyta-poiminnat): auki olevia,
//     päivittäin vaihtuvia, enintään 12.
//  2. Niiden jälkeen välilehden kuratoitu kärki (sama Suosituimmat-järjestys
//     kuin vanhassa näkymässä, auki olevat ensin) niin, että kortteja on
//     yhteensä enintään RAVINTOLASYOTE_ENINTAAN. Yöllä, kun auki olevia ei
//     ole tarpeeksi poiminnoiksi, syöte alkaa suoraan tästä.
//  3. Vain kuvallisia: iso kortti ilman kuvaa olisi väripohja, ja kuvattomia
//     on puolet paikoista. Kuvattomat löytyvät kategorioista ja koko listasta.
//  4. Sama paikka kerran, ketjusta (sama nimi) yksi toimipiste.
//  5. Koostekortti (esim. "Pizza · 84 paikkaa") muutaman kortin välein avaa
//     kategorian vanhan listan suodattimineen. Kooste tarvitsee vähintään
//     neljä kuvallista paikkaa, jotta kuvakooste täyttyy.
//
// Puhdasta logiikkaa ilman Reactia: testit scripts/test-categories.ts.

import type { Restaurant } from './types'

export const RAVINTOLASYOTE_ENINTAAN = 30
/** Koostekortti näytetään, kun näin monta paikkakorttia on näytetty. */
export const RAVINTOLAKOOSTEEN_PAIKAT = [3, 7, 12, 18]
export const RAVINTOLAKOOSTE_VAHINTAAN = 4

export interface RavintolaKoosteSyote {
  /** Alakategorian tunnus (RestaurantsView SUB_CATS). */
  id: string
  /** Kategorian paikat parhaasta alkaen. */
  paikat: readonly Restaurant[]
  /** Kuinka moni on auki juuri nyt (kutsuja laskee, null = ei tiedossa). */
  auki: number | null
}

export type RavintolaKohde =
  | { tyyppi: 'paikka'; r: Restaurant; osio: 'poiminta' | 'suosittu' }
  | { tyyppi: 'kooste'; id: string; kuvat: string[]; lkm: number; auki: number | null }
  /** Raja poimintojen ja kuratoidun kärjen välissä. */
  | { tyyppi: 'valiotsikko' }

const nimiAvain = (r: Restaurant) => r.name.toLowerCase().replace(/\s+/g, ' ').trim()

export function rakennaRavintolasyote(o: {
  poiminnat: readonly Restaurant[]
  suosituimmat: readonly Restaurant[]
  koosteet: readonly RavintolaKoosteSyote[]
}): RavintolaKohde[] {
  const idt = new Set<string>()
  const nimet = new Set<string>()
  const kortit: { r: Restaurant; osio: 'poiminta' | 'suosittu' }[] = []
  const lisaa = (r: Restaurant, osio: 'poiminta' | 'suosittu') => {
    if (kortit.length >= RAVINTOLASYOTE_ENINTAAN || !r.image) return
    const nimi = nimiAvain(r)
    if (idt.has(r.id) || nimet.has(nimi)) return
    idt.add(r.id); nimet.add(nimi)
    kortit.push({ r, osio })
  }
  for (const r of o.poiminnat) lisaa(r, 'poiminta')
  for (const r of o.suosituimmat) lisaa(r, 'suosittu')

  const koosteet = o.koosteet
    .map((k) => ({
      tyyppi: 'kooste' as const,
      id: k.id,
      kuvat: k.paikat.map((r) => r.image).filter((u): u is string => !!u).slice(0, 4),
      lkm: k.paikat.length,
      auki: k.auki,
    }))
    .filter((k) => k.kuvat.length >= RAVINTOLAKOOSTE_VAHINTAAN)
    .slice(0, RAVINTOLAKOOSTEEN_PAIKAT.length)

  const out: RavintolaKohde[] = []
  let seuraavaKooste = 0
  kortit.forEach((k, i) => {
    if (k.osio === 'suosittu' && i > 0 && kortit[i - 1].osio === 'poiminta') out.push({ tyyppi: 'valiotsikko' })
    out.push({ tyyppi: 'paikka', ...k })
    if (seuraavaKooste < koosteet.length && i + 1 === RAVINTOLAKOOSTEEN_PAIKAT[seuraavaKooste]) {
      out.push(koosteet[seuraavaKooste++])
    }
  })
  // Lyhyt syöte (harva välilehti): loput koosteet perään, jotta kategoriat
  // eivät katoa.
  while (seuraavaKooste < koosteet.length) out.push(koosteet[seuraavaKooste++])
  return out
}

// ── Kortin kuva-alue ja esittelyteksti ──────────────────────────────────────

export type RavintolaKuva = 'iso' | 'pieni' | 'ei'

/** Minkä kokoisena kuva näytetään, ennen kuin sitä on ladattu.
 *
 *  Paikkojen kuvista kaksi kolmasosaa on omassa kuvavarastossa
 *  (…/venue-images/*.webp), ja ne ovat noin 408 px leveitä (mitattu
 *  16.12.2026: 60 kuvan otoksessa 58 oli 400–480 px, loput kapeampia; 35 %
 *  pystykuvia). Koko ruudun levyisenä sellainen kuva olisi puhelimella
 *  kolminkertaiseksi venytetty ja suttuinen. Ne näytetään siksi samalla
 *  tavalla kuin tapahtumasyötteen pienet kuvat: terävänä kehyksessä
 *  sumennetun taustan päällä. Muut kuvat (paikan oma sivu, lehtikuva)
 *  oletetaan isoiksi, ja kortti korjaa oletuksen ladatun kuvan leveydestä. */
export function ravintolanKuva(image: string | null | undefined): RavintolaKuva {
  if (!image) return 'ei'
  return /\/venue-images\//.test(image) ? 'pieni' : 'iso'
}

const ENGLANTIA = /\b(?:the|and|with|our|welcome|your|from|for|is|are|we)\b/gi
/** Merkki, jolla esittely alkaa, kun se on paikan oma mainosteksti ("🌟🍽️ Welcome…"). */
const ALKAA_MERKILLA = /^[^\p{L}\p{N}"'(]/u

/** Kortin kaksirivinen esittely, tai tyhjä.
 *  Esittelyt tulevat kolmesta lähteestä: toimituksen suomenkieliset tekstit,
 *  Googlen englanninkieliset tiivistelmät ja paikkojen omat mainostekstit.
 *  Suomenkielisessä näkymässä englanninkielinen tai merkeillä alkava
 *  mainosteksti jätetään kortista pois (infokortissa se näkyy kuten ennen):
 *  kortin rivi on suositus, ei mainos. */
export function kortinEsittely(r: Pick<Restaurant, 'blurb' | 'blurbEn'>, lang: string): string {
  const fi = (r.blurb ?? '').replace(/\s+/g, ' ').trim()
  const en = (r.blurbEn ?? '').replace(/\s+/g, ' ').trim()
  const englantia = (t: string) => (t.match(ENGLANTIA)?.length ?? 0) >= 2
  if (lang === 'en') return en || (fi && englantia(fi) && !ALKAA_MERKILLA.test(fi) ? fi : '')
  if (!fi || ALKAA_MERKILLA.test(fi) || englantia(fi)) return ''
  return fi
}
