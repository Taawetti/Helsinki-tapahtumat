// Laskeutumissivun OMA lista samasta koosteesta kuin sovellusnäkymä.
//
// MIKSI. Sovellusnäkymä sivun yläosassa lukee yhdistettyä dataa (kaupungin
// kalenteri + lippukaupat + keikkapaikkojen omat kalenterit), mutta sivun
// oma lista sen alla luki pelkkää kaupungin kalenteria. Mitattu 11.12.2026:
// /tapahtumat/keikka listasi 9 keikkaa, kun sovelluksessa oli samalle viikolle
// 234; /tapahtumat/tanaan kertoi vilkkaimmiksi paikoiksi Vuotalon ja Vuosaaren
// kirjaston eikä listannut illan isoja keikkoja lainkaan. Hakukone lukee
// nimenomaan sivun omaa listaa, joten sivu näytti sille köyhemmältä kuin
// sovellus oikeasti on (haku "helsinki tapahtumat tänään" sijalla 39).
//
// MITEN. Sivu pyytää täsmälleen saman /api/events-osoitteen kuin sovellusnäkymän
// siemen (components/HomeShell → lib/ensiruudun-siemen haeKooste). Haku on
// jaettu prosessin sisällä, joten sivun renderöinti EI tee toista hakua:
// lista tulee datasta, joka on jo haettu siementä varten. Vain LÄMMITETYT
// ikkunat (tänään, huomenna, viikonloppu, viikko; app/api/warm) ovat käytössä,
// jotta sivun uusinta ei koskaan rakenna kylmää koostetta.
//
// LINKIT. Vain tapahtumalla, jolla on oma lähdesivu (kaupungin kalenteri,
// Ticketmaster, festivaali, käsin lisätty), on indeksoitava /e/-sivu
// (lib/event-links hasOwnEventPage). Muiden lähteiden rivit avautuvat /e/-
// osoitteessa vain ?d=-päivällä, ja se osoite laukaisee koostehaun: hakukone
// EI saa ryömiä niitä (app/e/[id]/jaettu-sivu). Siksi sellainen rivi linkittää
// järjestäjän tai lippukaupan sivulle, tai on pelkkä rivi ilman linkkiä.

import type { DateFilter, Event } from './types'
import { tapahtumaHakuParams } from './events-fetch'
import { haeKooste } from './ensiruudun-siemen'
import { omaOrigin } from './origin'
import { externalUrlFor, hasOwnEventPage, siistiLinkki } from './event-links'
import { getEventVibes } from './event-classify'
import { helsinkiDateOf, helsinkiToday } from './helsinki-time'
import { valitseHero } from './picks'
import { onTulossa } from './tulevat'
import { hintaTeksti } from './hinta-teksti'
import { httpsKuva } from './utils'

/** Sivun listan rivi. Sama muoto koosteen riville ja sivun vanhalle
 *  kalenterihaulle (varapolku), jotta listan piirto on yksi. */
export interface SivunRivi {
  id: string
  title: string
  shortDescription: string
  startTime: string
  endTime: string | null
  venue: string
  address: string
  categories: string[]
  ysoIds: string[]
  /** Sovelluksen luokittelu valmiina: listan järjestys (lib/seo-curation)
   *  lukee tämän eikä luokittele riviä uudelleen. */
  vibes?: string[]
  isFree: boolean
  price: string | null
  ticketUrl: string | null
  image: string | null
  /** Sivuston oma tapahtumasivu, kun tapahtumalla on sellainen; muuten null. */
  href: string | null
  /** Järjestäjän tai lippukaupan sivu riville, jolla ei ole omaa sivua. */
  ulkoinen: string | null
}

/** Onko tapahtuma Helsingissä. Sovelluksen kooste kattaa myös Espoon lähteitä
 *  (mitattu 11.12.2026: päivän 171 rivistä 17 Espoossa, esim. Entressen
 *  kirjasto), mutta nämä sivut lupaavat otsikossaan Helsingin: "Helsingissä on
 *  N tapahtumaa" ja "Vilkkaimmat paikat" pitävät paikkansa vain Helsingin
 *  riveistä. Kaupungiton rivi (keikkapaikan oma kalenteri) lasketaan mukaan. */
export function onHelsingissa(e: Pick<Event, 'location'>): boolean {
  const kaupunki = e.location?.city?.trim().toLowerCase()
  return !kaupunki || kaupunki === 'helsinki' || kaupunki === 'helsingfors'
}

/** Tapahtumasivun osoite riville, jolla on oma sivu. */
export function omaSivu(id: string): string {
  return `/e/${encodeURIComponent(id)}`
}

/** Koosteen tapahtuma sivun listan riviksi. */
export function sivunRiviksi(e: Event): SivunRivi {
  const oma = hasOwnEventPage(e)
  return {
    id: e.id,
    title: e.title,
    shortDescription: e.shortDescription ?? '',
    startTime: e.startTime,
    endTime: e.endTime ?? null,
    venue: e.location?.name ?? '',
    address: e.location?.streetAddress ?? '',
    categories: e.categories ?? [],
    ysoIds: e.ysoIds ?? [],
    vibes: e.vibes ?? getEventVibes(e),
    isFree: e.isFree,
    price: e.isFree ? null : hintaTeksti(e.price),
    ticketUrl: siistiLinkki(e.ticketUrl),
    image: httpsKuva(e.image),
    href: oma ? omaSivu(e.id) : null,
    ulkoinen: oma ? null : siistiLinkki(externalUrlFor(e)),
  }
}

/** Lämmitetyn ikkunan koko kooste (sama haku kuin sovellusnäkymän siemenellä).
 *  null = kooste ei vastannut → sivu käyttää omaa kalenterihakuaan. */
export async function haeIkkunanKooste(ikkuna: Extract<DateFilter, 'today' | 'tomorrow' | 'weekend' | 'week'>): Promise<Event[] | null> {
  const params = tapahtumaHakuParams({ dateFilter: ikkuna, page: 1, municipality: 'helsinki', bbox: '', activeCategories: [] })
  const kooste = await haeKooste(omaOrigin(), params)
  return kooste?.events ?? null
}

function paivaEteenpain(ymd: string, n: number): string {
  return new Date(Date.parse(`${ymd}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10)
}

/** Mistä lämmitetystä ikkunasta yhden kalenteripäivän tapahtumat saadaan.
 *  null = päivä on mennyt tai yli viikon päässä: sille ei ole lämmitettyä
 *  ikkunaa, eikä kylmää koostetta rakenneta sivun uusinnassa. */
export function paivanIkkuna(paiva: string, tanaan: string): 'today' | 'tomorrow' | 'week' | null {
  if (paiva === tanaan) return 'today'
  if (paiva === paivaEteenpain(tanaan, 1)) return 'tomorrow'
  if (paiva > tanaan && paiva <= paivaEteenpain(tanaan, 7)) return 'week'
  return null
}

/** Yhden Helsingin kalenteripäivän tapahtumat koosteesta, tai null. */
export async function haePaivanKooste(paiva: string, tanaan = helsinkiToday()): Promise<Event[] | null> {
  const ikkuna = paivanIkkuna(paiva, tanaan)
  if (!ikkuna) return null
  const kooste = await haeIkkunanKooste(ikkuna)
  return kooste ? kooste.filter((e) => helsinkiDateOf(e.startTime) === paiva) : null
}

/** Poimii kalenteripäivien Helsingin rivit, ei toistoa (sama tunniste kahdesta ikkunasta). */
export function paivienRivit(tapahtumat: readonly Event[], paivat: readonly string[]): SivunRivi[] {
  const sallitut = new Set(paivat)
  const mukana = new Set<string>()
  const out: SivunRivi[] = []
  for (const e of tapahtumat) {
    if (mukana.has(e.id) || !onHelsingissa(e) || !sallitut.has(helsinkiDateOf(e.startTime))) continue
    mukana.add(e.id)
    out.push(sivunRiviksi(e))
  }
  return out
}

/** Sivun esittelylauseen nostot: samat kortit, jotka sovellusnäkymä näyttää
 *  ylimpänä (lib/picks valitseHero), vielä tulossa olevista. Alle kahdella
 *  nostolla lause jätetään pois (tyhjä lista). */
export function sivunNostot(tapahtumat: readonly Event[], nyt: number, n = 3): SivunRivi[] {
  const tulevat = tapahtumat.filter((e) => onHelsingissa(e) && onTulossa(e, nyt))
  const nostot = valitseHero(tulevat, 5).slice(0, n).map(sivunRiviksi)
  return nostot.length >= 2 ? nostot : []
}
