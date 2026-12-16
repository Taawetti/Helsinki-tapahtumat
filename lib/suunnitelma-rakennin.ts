// Suunnitelma-välilehden rakennin: säännöt sille, mitä listoissa näytetään ja
// mihin kohtaan lisätty askel asettuu. Puhdasta logiikkaa (testit
// scripts/test-categories.ts); näkymä on components/SuunnitelmaRakennin.
//
// MIKSI (omistaja 16.12.2026: "suunnitelma pitäisi pystyä tekemään siltä
// sivulta"). Välilehden napit "Selaa tapahtumia" ja "+ Lisää tapahtuma"
// veivät Tapahtumat-välilehdelle, josta piti etsiä tapahtuma, avata sen
// infokortti, painaa "Lisää suunnitelmaan" ja palata itse takaisin.
// Ravintolaa tai omaa askelta ei voinut lisätä välilehdeltä lainkaan.
// Mitattu 16.11.–16.12.2026: välilehden avasi 25 kävijää, joista 14 näki
// tyhjän sivun eikä lisännyt mitään; 23 kävijää lisäsi jotain infokortista,
// ja heistä 12 ei koskaan avannut välilehteä.

import type { Event, Restaurant } from './types'
import { VIBES } from './types'
import { getEventVibes } from './event-classify'
import { onLoppuunmyyty } from './syote'
import { poimintaJarjestys, jarjestaKeikkalista } from './picks'
import type { SuunnitelmaAskel } from './suunnitelma'
import { walkMinutesBetween } from './group'
import { isOpenAt } from './opening-hours'
import { DUR_H, TRAVEL_BUFFER_H } from './group-scheduler'
import { helsinkiDateOf, helsinkiMinutesOfDay } from './helsinki-time'
import { addDays } from './arvo-ilta'
import { tuntematonAika } from './utils'

/** Tapahtuman alkamishetki desimaalitunteina Helsingin aikaa, tai null kun
 *  lähde ei kerro kellonaikaa. */
export function alkuTunti(iso: string | undefined): number | null {
  return iso && !tuntematonAika(iso) ? helsinkiMinutesOfDay(iso) / 60 : null
}

/** Kuuluuko tapahtuma suunnitelman päivään. Aamuyön tunnit (ennen klo 05)
 *  kuuluvat edelliseen iltaan: klubi-ilta la 00.30 on perjantain suunnitelmaa. */
export function kuuluuPaivaan(iso: string, paiva: string): boolean {
  const pv = helsinkiDateOf(iso)
  if (pv === paiva) return true
  const h = alkuTunti(iso)
  return pv === addDays(paiva, 1) && h !== null && h < 5
}

/** Mihin kohtaan uusi tapahtuma asettuu: kellonaikansa mukaan muiden
 *  kiinteäaikaisten tapahtumien väliin. Käyttäjän järjestys on sovittimessa
 *  laki, joten klo 19 keikka listan lopussa klo 20.30 keikan jälkeen antaisi
 *  heti varoituksen "et ehdi". Ajaton tapahtuma menee loppuun. */
export function tapahtumanKohta(askeleet: readonly Pick<SuunnitelmaAskel, 'ankkuriISO'>[], startISO: string): number {
  if (tuntematonAika(startISO)) return askeleet.length
  const alku = new Date(startISO).getTime()
  const i = askeleet.findIndex((a) => !!a.ankkuriISO && !tuntematonAika(a.ankkuriISO) && new Date(a.ankkuriISO).getTime() > alku)
  return i < 0 ? askeleet.length : i
}

/** Milloin askel pitää aloittaa, jotta ehtii seuraavaan: seuraavan alku
 *  miinus oma kesto, kävely ja siirtymäpuskuri, alaspäin varttiin. */
export function aikaEnnen(seuraavanAlku: number, kestoH: number, kavelyMin: number | undefined): number {
  return Math.floor((seuraavanAlku - kestoH - (kavelyMin ?? 0) / 60 - TRAVEL_BUFFER_H) * 4) / 4
}

/** Milloin syödään, jotta ehtii tapahtumaan (ruokailu 1,5 h). */
export function ruokaAikaEnnen(tapahtumaTunti: number, kavelyMin: number | undefined): number {
  return aikaEnnen(tapahtumaTunti, DUR_H.food, kavelyMin)
}

/** Kahvilakäynnin kesto suunnitelmassa: tunti, ei ravintolan puoltatoista. */
export const KAHVILAN_KESTO_H = 1

export interface PaikkaEhdotus {
  r: Restaurant
  /** Kävelyminuutit ankkuripaikasta; undefined = sama kortteli tai ei ankkuria. */
  kavelyMin?: number
}

/** Kävelymatkan katto ehdotuksille. */
export const EHDOTUS_KAVELY_MAX = 15
export const EHDOTUKSIA_ENINTAAN = 20

/** Ravintola- tai baariehdotukset suunnitelmaan.
 *
 *  - Laji: 'ruoka' = ravintolat, 'kahvi' = kahvilat (omistaja 16.12.2026),
 *    'drinkit' = baarit ja yökerhot.
 *  - Auki valittuna hetkenä. Paikka, jonka aukioloja ei tunneta, kelpaa vain
 *    täytteeksi, jos varmasti auki olevia on alle viisi.
 *  - Lähellä ankkuria (yleensä tapahtumapaikka): enintään 15 min kävely.
 *    Ilman ankkuria koko kaupungista.
 *  - Järjestys: arvosana, josta kävelymatka vähentää (10 min = 0,3 tähteä).
 *    Vähän arvosteltu paikka ei nouse kärkeen pelkällä viiden tähden
 *    keskiarvolla: alle 30 arvostelun paikat jäävät pois.
 *
 *  @param o.hetki  hetki, jolloin paikan pitää olla auki */
export function ehdotaPaikat(restaurants: readonly Restaurant[], o: {
  laji: 'ruoka' | 'kahvi' | 'drinkit'
  hetki: Date
  lahella?: { lat?: number; lon?: number } | null
  ohita?: ReadonlySet<string>
}): PaikkaEhdotus[] {
  const tyypit: Restaurant['type'][] = o.laji === 'ruoka' ? ['ravintola'] : o.laji === 'kahvi' ? ['kahvila'] : ['baari', 'yokerho']
  const ankkuri = o.lahella && o.lahella.lat != null && o.lahella.lon != null ? o.lahella : null
  const ehdokkaat: (PaikkaEhdotus & { auki: boolean; pisteet: number })[] = []
  for (const r of restaurants) {
    if (!tyypit.includes(r.type) || o.ohita?.has(r.id)) continue
    if (r.lat == null || r.lon == null) continue
    if ((r.googleRating ?? 0) < 4 || (r.reviewCount ?? 0) < 30) continue
    const auki = isOpenAt(r.openingHours, o.hetki)
    if (auki === false) continue
    // walkMinutesBetween palauttaa undefined samassa korttelissa (alle 150 m).
    const kavelyMin = ankkuri ? walkMinutesBetween(ankkuri, r) : undefined
    if (kavelyMin !== undefined && kavelyMin > EHDOTUS_KAVELY_MAX) continue
    ehdokkaat.push({ r, kavelyMin, auki: auki === true, pisteet: (r.googleRating ?? 0) - (kavelyMin ?? 0) * 0.03 })
  }
  const jarj = (l: typeof ehdokkaat) => l.sort((a, b) => b.pisteet - a.pisteet || (b.r.reviewCount ?? 0) - (a.r.reviewCount ?? 0))
  const varmat = jarj(ehdokkaat.filter((e) => e.auki))
  const lista = varmat.length >= 5 ? varmat : [...varmat, ...jarj(ehdokkaat.filter((e) => !e.auki))]
  return lista.slice(0, EHDOTUKSIA_ENINTAAN).map(({ r, kavelyMin }) => ({ r, kavelyMin }))
}

/** Ensimmäinen kiinteäaikainen tapahtuma: sen ympärille ilta rakentuu. */
export function paaTapahtuma<T extends Pick<SuunnitelmaAskel, 'ankkuriISO' | 'tyyppi'>>(askeleet: readonly T[]): { askel: T; indeksi: number } | null {
  const i = askeleet.findIndex((a) => a.tyyppi === 'tapahtuma' && alkuTunti(a.ankkuriISO) !== null)
  return i < 0 ? null : { askel: askeleet[i], indeksi: i }
}

/** Tapahtumat, jotka eivät kuulu annettuun päivään (päivän vaihto poistaa ne). */
export function vieraanPaivanTapahtumat<T extends Pick<SuunnitelmaAskel, 'ankkuriISO' | 'tyyppi'>>(askeleet: readonly T[], paiva: string): T[] {
  return askeleet.filter((a) => a.tyyppi === 'tapahtuma' && !!a.ankkuriISO && !kuuluuPaivaan(a.ankkuriISO, paiva))
}

/** Tapahtumalistan rivit: vain päivään kuuluvat. */
export function paivanTapahtumat(events: readonly Event[], paiva: string): Event[] {
  return events.filter((e) => kuuluuPaivaan(e.startTime, paiva))
}

// ── Tapahtumalistan lajirivi ────────────────────────────────────────────────
//
// Omistaja 16.12.2026: "en pysty valitsemaan mitään tapahtumakategoriaa".
// Lisäysarkin tapahtumalista oli yksi lista (syötteen oma valikoima), joten
// lajin mukaan pääsi valitsemaan vain kiertämällä Tapahtumat-välilehden
// kautta. Lajirivi näyttää VAIN lajit, joissa on sinä päivänä tapahtumia
// (ei tyhjiä nappeja), ja lajin valinta näyttää KAIKKI sen lajin tapahtumat,
// ei vain syötteen poimintoja. Luokittelu on sama kuin Lajit-valikossa
// (getEventVibes), jotta sama tapahtuma löytyy samasta lajista kummassakin.

export const LAJI_ILMAINEN = 'ilmainen'
export const LAJIN_RIVEJA_ENINTAAN = 40

/** Lajit, joissa on tapahtumia: Ilmaiset ensin, sitten VIBES-järjestys
 *  (sama kuin Lajit-valikossa). */
export function tapahtumaLajit(events: readonly Event[]): string[] {
  const on = new Set<string>()
  let ilmaisia = false
  for (const e of events) {
    if (onLoppuunmyyty(e)) continue
    if (e.isFree) ilmaisia = true
    for (const v of getEventVibes(e)) on.add(v)
  }
  return [...(ilmaisia ? [LAJI_ILMAINEN] : []), ...VIBES.filter((v) => on.has(v.id)).map((v) => v.id)]
}

/** Lajin tapahtumat SAMASSA JÄRJESTYKSESSÄ kuin Lajit-valikon lista
 *  (components/HomeClient koCatEvents): ykköskori ennen kakkoskoria ja
 *  poimintapisteet (omistaja 4.9.2026: "kirjaston ukulelejamit ei
 *  Keikka-listan kärkeen", 24.9.2026: klo 12.30 ompelupaja ei kategorian
 *  kärkeen), Keikka paikan koon mukaan (9.12.2026). Pelkkä kellonaikajärjestys
 *  nosti kirjastojen tilaisuudet listan alkuun. Loppuunmyydyt pois: sinne ei
 *  pääse. */
export function lajinTapahtumat(events: readonly Event[], laji: string): Event[] {
  const osuu = laji === LAJI_ILMAINEN ? (e: Event) => !!e.isFree : (e: Event) => getEventVibes(e).includes(laji)
  const lajin = events.filter((e) => osuu(e) && !onLoppuunmyyty(e))
  const jarjestetty = laji === 'keikka' ? jarjestaKeikkalista(lajin) : [...lajin].sort(poimintaJarjestys)
  return jarjestetty.slice(0, LAJIN_RIVEJA_ENINTAAN)
}
