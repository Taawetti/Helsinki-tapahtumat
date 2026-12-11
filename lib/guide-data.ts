// Oppaiden datanhaku — JAETTU sekä SEO-sivuille (app/saunat, /terassit,
// /jamit, /kirpputorit, /ilmaiset-museot) että etusivun in-app-oppaille
// (/api/guides/[slug] → GuideInlineView). Omistaja 25.8.2026: "kaikki pysyy
// tässä etusivun näkymässä" — oppaat avautuvat etusivulla kuten kaupungin-
// osasuodatinkin, SEO-sivut säilyvät Googlelle. Logiikka on siirretty
// sivuilta TÄNNE sellaisenaan, jotta molemmat pinnat näyttävät saman datan.
import { decodeHtmlEntities } from '@/lib/utils'
import { fetchLinkedEventsAll, LE_MAX_PAGE_SIZE } from '@/lib/linked-events'
import { helsinkiDateRange, helsinkiToday } from '@/lib/helsinki-time'
import { haeOpenmicTapahtumat, type Koordinaatit } from '@/lib/openmic'
import OPENMIC_KOORDIT from '@/data/openmic-koordinaatit.json'
import { TERRACE_REGEX } from '@/lib/nightlife'
import { fetchActivitiesCached } from '@/app/api/activities/route'
import { fetchRestaurantNews } from '@/lib/restaurant-news'
import { matchNewsToRestaurants } from '@/lib/restaurant-news-match'
import { credibilityScore } from '@/lib/credibility'
import { reasonKey } from '@/lib/restaurant-reasons'
import type { SaunaRow } from '@/components/SaunatView'
import type { GuidePlace } from '@/components/GuidePlaceList'
import type { GuidePayload } from '@/components/GuideInlineView'
import saunaCardData from '@/data/sauna-cards.json'
import activityReasonData from '@/data/activity-reasons.json'
import secondhandData from '@/data/secondhand.json'
import { fetchVisas, nextOccurrenceISO } from '@/lib/pubivisat'
import { visanKuvaus, visaPaivana } from '@/lib/pubivisa-kuvaukset'
import { HELSINKI_NIGHTCLUBS } from '@/lib/helsinki-nightclubs'
import type { Event } from '@/lib/types'
import { suodataJoulukonsertit } from '@/lib/joulukonsertit'
import { aktiivisetNostot, yhdistaNostot, type NostoTiedosto } from '@/lib/nostot'
import nostoData from '@/data/nostot.json'
import { hintaTeksti } from './hinta-teksti'

export const JAMIT_REGEX = /jamit\b|jameja\b|jamien\b|jameissa\b|jameihin\b|\bjami\b|jam[\s-]?sessio|jam session|open[\s-]?mic|open[\s-]?stage|lavamikki|avoin lava/i
export const KIRPPIS_REGEX = /kirppis|kirpputori|second\s?hand|vintage|vaatteidenvaihto|myyjäis/i

export interface GuideEvent {
  id: string
  title: string
  startTime: string
  venue: string
  isFree: boolean
  price?: string | null
  image?: string | null
  /** Sijainti. Haku pyytää jo `include=location`, joten koordinaatit ovat
   *  saatavilla — ne pudotettiin ennen, minkä vuoksi oppaan tapahtumia ei
   *  voinut näyttää kartalla lainkaan (omistaja 9.9.2026). */
  street?: string
  lat?: number
  lon?: number
  /** Kaupunki paikkariville. Puuttuessa Helsinki — openmicin Espoon ja
   *  Vantaan jamit eivät saa näkyä helsinkiläisinä. */
  city?: string
  /** Tapahtuman oma linkki infopaneelin "Lue lisää"-napille. Ilman tätä
   *  oppaan kortti kadotti linkin kokonaan: GuideInlineView.toEvent rakensi
   *  Eventin infoUrl: null (mitattu 16.9.2026, openmic-kortti ilman nappia). */
  infoUrl?: string | null
  /** Lippulinkki — ilman tätä oppaan kortti kadotti "Osta liput" -napin,
   *  koska GuideInlineView.toEvent asetti ticketUrl: null (27.10.2026). */
  ticketUrl?: string | null
}

interface LEEvent {
  id: string
  name: { fi?: string; en?: string; sv?: string }
  short_description?: { fi?: string; en?: string }
  start_time: string
  images?: { url: string }[]
  location?: { name?: { fi?: string; en?: string }; street_address?: { fi?: string; en?: string }; position?: { coordinates?: number[] } }
  offers?: { is_free: boolean; price?: { fi?: string } }[]
  keywords?: { name: { fi?: string; en?: string } }[]
}

/** LinkedEvents-tekstihaut yhdistettynä + dedupattuna, mennyt alkupäivä pois
 *  (24 h armo — `start=` osuu myös käynnissä oleviin), regex-portti koska
 *  tekstihaku on löperö. Sama kuvio kaikilla tapahtumaoppailla. */
async function fetchGuideEvents(opts: {
  terms: string[]
  days: number
  gate: RegExp
  limit: number
  withMedia?: boolean
}): Promise<GuideEvent[]> {
  const { start, end } = helsinkiDateRange(opts.days)
  const perTerm = await Promise.all(
    opts.terms.map((text) =>
      fetchLinkedEventsAll<LEEvent>(
        (page) =>
          `https://api.hel.fi/linkedevents/v1/event/?${new URLSearchParams({
            text, format: 'json', start, end,
            page: String(page), page_size: String(LE_MAX_PAGE_SIZE),
            include: 'location,keywords', sort: '-start_time', division: 'helsinki',
          })}`,
        () => ({ next: { revalidate: 3600 }, signal: AbortSignal.timeout(8000) }),
      ),
    ),
  )
  // Myrkytysvartija: LinkedEvents-katkossa tyhjä tulos EI saa päätyä
  // välimuistiin (API-reitin CDN-otsake s-maxage=3600 cachettaisi tyhjän
  // oppaan tunniksi). Heitto → /api/guides vastaa 502 (ei cacheteta) ja
  // ISR-sivut säilyttävät edellisen onnistuneen versionsa.
  const kaatuneet = perTerm.filter((t) => !t.ok)
  if (kaatuneet.length > 0) {
    throw new Error(`LinkedEvents-opashaku epäonnistui ${kaatuneet.length}/${perTerm.length} termillä: ${kaatuneet[0].reason ?? 'tuntematon syy'}`)
  }
  const events: GuideEvent[] = []
  const seen = new Set<string>()
  const cutoff = new Date(start).getTime() - 24 * 60 * 60 * 1000
  for (const { rows } of perTerm) {
    for (const raw of rows) {
      if (seen.has(raw.id)) continue
      seen.add(raw.id)
      if (new Date(raw.start_time).getTime() < cutoff) continue
      const haystack = [
        raw.name?.fi || '', raw.short_description?.fi || '',
        ...(raw.keywords || []).map((k) => k.name?.fi || ''),
      ].join(' ')
      if (!opts.gate.test(haystack.toLowerCase())) continue
      const offer = raw.offers?.[0]
      const isFree = offer?.is_free ?? false
      events.push({
        id: raw.id,
        title: decodeHtmlEntities(raw.name?.fi || raw.name?.en || 'Tapahtuma'),
        startTime: raw.start_time,
        venue: raw.location?.name?.fi || raw.location?.name?.en || '',
        street: raw.location?.street_address?.fi || raw.location?.street_address?.en || '',
        // LinkedEvents antaa GeoJSON-järjestyksessä [lon, lat].
        lat: raw.location?.position?.coordinates?.[1],
        lon: raw.location?.position?.coordinates?.[0],
        isFree,
        ...(opts.withMedia
          ? { price: isFree ? null : hintaTeksti(offer?.price?.fi), image: raw.images?.[0]?.url || null }
          : {}),
      })
    }
  }
  events.sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())
  return events.slice(0, opts.limit)
}

export const fetchTerraceEvents = () =>
  fetchGuideEvents({ terms: ['terassi', 'ulkoilma'], days: 14, gate: TERRACE_REGEX, limit: 40, withMedia: true })

// withMedia myös näille: LinkedEventsissä on kuva mitatusti 24/24 jamit- ja
// kirppistapahtumalla, mutta ilman lippua kuva karsiutui hakuvaiheessa ja
// kortit jäivät kuvattomiksi (mitattu 25.8.2026).
const fetchJamitEventsLE = () =>
  fetchGuideEvents({ terms: ['jamit', 'open mic', 'open stage', 'jam session'], days: 30, gate: JAMIT_REGEX, limit: 30, withMedia: true })

/** Jamit-opas = LinkedEvents + openmicfinland.fi. Mitattu 16.9.2026:
 *  LinkedEvents antoi 16 tapahtumaa / 30 pv (kirjastoja, yhteisötaloja),
 *  openmicfinland 50 pk-seudun jamia joista 49 puuttui oppaasta kokonaan
 *  (Storyville, Semifinal, O'Malley's, Lazy Fox, Sörkan Ruusu…).
 *
 *  Openmic-rivit haetaan kirjastosta (lib/openmic) samalla paikkarikastuksella
 *  (kuva, koordinaatit) kuin tapahtumavirrassa — ja koska ne ovat lähteen
 *  puolesta jameja, niitä EI ajeta JAMIT_REGEXin
 *  läpi (se ei tunnista "Storyville Jam Night" -muotoa). Lähteen kaatuminen
 *  ei kaada opasta: silloin palautuu pelkkä LinkedEvents-osa. */
export async function fetchJamitEvents(origin?: string): Promise<GuideEvent[]> {
  const [le, om] = await Promise.all([
    fetchJamitEventsLE(),
    origin ? fetchOpenmicGuideEvents(origin) : Promise.resolve([] as GuideEvent[]),
  ])
  return yhdistaJamit(le, om)
}

const siisti = (s: string) => s.toLowerCase().replace(/\s*@.*$/, '').replace(/[^a-zåäö0-9]+/g, ' ').trim()

/** Sama jami kahdesta lähteestä yhdeksi riviksi. LinkedEvents voittaa (kuva,
 *  vakiintunut id jolle /e/[id] ratkeaa). Puhdas funktio testejä varten.
 *
 *  KAKSI AVAINTA, koska lähteet nimeävät saman illan eri tavoin: LinkedEvents
 *  "Big band -jamit", openmicfinland "Big Band Jam" (Maunula-talo 6.10.,
 *  mitattu 16.9.2026) — otsikkoavain ei voi täsmätä. Paikka + tarkka
 *  alkuminuutti täsmää: kaksi eri jamia samassa paikassa samalla minuutilla
 *  ei ole todellinen tapaus. Paikan nimi siistitään samoin ("Maunula-talo"
 *  vs "Maunula talo"). */
export function yhdistaJamit(le: GuideEvent[], om: GuideEvent[]): GuideEvent[] {
  const otsikkoAvain = (e: GuideEvent) => `${siisti(e.title)}|${e.startTime.slice(0, 10)}`
  const paikkaAvain = (e: GuideEvent) => `${siisti(e.venue)}|${new Date(e.startTime).getTime()}`
  const nahty = new Set(le.flatMap((e) => [otsikkoAvain(e), paikkaAvain(e)]))
  const events = [...le, ...om.filter((e) => !nahty.has(otsikkoAvain(e)) && !nahty.has(paikkaAvain(e)))]
  events.sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())
  return events
}

async function fetchOpenmicGuideEvents(origin: string): Promise<GuideEvent[]> {
  try {
    const { start, end } = helsinkiDateRange(30)
    // SUORA kirjastokutsu, ei HTTP omaan API:in: /jamit esirenderöidään
    // buildissa BASE-osoitteella, jossa reittiä ei buildin aikana ole.
    // Rikastaja (kuvat, koordinaatit ravintoladatasta) saa puuttua.
    const enrich = await buildPlaceEnricher(origin)
    const events = await haeOpenmicTapahtumat(start, end, OPENMIC_KOORDIT as Koordinaatit, enrich)
    return events.map((e) => ({
      id: e.id,
      title: e.title,
      startTime: e.startTime,
      venue: e.location?.name ?? '',
      isFree: e.isFree,
      price: e.price ?? null,
      image: e.image ?? null,
      street: e.location?.streetAddress || undefined,
      lat: e.location?.lat,
      lon: e.location?.lon,
      city: e.location?.city || undefined,
      infoUrl: e.infoUrl ?? null,
    }))
  } catch {
    return []   // lähde on lisä, ei ehto
  }
}

export const fetchKirppisEvents = () =>
  fetchGuideEvents({ terms: ['kirpputori', 'kirppis', 'vintage'], days: 30, gate: KIRPPIS_REGEX, limit: 20, withMedia: true })

// ── Paikkarikastus ravintoladatasta (kuva + arvosana + kotisivu) ───────────
// Kattoterassit ja pubivisapaikat ovat baareja, jotka ovat JO /api/restaurants
// -datassa kuvineen ja Google-arvosanoineen — oppaan reitti vain ei hakenut
// niitä. Mitattu 25.8.2026: kattoterasseista 5/5 saa kuvan ja 4/5 arvosanan,
// pubivisoista ~39/92 osuu turvallisella säännöllä.
//
// MATCHAUS ON TIUKKA, EI SUMEA. Mitatut ansat:
//  - sumea/token-overlap tuotti väärän osuman ("Helmi Grilli, Kontula" →
//    "Alin Grilli 22" kuvineen ja 4,8 tähtineen)
//  - "BISOUBISOU" on datassa kahdesti (kuvallinen kuratoitu + kuvaton OSM)
//    samassa osoitteessa → sumea haku olisi voinut valita väärän
//  - "Pub Kontula" ei osu mihinkään; se on oikea tulos, ei virhe
// Siksi: täsmällinen normalisoitu nimi, ja kun osumia on monta, ratkaisu
// tehdään VAIN katuosoitteella. Muuten kortti jää tekstijulisteeksi.

export interface PlaceEnrichment {
  image: string | null
  rating: number | null
  www: string | null
  /** Koordinaatit karttapinnejä varten — pubivisa- ym. tapahtumilta ne
   *  puuttuvat lähteestä, mutta ravintoladata tuntee samat baarit. */
  lat: number | null
  lon: number | null
}

export const normName = (s: string) => s.toLowerCase().trim().replace(/\s+/g, ' ')
/** Katuosan vertailuavain: "Neljäs linja 17-19, 00530 Helsinki" → "neljas linja 17".
 *  Postinumeroon EI voi luottaa (lähdedatassa sama katu kahdella eri numerolla). */
export const streetKey = (s: string | null | undefined): string | null => {
  if (!s) return null
  const first = s.split(',')[0].trim().toLowerCase()
  const m = first.match(/^(.+?)\s+(\d+)/)
  if (!m) return null
  return `${m[1].normalize('NFD').replace(/[\u0300-\u036f]/g, '')} ${m[2]}`
}

interface RestaurantLite {
  name: string
  address?: string | null
  image?: string | null
  googleRating?: number | null
  www?: string | null
  lat?: number | null
  lon?: number | null
}

/** Rakentaa nimi → rikastus -kartan ravintoladatasta. Palauttaa hakufunktion,
 *  joka vaatii osoiteosuman kun samannimisiä on useita. */
export async function buildPlaceEnricher(origin: string, aikakatkaisuMs = 20000): Promise<(name: string, address?: string | null) => PlaceEnrichment | null> {
  let rows: RestaurantLite[] = []
  try {
    const r = await fetch(`${origin}/api/restaurants`, { signal: AbortSignal.timeout(aikakatkaisuMs) })
    if (r.ok) rows = ((await r.json()) as { restaurants?: RestaurantLite[] }).restaurants ?? []
  } catch { /* rikastus on lisä, ei ehto — opas toimii ilmankin */ }

  // Kanoninen nimimuoto MOLEMMIN puolin: lähteet kirjoittavat saman baarin
  // eri asuissa ("Pääty pubi" vs "Pääty Pub", "Ravintola Black Bird" vs
  // "Black Bird", "Majava Baari Helsinki" vs "Majava Baari", sulkulisät).
  // Mitattu 6.9.2026: pelkkä normName osui 1/14 pubivisabaariin, kanoninen
  // muoto moninkertaistaa osumat. Törmäykset (kaksi eri paikkaa samalla
  // kanonisella nimellä) ratkeavat alla osoitevaatimuksella.
  const kanoninen = (s: string) => normName(s)
    .replace(/\s*\(.*?\)\s*$/, '')
    .replace(/^ravintola\s+/, '')
    .replace(/\s+helsinki$/, '')
    .replace(/pubi$/, 'pub')
  const byName = new Map<string, RestaurantLite[]>()
  for (const row of rows) {
    if (!row?.name) continue
    const k = kanoninen(row.name)
    const list = byName.get(k)
    if (list) list.push(row)
    else byName.set(k, [row])
  }

  return (name: string, address?: string | null): PlaceEnrichment | null => {
    const candidates = byName.get(kanoninen(name))
    if (!candidates || candidates.length === 0) return null
    let hit: RestaurantLite | undefined
    if (candidates.length === 1) {
      hit = candidates[0]
    } else {
      // Monta samannimistä → ratkaise katuosoitteella; ilman osoitetta ei arvata.
      const want = streetKey(address)
      if (!want) return null
      hit = candidates.find((c) => streetKey(c.address) === want)
    }
    if (!hit) return null
    return {
      image: hit.image ?? null,
      rating: typeof hit.googleRating === 'number' ? hit.googleRating : null,
      www: hit.www ?? null,
      lat: typeof hit.lat === 'number' ? hit.lat : null,
      lon: typeof hit.lon === 'number' ? hit.lon : null,
    }
  }
}

// ── Saunat: OSM-aktiviteetit + viikkorikastetut kortit + uutuusmerkit +
// tuoreet lehtijutut (siirretty app/saunat/page.tsx:stä sellaisenaan) ──────

interface SaunaCardEntry {
  image: string | null
  address: string | null
  www: string | null
  phone: string | null
  priceLevel: string | null
}
interface ReasonFilePlace { venue?: string; venueType?: string; date?: string }
interface ReasonFileShape { newPlaces?: ReasonFilePlace[] }

const MONTHS_INESSIVE = [
  'tammikuussa', 'helmikuussa', 'maaliskuussa', 'huhtikuussa', 'toukokuussa', 'kesäkuussa',
  'heinäkuussa', 'elokuussa', 'syyskuussa', 'lokakuussa', 'marraskuussa', 'joulukuussa',
]

/** Tuore lehtijuttu saunasta → 📰-rivi kortille. Uutisputken kaatuminen ei
 *  kaada opasta. */
async function attachSaunaNews(saunas: SaunaRow[]): Promise<void> {
  try {
    const news = await fetchRestaurantNews()
    const matches = matchNewsToRestaurants(news, saunas.map((s) => ({ id: s.id, name: s.name })))
    const byId = new Map(matches.map((m) => [m.restaurantId, m]))
    const now = Date.now()
    for (const s of saunas) {
      const m = byId.get(s.id)
      if (!m) continue
      const ageDays = (now - Date.parse(m.pubDate)) / 86_400_000
      if (Number.isNaN(ageDays) || ageDays > 30) continue
      s.news = { title: m.headline, url: m.link, source: m.source }
    }
  } catch { /* ei uutisia tällä kertaa */ }
}

export async function buildSaunaRows(): Promise<SaunaRow[]> {
  const activities = await fetchActivitiesCached()
  const cards = (saunaCardData as { cards?: Record<string, SaunaCardEntry> }).cards ?? {}

  // OSM:n uudet saunat (karttamerkintä ≤ 180 pv) → "Uusi elokuussa" -merkki.
  const reasonFile = activityReasonData as unknown as ReasonFileShape
  // Kuukausi kannetaan NUMERONA (1-12) valmiin merkkijonon rinnalla: teksti
  // muodostuu palvelimella, joten se jäi suomeksi myös englanninkielisessä
  // käyttöliittymässä ("Uusi kesäkuussa" saunakortin merkissä). newLabel jää
  // ennalleen suomenkielistä /saunat-SEO-sivua varten.
  const newSaunaByKey = new Map<string, string>()
  const newSaunaMonthByKey = new Map<string, number>()
  for (const p of reasonFile.newPlaces ?? []) {
    if (p.venueType === 'sauna' && p.venue && p.date) {
      const m = new Date(p.date + 'T12:00:00Z').getUTCMonth()
      newSaunaByKey.set(reasonKey(p.venue), `Uusi ${MONTHS_INESSIVE[m] ?? ''}`)
      newSaunaMonthByKey.set(reasonKey(p.venue), m + 1)
    }
  }

  const saunas: SaunaRow[] = activities
    .filter((a) => a.category === 'sauna')
    .map((a) => {
      const card = cards[a.name.toLowerCase().trim()]
      return {
        id: a.id,
        name: a.name,
        address: a.address ?? card?.address?.split(',')[0] ?? null,
        lat: a.lat ?? null,
        lon: a.lon ?? null,
        image: a.image ?? card?.image ?? null,
        www: a.www ?? card?.www ?? null,
        phone: a.phone ?? card?.phone ?? null,
        openingHours: a.openingHours ?? null,
        charge: a.charge ?? null,
        priceLevel: card?.priceLevel ?? null,
        rating: a.rating ?? null,
        reviews: a.reviewCount ?? null,
        newLabel: newSaunaByKey.get(reasonKey(a.name)) ?? null,
        newMonth: newSaunaMonthByKey.get(reasonKey(a.name)) ?? null,
        news: null,
      }
    })
    .sort((a, b) => credibilityScore(b.rating, b.reviews) - credibilityScore(a.rating, a.reviews))

  await attachSaunaNews(saunas)
  return saunas
}

// ── Kirpputorit: liikkeet OSM-viikkohausta (data/secondhand.json) ──────────

export function mapSecondhandShops(): GuidePlace[] {
  return (secondhandData as {
    shops: { name: string; lat: number; lon: number; address: string | null; openingHours: string | null; www: string | null }[]
  }).shops.map((s, i) => ({
    id: `shop-${i}`,
    name: s.name,
    address: s.address,
    lat: s.lat,
    lon: s.lon,
    openingHours: s.openingHours,
    www: s.www,
  }))
}

// ── Ilmaiset museot & galleriat: OSM fee=no (aina vapaa pääsy) ─────────────

export async function buildFreeMuseums(): Promise<{ museums: GuidePlace[]; galleries: GuidePlace[] }> {
  const activities = await fetchActivitiesCached()
  const seen = new Set<string>()
  const toPlace = (category: 'museo' | 'galleria'): GuidePlace[] =>
    activities
      .filter((a) => a.category === category && a.fee === false)
      .filter((a) => {
        const key = a.name.toLowerCase().trim()
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
      .map((a) => ({
        id: a.id,
        name: a.name,
        address: a.address ?? null,
        lat: a.lat ?? null,
        lon: a.lon ?? null,
        openingHours: a.openingHours ?? null,
        www: a.www ?? null,
        image: a.image ?? null,
        rating: a.rating ?? null,
        reviews: a.reviewCount ?? null,
        sub: a.city && a.city !== 'Helsinki' ? a.city : null,
      }))
      .sort((a, b) => (b.reviews ?? 0) - (a.reviews ?? 0))
  return { museums: toPlace('museo'), galleries: toPlace('galleria') }
}

// ── Joulukonsertit: koosteen joulukonsertit marras-joulukuulta ──────────────
// Kooste (ei pelkkä LinkedEvents): Jannan joulu tulee stadissa-lähteestä, ja
// kirkkojen konsertteja on myös lipunmyyjillä. Haku päiväsivuittain (10 pv /
// sivu) hakusanoilla joulu ja christmas, suodatus lib/joulukonsertit, kärkinostot
// ensin, sitten aikajärjestys.

export async function fetchJoulukonsertit(origin: string): Promise<GuideEvent[]> {
  const tanaan = helsinkiToday()
  const vuosi = tanaan.slice(5) <= '12-26' ? tanaan.slice(0, 4) : String(Number(tanaan.slice(0, 4)) + 1)
  const start = tanaan.slice(0, 4) === vuosi ? tanaan : `${vuosi}-10-15`
  const end = `${vuosi}-12-26`
  const nahty = new Map<string, Event>()
  for (const keyword of ['joulu', 'christmas']) {
    for (let page = 1; page <= 8; page++) {
      try {
        const params = new URLSearchParams({ start, end, page: String(page), municipality: 'helsinki', keyword })
        const res = await fetch(`${origin}/api/events?${params}`, { next: { revalidate: 3600 }, signal: AbortSignal.timeout(30_000) })
        if (!res.ok) break
        const data = (await res.json()) as { events?: Event[]; hasMore?: boolean }
        for (const e of data.events ?? []) nahty.set(e.id, e)
        if (!data.hasMore) break
      } catch { break }
    }
  }
  const konsertit = suodataJoulukonsertit([...nahty.values()])
    .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())
  const nostoIds = new Set(yhdistaNostot(aktiivisetNostot((nostoData as NostoTiedosto).nostot, tanaan), konsertit).map((n) => n.event.id))
  const jarjestetty = [...konsertit.filter((e) => nostoIds.has(e.id)), ...konsertit.filter((e) => !nostoIds.has(e.id))]
  return jarjestetty.map((e) => ({
    id: e.id, title: e.title, startTime: e.startTime, venue: e.location?.name ?? '',
    street: e.location?.streetAddress || undefined, lat: e.location?.lat, lon: e.location?.lon,
    city: e.location?.city || undefined, isFree: e.isFree, price: e.price ?? null,
    image: e.image ?? null, infoUrl: e.infoUrl ?? null, ticketUrl: e.ticketUrl ?? null,
  }))
}

// ── Oppaan koko datapaketti yhdestä paikasta ─────────────────────────────────
//
// MIKSI TÄMÄ ON OLEMASSA. Sama kytkin oli aiemmin vain /api/guides/[slug]:ssä.
// Kun opassivut (/saunat, /terassit, …) muutettiin avautumaan sovellusnäkymään,
// nekin tarvitsivat täsmälleen saman paketin — palvelimella haettuna, jotta
// Googlelle lähtevässä HTML:ssä on lista eikä tyhjä kuori. Kaksi kopiota olisi
// ajautunut erilleen ensimmäisessä muutoksessa: sovellus näyttäisi yhtä ja
// hakukone toista. Nyt molemmat pinnat kutsuvat tätä.
//
// @param origin  Rikastukseen käytettävän /api/restaurants-kutsun osoite.
//   Rikastus on LISÄ eikä ehto: jos kutsu ei onnistu (esim. build-aikana kun
//   omaa palvelinta ei vielä ole pystyssä), opas näytetään ilman kuvia ja
//   arvosanoja — sama kuin näiden sivujen käytös ennen tätä muutosta.

export type GuideDataSlug = 'saunat' | 'terassit' | 'pubivisat' | 'kirpputorit' | 'jamit' | 'ilmaiset-museot' | 'joulukonsertit'

// Paluutyyppi on SE SAMA jonka opaskomponentti kuluttaa. Omaa rinnakkaista
// määrittelyä ei tehdä: se sallisi väärän muotoisen datan mennä läpi
// tyyppitarkistuksesta ja rikkoutua vasta selaimessa. Tyyppituonti katoaa
// käännöksessä, joten kehäriippuvuutta ei synny.
export type GuideDataPayload = GuidePayload

/** SEO-sivujen build-vaiheen suoja: ulkoisen lähteen (OSM, LinkedEvents)
 *  katko EI saa estää koko sovelluksen julkaisua (`next build` kaatuisi
 *  prerenderin heittoon). Ajonaikana virhe sen sijaan HEITETÄÄN, jolloin
 *  ISR-revalidointi epäonnistuu siististi ja Next jatkaa edellisen
 *  onnistuneen sivun tarjoilua — tyhjä data ei koskaan korvaa hyvää. */
export async function haeTaiBuildissaTyhja<T>(hae: () => Promise<T>, tyhja: T): Promise<T> {
  try {
    return await hae()
  } catch (err) {
    if (process.env.NEXT_PHASE === 'phase-production-build') {
      console.warn('[guide] lähde alhaalla build-vaiheessa, sivu julkaistaan tyhjänä ja ISR täyttää sen:', err)
      return tyhja
    }
    throw err
  }
}

export async function buildGuidePayload(slug: GuideDataSlug, origin: string): Promise<GuidePayload> {
  switch (slug) {
    case 'saunat':
      return { saunas: await buildSaunaRows() }

    case 'terassit': {
      // Kattoterassit ovat ravintoladatassa kuvineen ja arvosanoineen
      // (mitattu 5/5 kuva, 4/5 ★) — haetaan ne, muuten kortti jäisi
      // tekstijulisteeksi vaikka kuva on olemassa.
      const [enrich, events] = await Promise.all([buildPlaceEnricher(origin), fetchTerraceEvents()])
      const rooftops = HELSINKI_NIGHTCLUBS
        .filter((v) => v.subCategories.includes('katto'))
        .map((v) => {
          const e = enrich(v.name, v.address)
          return {
            name: v.name,
            address: v.address,
            www: v.www ?? e?.www ?? null,
            image: e?.image ?? null,
            rating: e?.rating ?? null,
            lat: v.lat,
            lon: v.lon,
          }
        })
      return { rooftops, events }
    }

    case 'pubivisat': {
      const [visas, enrich] = await Promise.all([fetchVisas(), buildPlaceEnricher(origin)])
      // Seuraava kerta valmiiksi laskettuna — asiakas saa suoraan
      // aikajärjestyksen ("tänään klo 19" ensin). Kuva/★/kotisivu
      // ravintoladatasta tiukalla nimi+osoite-matchilla (osumatta jäävä
      // rivi näytetään tekstijulisteena — parempi kuin väärä kuva).
      // Kuvaus ja ajoitussääntö visasivun tiedoista (lib/pubivisa-kuvaukset);
      // visa jolla ei ole tulevaa päivää (päättynyt) jätetään pois.
      const rows = visas
        .map((v) => {
          const nextISO = nextOccurrenceISO(v, (y, kk, pv) => visaPaivana(v.slug, y, kk, pv))
          if (!nextISO) return null
          const e = enrich(v.name, v.address)
          return { ...v, nextISO, image: e?.image ?? null, rating: e?.rating ?? null, www: e?.www ?? null,
            kuvaus: visanKuvaus(v.slug, 'fi'), kuvausEn: visanKuvaus(v.slug, 'en') }
        })
        .filter((r): r is NonNullable<typeof r> => r !== null)
        .sort((a, b) => a.nextISO.localeCompare(b.nextISO))
      return { visas: rows }
    }

    case 'kirpputorit':
      return { shops: mapSecondhandShops(), events: await fetchKirppisEvents() }

    case 'jamit':
      return { events: await fetchJamitEvents(origin) }

    case 'ilmaiset-museot':
      return await buildFreeMuseums()

    case 'joulukonsertit':
      return { events: await fetchJoulukonsertit(origin) }
  }
}
