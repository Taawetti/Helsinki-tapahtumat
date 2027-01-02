import { NextRequest, NextResponse } from 'next/server'
import { isCompetitorUrl, onMaksunkeruuUrl, siistiLinkki } from '@/lib/event-links'
import { taydennaKoordinaatit } from '@/lib/venue-coords'
import { Event, SourceStatus } from '@/lib/types'
import { getEventImage, fetchImagesCached } from '@/lib/venue-images'
import { parempiKuva } from '@/lib/kuvakoko'
import { paivitaHktKuvat } from '@/lib/teatterikuvat'
import { etsiPaikanKuva } from '@/lib/paikkakuvat'
import { haeHktKuvat } from '@/lib/teatterikuvat-haku'
import { helsinkiDateOf, normalizeHelsinkiTimestamp, helsinkiToday } from '@/lib/helsinki-time'
import { decodeHtmlEntities, httpsKuva } from '@/lib/utils'
import { classifyEvent, extractYsoIds } from '@/lib/event-classify'
import { eventMatchesKeyword } from '@/lib/keyword-filter'
import { onEstettyPaikka } from '@/lib/venue-blocklist'
import { haeUlkoisetLahteet, lahdeYhdistetaan, ULKOISET_LAHTEET } from '@/lib/lahdevarasto'
import { sovellaTapahtumakorjaukset, poistaPiilotetut, type TapahtumakorjausTiedosto } from '@/lib/tapahtumakorjaukset'
import tapahtumakorjaukset from '@/data/tapahtumakorjaukset.json'
import { kevennaKartalle, KENTAT_KARTTA } from '@/lib/tapahtumat-kevyt'
import { kanoninenPaikannimi } from '@/lib/paikannimet'
import { kuuluuSivulle, sivunRajat, ulkoistenVali } from '@/lib/sivurajaus'
import { SIVUN_PAIVAT } from '@/lib/events-fetch'
import { jaetutLipputuotteet, lipputuoteRyhma, onSamaLipputuote } from '@/lib/lipputuote'
import { normalisoiOtsikkoAvain, onSamaEsitys, otsikonKloEroaaAjasta, otsikossaPaivaliite } from '@/lib/sama-esitys'
import { hintaTeksti } from '@/lib/hinta-teksti'

// Fan-out kestää mitattuna 7–11 s (45 lähdettä + LinkedEventsin päiväpalaset).
// Ilman tätä alusta voi katkaista pyynnön oletuksellaan kesken kaiken, jolloin
// osittainen data näkyisi käyttäjälle täytenä listana.
export const maxDuration = 60

// Ulkoiset lähteet (45 kpl, järjestys = dedupin etusija) ovat lib/lahdevarasto
// ULKOISET_LAHTEET-listassa, koska sama lista ohjaa myös varaston rakentajaa.
// Lähteet luetaan LÄHDEVARASTOSTA (Supabase, 10 pv palat, rakennetaan 5 min
// välein app/api/warm) — tämä reitti ei enää kutsu 45 lähdereittiä joka
// pyynnöllä. Puuttuva tai vanhentunut pala haetaan suoraan lähteestä ja
// kirjoitetaan varastoon (write-through); ilman taulua toimitaan kuten ennen.
// Mitattu 10.10.2026: kooste oli 45 funktiokutsua / välimuistin ohitus, ja
// kahdeksan Facebookin esikatseluhakijaa viisinkertaisti kutsut (Vercel-hälytys).

interface LinkedEventsImage {
  url: string
}

interface LinkedEventsOffer {
  is_free: boolean
  price?: { fi?: string; en?: string }
  info_url?: { fi?: string; en?: string }
}

interface LinkedEventsLocation {
  name?: { fi?: string; en?: string }
  street_address?: { fi?: string; en?: string }
  address_locality?: { fi?: string; en?: string }
  position?: { coordinates: [number, number] }
}

interface LinkedEventsEvent {
  id: string
  name: { fi?: string; en?: string; sv?: string }
  short_description?: { fi?: string; en?: string }
  description?: { fi?: string; en?: string }
  start_time: string
  end_time?: string
  images?: LinkedEventsImage[]
  location?: LinkedEventsLocation
  offers?: LinkedEventsOffer[]
  keywords?: { '@id'?: string; name: { fi?: string; en?: string } }[]
  info_url?: { fi?: string; en?: string }
  event_status?: string
}

/** Peruttu tai lykätty tapahtuma EI saa näkyä normaalina korttina
 *  lippulinkkeineen (todennettu 5.9.2026: api.hel.fi palauttaa
 *  EventCancelled-rivejä oletuskyselyllä ja ne renderöityivät sovelluksessa).
 *  EventRescheduled säilyy — sen start_time on jo uusi ajankohta. */
function onPeruttu(raw: { event_status?: string }): boolean {
  return raw.event_status === 'EventCancelled' || raw.event_status === 'EventPostponed'
}

function normalize(raw: LinkedEventsEvent): Event {
  const title = raw.name?.fi || raw.name?.en || raw.name?.sv || 'Nimetön tapahtuma'
  const shortDescription = raw.short_description?.fi || raw.short_description?.en || ''
  const description = raw.description?.fi || raw.description?.en || ''
  const image = httpsKuva(raw.images?.[0]?.url)

  const loc = raw.location
  const locationObj = loc
    ? {
        // Kanoninen paikannimi (lib/paikannimet) ennen dedupia ja
        // hakuehdotusten laskuria — sama talo yhdellä nimellä joka lähteestä.
        name: kanoninenPaikannimi(loc.name?.fi || loc.name?.en || ''),
        streetAddress: loc.street_address?.fi || loc.street_address?.en || '',
        city: loc.address_locality?.fi || loc.address_locality?.en || 'Helsinki',
        lat: loc.position?.coordinates?.[1],
        lon: loc.position?.coordinates?.[0],
      }
    : null

  const offer = raw.offers?.[0]
  const isFree = offer?.is_free ?? false
  const price = isFree ? null : (hintaTeksti(offer?.price?.fi) || hintaTeksti(offer?.price?.en))
  const ticketUrl = offer?.info_url?.fi || offer?.info_url?.en || null
  const infoUrl = raw.info_url?.fi || raw.info_url?.en || null

  // LinkedEvents palauttaa saman avainsanan toisinaan kahdesti (esim.
  // ["Musiikki","Musiikki"]) → dedup ENNEN 4:n katkaisua, jolloin neljä
  // paikkaa täyttyy uniikeilla kategorioilla eikä toistolla.
  const catSeen = new Set<string>()
  const categories = (raw.keywords || [])
    .map((k) => k.name?.fi || k.name?.en || '')
    .filter(Boolean)
    .filter((c) => { const k = c.toLowerCase(); if (catSeen.has(k)) return false; catSeen.add(k); return true })
    .slice(0, 4)

  return {
    id: raw.id,
    title,
    shortDescription,
    description,
    startTime: raw.start_time,
    endTime: raw.end_time || null,
    location: locationObj,
    image,
    isFree,
    price,
    ticketUrl,
    infoUrl,
    categories,
    ysoIds: extractYsoIds(raw.keywords),
    source: 'linked-events',
  }
}

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl
  // Oletus HELSINKI-päivä: UTC-päivä on yöllä 00–03 eilinen (auditointi).
  const start = searchParams.get('start') || helsinkiToday()
  const end = searchParams.get('end') || start
  const startAfter = searchParams.get('startAfter') || ''
  const page = searchParams.get('page') || '1'
  const keyword = searchParams.get('keyword') || ''
  const municipality = searchParams.get('municipality') || 'helsinki'
  const bbox = searchParams.get('bbox') || '' // neighborhood bounding box

  const quick = searchParams.get('quick') === '1'
  // kentat=kartta: kevyt karttamuoto (lib/tapahtumat-kevyt) — vain
  // koordinaatilliset tapahtumat ilman kuvaustekstejä. Kuukausi-ikkunan
  // pyynnöt tulevat aina tällä (lib/events-fetch tapahtumaHakuParams).
  const kevytKartalle = searchParams.get('kentat') === KENTAT_KARTTA
  // varasto=0: ulkoiset lähteet suoraan reiteistä, ei lähdevarastoa (A/B-
  // vertailu ja hätäkytkin). CDN-avain eroaa parametrin takia → ei sotke
  // normaalia välimuistia.
  const ohitaVarasto = searchParams.get('varasto') === '0'
  // Teatterikuvien haku käyntiin heti: se ehtii valmiiksi lähteiden haun aikana.
  // Myös pikatulokselle (quick=1), jotta kortin kuva ei vaihdu pienestä isoon,
  // kun koko data saapuu: välimuistista kuvat tulevat heti, ja kylmänä
  // pikatulos odottaa enintään 0,3 s.
  const hktKuvat = haeHktKuvat(quick ? 300 : 2500)

  // ── LinkedEvents: per-day chunk fetching ──────────────────────────────
  // LinkedEvents `start=` matches also events STILL ONGOING at that date
  // (exhibitions that began months ago), so any single query mixes hundreds
  // of junk rows with the real ones and no page size or sort direction can
  // cover a multi-day range from the right end. Instead each DAY is fetched
  // as its own one-day query with sort=-start_time: within one day the
  // events actually starting that day have the newest start times, so page 1
  // holds them all and the ongoing junk sinks below. Day-chunks are also
  // ideal fetch-cache units — today, tonight and week views share them.
  const buildLeUrl = (day: string) => {
    const p = new URLSearchParams({
      format: 'json',
      start: day,
      end: day,
      page_size: '100',
      include: 'location,keywords',
      sort: '-start_time',
    })
    // When searching by keyword, skip language filter to catch all languages
    if (!keyword) p.set('language', 'fi')
    // Use bbox for neighborhood filtering, otherwise division (municipality)
    if (bbox) p.set('bbox', bbox)
    else p.set('division', municipality)
    if (keyword) p.set('text', keyword)
    return `https://api.hel.fi/linkedevents/v1/event/?${p}`
  }

  try {
    const origin = req.nextUrl.origin

    // quick=1: return only LinkedEvents immediately (used for phase-1 fast load)
    const pageNum = Math.max(1, parseInt(page) || 1)

    // Client page N covers DAYS_PER_PAGE days of the range: page 1 = days
    // 1-10, page 2 = days 11-20 … so infinite scroll walks a long range
    // (month/map) forward in time. quick fetches only the first day of the
    // window for a fast first paint. Short ranges (today/weekend/week) fit
    // entirely in page 1 → hasMore=false and every filter sees the full data.
    // KARTAN KUUKAUSI-IKKUNA (kentat=kartta) YHTENÄ SIVUNA (4.11.2026): kartta
    // ja tyhjän kategorian "tulevat"-täydennys (HomeClient) lukevat vain sivun 1
    // eivätkä selaa. Kymmenen päivän sivulla ne saivat LinkedEventsin vain
    // ikkunan alusta ja ulkoiset lähteet koko väliltä ilman dedupin vastapuolta:
    // Saiturin joulu 2.12. näkyi kolmena (LinkedEvents, Fienta, stadissa) vielä
    // sivurajauksen jälkeen. Nyt koko väli on yksi sivu: 32 LinkedEvents-
    // päiväpalaa rinnakkain. Päiväpalat jakavat fetch-välimuistin päivänäkymien
    // kanssa, lämmitys hakee ikkunan 5 min välein ja reuna pitää sen 15 min.
    // SIVUN_PAIVAT on jaettu selaimen kanssa (lib/events-fetch): hakuikkuna
    // laskee siitä sivumäärän ja hakee sivut 2…N rinnakkain.
    const DAYS_PER_PAGE = kevytKartalle ? 40 : SIVUN_PAIVAT
    const rangeStartTs = new Date(start).getTime()
    const totalDays = Math.max(1, Math.round((new Date(end).getTime() - rangeStartTs) / 86400000) + 1)
    const firstDayIdx = (pageNum - 1) * DAYS_PER_PAGE
    const dayCount = Math.max(0, Math.min(quick ? 1 : DAYS_PER_PAGE, totalDays - firstDayIdx))
    const dayDates = Array.from({ length: dayCount }, (_, i) =>
      new Date(rangeStartTs + (firstDayIdx + i) * 86400000).toISOString().slice(0, 10)
    )
    // More day-windows left in the range → client can load the next window
    const hasMore = firstDayIdx + dayCount < totalDays

    // SIVURAJAUS (lib/sivurajaus, 4.11.2026): jokainen rivi tasan yhdellä
    // sivulla, kaikista lähteistä — ulkoiset luetaan sivun omalta väliltä ja
    // LinkedEvents rajataan sivun päiviin. Aiemmin ulkoiset tulivat koko
    // väliltä sivulle 1, joten sivun 1 ulkoinen rivi ja sivun 3 LinkedEvents-
    // rivi samasta keikasta eivät koskaan kohdanneet dedupissa (mitattu: 10 %
    // 90 pv hakuikkunan korteista tuplia). Kartan kuukausi-ikkuna on yksi sivu
    // (DAYS_PER_PAGE yllä), joten rajaus on sille läpinäkyvä. quick=1 hakee
    // vain LinkedEventsin ensimmäisen päivän kuten ennenkin.
    const rajat = sivunRajat(dayDates, pageNum === 1, !hasMore)
    const attemptExternal = !quick && rajat !== null

    // Fetch all day-chunks + external sources in parallel.
    // Fresh options per call — AbortSignal.timeout starts ticking on creation,
    // so a shared signal would shortchange the second fetch wave.
    const leFetchOpts = () => ({ next: { revalidate: 300, tags: ['events'] }, signal: AbortSignal.timeout(10000) })
    // LinkedEventsin päiväpalat ja ulkoiset lähteet rinnakkain. Ulkoiset
    // tulevat lähdevarastosta sivun omalta väliltä (kartalle koko väliltä
    // sivulle 1), puuttuvat palat suoraan lähteestä (lib/lahdevarasto
    // haeUlkoisetLahteet). Hakusanaa ei välitetä lähteille — se suodatetaan
    // yhtenäisesti koko lopputulokseen alempana.
    const [dayResults, ulkoiset] = await Promise.all([
      Promise.allSettled(dayDates.map((day) => fetch(buildLeUrl(day), leFetchOpts()))),
      attemptExternal
        ? haeUlkoisetLahteet({ origin, ...(rajat ? ulkoistenVali(rajat, start, end) : { start, end }), ohita: ohitaVarasto })
        : Promise.resolve(null),
    ])

    // Cutoff anchored to THIS PAGE's day-window (not the range start) so
    // deeper pages don't re-admit ongoing rows from the range's first days —
    // those already came with page 1.
    const realCutoff = (dayDates.length > 0 ? new Date(dayDates[0]).getTime() : rangeStartTs) - 24 * 60 * 60 * 1000

    // Collect day-chunks, dedupe by id (the feed itself contains dupes and
    // chunk boundaries can overlap). If a full page of a day is real starts
    // and more remain (festival days), fetch that day's page 2 as well.
    const leRaw: LinkedEventsEvent[] = []
    const seenLeIds = new Set<string>()
    let leChunksOk = 0
    const collect = (rows: LinkedEventsEvent[]) => {
      for (const raw of rows) {
        if (onPeruttu(raw)) continue
        if (!seenLeIds.has(raw.id)) { seenLeIds.add(raw.id); leRaw.push(raw) }
      }
    }
    // Onko sivu täynnä ikkunaan kuuluvia alkuja → lisää on seuraavalla sivulla.
    const isSaturated = (rows: LinkedEventsEvent[]) =>
      rows.length > 0 && rows.every((raw) => new Date(raw.start_time).getTime() >= realCutoff)

    // Jatkosivun haku. RUNKO LUETAAN TÄSSÄ, saman lupauksen sisällä. Aiemmin
    // jatkosivut haettiin Promise.allSettledillä ja rungot luettiin vasta sen
    // JÄLKEEN silmukassa — täsmälleen se ajoitusansa joka kaatoi 44/45 lähdettä
    // tässä samassa tiedostossa: fetch ratkeaa jo otsakkeista, joten viimeisen
    // vastauksen runko luettiin kun sen oma AbortSignal oli ehtinyt umpeutua.
    const fetchLeDayPage = async (day: string, page: number) => {
      try {
        const res = await fetch(`${buildLeUrl(day)}&page=${page}`, leFetchOpts())
        if (!res.ok) return null
        const j = (await res.json()) as { data?: LinkedEventsEvent[]; meta?: { next?: string | null } }
        return { rows: j.data ?? [], hasNext: !!j.meta?.next }
      } catch {
        return null
      }
    }

    let saturatedDays: { day: string; page: number }[] = []
    for (let i = 0; i < dayResults.length; i++) {
      const r = dayResults[i]
      if (r.status !== 'fulfilled' || !r.value.ok) continue
      let pageData: { data?: LinkedEventsEvent[]; meta?: { next?: string | null } }
      try { pageData = await r.value.json() } catch { continue }
      leChunksOk++
      const rows = pageData.data || []
      collect(rows)
      if (isSaturated(rows) && pageData.meta?.next) saturatedDays.push({ day: dayDates[i], page: 2 })
    }

    // SILMUKKA, ei kiinteä sivu 2. Aiemmin haettiin vain sivu 2, mikä katkaisi
    // päivän 200 tapahtumaan: sivu 1 (100) + sivu 2 (100), loput hiljaa pois.
    // Mitattu suurin yksittäinen päivä 24.9.2026 = 170 alkavaa tapahtumaa, eli
    // katto oli lähempänä kuin miltä näytti — festivaalipäivä ylittää sen.
    // Kierros kerrallaan rinnakkain: kaikki vielä kylläiset päivät samassa
    // aallossa, joten latenssi on sivumäärä × yksi kierros eikä päivät × sivut.
    const LE_MAX_DAY_PAGES = 8
    while (saturatedDays.length > 0) {
      const wave = saturatedDays
      saturatedDays = []
      const waveRes = await Promise.all(wave.map(({ day, page }) => fetchLeDayPage(day, page)))
      for (let i = 0; i < wave.length; i++) {
        const got = waveRes[i]
        if (!got) continue
        collect(got.rows)
        if (isSaturated(got.rows) && got.hasNext && wave[i].page < LE_MAX_DAY_PAGES) {
          saturatedDays.push({ day: wave[i].day, page: wave[i].page + 1 })
        }
      }
    }

    // Total LinkedEvents outage on page 1 is fatal; PARTIAL day failures
    // return 200 but flag linked-events ok:false so the freshness badge and
    // admin health panel surface the hole instead of hiding it.
    if (pageNum === 1 && dayDates.length > 0 && leChunksOk === 0) {
      return NextResponse.json({ error: 'Linked Events API error' }, { status: 502 })
    }
    const leOk = leChunksOk === dayDates.length

    // Filter out permanent exhibitions/ongoing events that started long before the requested date
    let events: Event[] = leRaw
      .map(normalize)
      .filter((e: Event) => new Date(e.startTime).getTime() >= realCutoff)
      // Sivurajaus myös LinkedEventsille: päiväkysely palauttaa käynnissä
      // olevan monipäiväisen rivin joka päivälle, ja −24 h -raja päästi sen
      // seuraavalle sivulle uudestaan (mitattu 4.11.2026: 1 201 saman id:n
      // toistoa 90 pv haussa, 66 kertaa eri id:llä → näkyvä tupla). Rikkinäinen
      // aikaleima säilyy tässä ja kaatuu kuten ennenkin dedup-avaimessa.
      .filter((e: Event) => {
        if (!rajat) return true
        try { return kuuluuSivulle(helsinkiDateOf(e.startTime), rajat) } catch { return true }
      })
    let total: number = events.length

    // Normalize title for dedup: strip ticket tiers, years, punctuation variation
    // (lib/sama-esitys normalisoiOtsikkoAvain — sama normalisointi kuin
    // "sama esitys eri otsikolla" -säännössä alempana).
    function dedupKey(title: string, date: string): string {
      return `${normalisoiOtsikkoAvain(title)}|${date}`
    }

    /** Paikka + alkuminuutti. Käytetään VAIN openmic-lähteen karsintaan:
     *  yleisenä dedup-avaimena se yhdistäisi ison talon rinnakkaiset salit. */
    function paikkaAikaAvain(e: Event): string {
      const paikka = (e.location?.name ?? '').toLowerCase().replace(/[^\wäöå]+/g, ' ').trim()
      if (!paikka) return ''
      const t = new Date(e.startTime).getTime()
      return Number.isNaN(t) ? '' : `${paikka}|${Math.floor(t / 60000)}`
    }

    // LinkedEventsin OMAT duplikaatit pois: sama toistuva tapahtuma tulee
    // syötteestä monena instanssina (esim. "Omatoiminen omahoitopiste" ×4,
    // sama ohjelma klo 10 ja 14). Sama normalisoitu otsikko + Helsinki-päivä
    // = yksi kortti; päivän varhaisin aika voittaa. Sama tapahtuma saa silti
    // näkyä ERI päivinä (avain sisältää päivän).
    {
      const byKey = new Map<string, Event>()
      for (const e of events) {
        const k = dedupKey(e.title, helsinkiDateOf(e.startTime))
        const prev = byKey.get(k)
        if (!prev || new Date(e.startTime).getTime() < new Date(prev.startTime).getTime()) byKey.set(k, e)
      }
      events = [...byKey.values()]
      // SAMA ESITYS ERI OTSIKOLLA myös LinkedEventsin sisällä (lib/sama-esitys):
      // "Avoimet kirjoittajatreffit" (helsinki:) ja "Avoimet kirjoittajatreffit
      // Itäkeskus" (kursor:) ovat sama tilaisuus 24 m päässä toisistaan. Säilyttäjä
      // on ensimmäinen; pudotettavan kuva, pidempi teksti ja kategoriat siirtyvät
      // sille (tieto ei saa vähentyä).
      {
        const sailytetyt: Event[] = []
        const paivittain = new Map<string, number[]>()
        for (const e of events) {
          let paiva: string
          try { paiva = helsinkiDateOf(e.startTime) } catch { sailytetyt.push(e); continue }
          const samat = paivittain.get(paiva) ?? []
          const osuma = samat.find((i) => onSamaEsitys(sailytetyt[i], e))
          if (osuma !== undefined) {
            const k = sailytetyt[osuma]
            sailytetyt[osuma] = {
              ...k,
              image: k.image || e.image,
              description: (e.description?.length ?? 0) > (k.description?.length ?? 0) ? e.description : k.description,
              shortDescription: (e.shortDescription?.length ?? 0) > (k.shortDescription?.length ?? 0) ? e.shortDescription : k.shortDescription,
              categories: [...new Set([...(k.categories ?? []), ...(e.categories ?? [])])],
              ysoIds: [...new Set([...(k.ysoIds ?? []), ...(e.ysoIds ?? [])])],
            }
            continue
          }
          samat.push(sailytetyt.length)
          paivittain.set(paiva, samat)
          sailytetyt.push(e)
        }
        events = sailytetyt
      }
      total = events.length
    }

    // Merge all external sources — deduplicate by normalized title+date.
    // When a duplicate is found, upgrade the existing event with coordinates
    // from the incoming version (e.g. recurring has coords, Linked Events doesn't).
    // Every attempted source gets a status entry so failures are visible instead of silent.
    const seenMap = new Map(events.map((e, i) => [dedupKey(e.title, helsinkiDateOf(e.startTime)), i]))
    // SAMA ESITYS ERI OTSIKOLLA (lib/sama-esitys, omistaja 3.11.2026): paikan
    // omat sivut kirjoittavat otsikon lyhyemmin ("Cory Henry" vs LinkedEventsin
    // "Cory Henry: A Jam Good Time"), joten avain ei täsmää. Kun avainta ei
    // löydy, etsitään saman Helsinki-päivän tapahtumista sana-alkuosuma samassa
    // paikassa lähellä samaa aikaa — säännöt ja rajat lib/sama-esitys. Osuma
    // yhdistetään täsmälleen kuten avainosuma (alla), ja tulokkaan avain
    // ohjataan samaan korttiin, jotta myös seuraavat saman lyhyen otsikon
    // lähteet osuvat siihen. Päiväindeksi pitää haun pienenä.
    const paivanIndeksit = new Map<string, number[]>()
    const lisaaPaivaan = (paiva: string, idx: number) => {
      const lista = paivanIndeksit.get(paiva)
      if (lista) lista.push(idx)
      else paivanIndeksit.set(paiva, [idx])
    }
    events.forEach((e, i) => { try { lisaaPaivaan(helsinkiDateOf(e.startTime), i) } catch { /* rikkinäinen aikaleima: ei indeksiin */ } })
    const etsiSamaEsitys = (e: Event, paiva: string): number | undefined =>
      (paivanIndeksit.get(paiva) ?? []).find((i) => onSamaEsitys(events[i], e))
    // SAMA LIPPUKAUPAN TUOTE (lib/lipputuote, 4.11.2026): kun otsikko ja paikka
    // eroavat liikaa ("Saiturin joulu" @ Konepajan näyttämö vs Fientan "Greta
    // Tuotanto: A Christmas Carol" @ Stage Konepaja), sama lippulinkin tuote +
    // sama todellinen alkuminuutti tunnistaa esityksen. Jaetut tuotteet (yksi lähde listaa
    // kaksi otsikkoa samaan minuuttiin: festivaalin päivälippu) lasketaan
    // KAIKISTA tämän vastauksen riveistä ennen yhdistämistä, ja yhdistetään
    // vain kun päivältä löytyy täsmälleen yksi ehdokas.
    const jaetutTuotteet = jaetutLipputuotteet([
      events,
      ...(ulkoiset ? [...ulkoiset.tulokset.values()].filter((r) => lahdeYhdistetaan(r)).map((r) =>
        r.events.map((e) => ({ ...e, startTime: normalizeHelsinkiTimestamp(e.startTime) ?? e.startTime }))) : []),
    ])
    const etsiSamaTuote = (e: Event, paiva: string): number | undefined => {
      const ryhma = lipputuoteRyhma(e)
      if (!ryhma || jaetutTuotteet.has(ryhma)) return undefined
      const osumat = (paivanIndeksit.get(paiva) ?? []).filter((i) => onSamaLipputuote(events[i], e, jaetutTuotteet))
      return osumat.length === 1 ? osumat[0] : undefined
    }
    const sources: SourceStatus[] = [{ name: 'linked-events', ok: leOk, count: events.length }]

    // Luokittelu joka ei koskaan heitä — käytetään dedupin vibe-unionissa.
    const safeClassify = (ev: Event | undefined): string[] => {
      if (!ev) return []
      try { return classifyEvent(ev) } catch { return [] }
    }
    let perEventFailures = 0

    for (const name of (ulkoiset ? ULKOISET_LAHTEET : [])) {
      const res = ulkoiset!.tulokset.get(name)
      let ok = false
      let count = 0
      // Lähde pettänyt (varastossa ei kelvollista palaa eikä suora haku
      // onnistunut; aikakatkaisu, verkko, muu kuin 200, rikkinäinen JSON —
      // kaikki suodattuvat lib/lahdevarasto haeLahdeValissa) → ok jää falseksi.
      // Varastossa säilyneet edellisen onnistuneen haun tapahtumat yhdistetään
      // silti (lahdeYhdistetaan): katko ei saa viedä tapahtumia näkyvistä.
      if (res && lahdeYhdistetaan(res)) {
        try {
          const incomingRaw: Event[] = res.events
          // AIKAVYÖHYKE ENSIN: skraperit tuottavat naiivia seinäkelloaikaa
          // ("2026-08-22T23:30:00"). Ilman offsetia UTC-palvelin lukee sen 3 h
          // väärin → klo 21+ tapahtumat vaihtavat päivää, putoavat Illalla-
          // näkymästä ja karkaavat dedupista. Normalisointi ENNEN dedup-avainta,
          // koska avain sisältää Helsinki-päivän.
          const incoming: Event[] = incomingRaw.map((e) => ({
            ...e,
            startTime: normalizeHelsinkiTimestamp(e.startTime) ?? e.startTime,
            endTime: normalizeHelsinkiTimestamp(e.endTime),
            // Paikannimi kanoniseksi ENNEN dedupia (lib/paikannimet): lippu.fi:n
            // "Helsingin Kulttuuritalo" ja stadissan "KULT, Kulttuuritalo" ovat
            // sama talo kuin LinkedEventsin "Kulttuuritalo", jolloin sama esitys
            // -sääntö ja hakuehdotusten laskuri näkevät yhden paikan.
            location: e.location ? { ...e.location, name: kanoninenPaikannimi(e.location.name) } : e.location,
          }))
          // OPENMIC ON VIIMEINEN LÄHDE, joten kaikki muut ovat jo listassa.
          // Sen sarjanimi on geneerinen ("Storyville Jam Night"), eikä täsmää
          // paikan oman ilmoituksen otsikkoon ("Juho 'Kihara' Pitkänen Jam"),
          // vaikka kyse on samasta illasta (mitattu 17.9.2026). Paikka +
          // alkuminuutti täsmää, ja paikan oma rivi on tarkempi → openmic-rivi
          // pudotetaan. Sääntö on rajattu tähän lähteeseen tarkoituksella.
          const paikkaAika = name === 'openmic'
            ? new Set(events.map(paikkaAikaAvain).filter(Boolean))
            : null
          for (const e of incoming) {
            if (paikkaAika) {
              const pa = paikkaAikaAvain(e)
              if (pa && paikkaAika.has(pa)) continue
            }
            // PER-TAPAHTUMA-ERISTYS: yksi jäsentymätön aikaleima heittää
            // helsinkiDateOf:ssa RangeErrorin. Ilman tätä koko lähteen loput
            // tapahtumat menetettäisiin JA lähde merkittäisiin kuolleeksi,
            // vaikka vain yksi rivi oli rikki.
            try {
            const paiva = helsinkiDateOf(e.startTime)
            // Sivurajaus: varasto antaa välin reunoilta myös käynnissä olevat
            // (alku −4 pv), jotka kuuluvat edelliselle sivulle.
            if (rajat && !kuuluuSivulle(paiva, rajat)) continue
            const key = dedupKey(e.title, paiva)
            let existingIdx = seenMap.get(key)
            if (existingIdx === undefined) {
              existingIdx = etsiSamaEsitys(e, paiva)
              if (existingIdx !== undefined) seenMap.set(key, existingIdx)
            }
            if (existingIdx === undefined) {
              existingIdx = etsiSamaTuote(e, paiva)
              if (existingIdx !== undefined) seenMap.set(key, existingIdx)
            }
            if (existingIdx !== undefined) {
              // Upgrade existing event with best available data from the incoming duplicate
              const existing = events[existingIdx]
              const upgrades: Partial<Event> = {}
              // LUOKITTELE ENNEN YHDISTÄMISTÄ ja yhdistä vibe-joukot unionilla.
              // Tekstin ja kategorioiden yhdistäminen EI ole monotonista
              // luokittelulle: classifyEvent lukee samaa tekstiä myös
              // excludeKeywords-VETOIHIN, joten lisätty sana voi POISTAA
              // kategorian. Todistettu: kuvauksen sana "perheen" muutti
              // ["keikka"] → ["lapset"], ja kategoria "Klubi" muutti
              // ["museo","taide"] → ["taide","yoelama"]. Vain vibe-unioni takaa
              // että tieto todella vain lisääntyy.
              upgrades.vibes = [
                ...new Set([...(existing?.vibes ?? safeClassify(existing)), ...safeClassify(e)]),
              ]
              if (e.location?.lat && e.location?.lon && !existing?.location?.lat) upgrades.location = e.location
              // Kuva: puuttuvan tilalle, ja lippukaupan 222 px:n listakuvan
              // tilalle, kun toinen lähde (paikan oma sivu) tuo oikean kuvan.
              // Iso kuva ei vaihdu toiseen (lib/kuvakoko).
              if (parempiKuva(existing?.image, e.image)) upgrades.image = e.image
              if (e.ticketUrl && !existing?.ticketUrl) upgrades.ticketUrl = e.ticketUrl
              // infoUrlia EI aiemmin päivitetty lainkaan, joten kilpailijan
              // osoite jäi kortille vaikka toinen lähde tiesi järjestäjän
              // oman sivun. Korvataan vain kun nykyinen on kilpailijalta —
              // muuten ensimmäisen lähteen linkki säilyy ennallaan.
              if (e.infoUrl && !isCompetitorUrl(e.infoUrl) && isCompetitorUrl(existing?.infoUrl)) {
                upgrades.infoUrl = e.infoUrl
              }
              if (e.price && !existing?.price) upgrades.price = e.price
              // Loppuunmyyty-tieto unionina — dedup ei saa pyyhkiä sitä
              // (aiemmin tieto eli vain kuvaustekstissä ja katosi mergessä).
              if (e.soldOut && !existing?.soldOut) upgrades.soldOut = true
              // TODELLINEN kelloaika voittaa keksityn: säilyttäjä valittiin
              // lähdejärjestyksessä, ja aiempi lähde saattoi käyttää kiinteää
              // "T19:00"-oletusta. Ilman tätä "Loosen Jytädisko" jäisi klo 19
              // placeholderiin vaikka toinen lähde tietää sen alkavan 23:30.
              // Dedup-osuma takaa saman Helsinki-päivän, joten avain ei vanhene.
              // Myös otsikkoon kirjoitettu kellonaika paljastaa oletusajan ("… klo
              // 16:00" mutta startTime 19:00, Finlandia-talo 29.11.2026) — tulokkaan
              // oikea aika voittaa silloinkin (lib/sama-esitys otsikonKloEroaaAjasta).
              if ((existing?.startTimeApprox || (existing && otsikonKloEroaaAjasta(existing))) && !e.startTimeApprox) {
                upgrades.startTime = e.startTime
                // endTime VAIN jos tulokkaalla on se — muuten säilyttäjän
                // kelvollinen päättymisaika pyyhkiytyisi null:lla (tiedon
                // katoaminen; useimmat skraperit jättävät endTimen tyhjäksi).
                if (e.endTime) upgrades.endTime = e.endTime
                upgrades.startTimeApprox = false
              }
              // TIETO EI SAA VÄHENTYÄ dedupissa. Luokittelu (classifyEvent,
              // alempana) lukee otsikon, kuvauksen ja kategoriat — joten jos
              // säilyttäjällä on niukempi teksti, luokka katoaa. Esimerkki
              // tuotannosta: "Loosen Jytädisko" tuli venues-lähteestä tekstillä
              // "Bar Loose — Helsinki" [Musiikki, Keikka] ja bars-lähteestä
              // oikealla kuvauksella + [DJ, Klubi, Yöelämä]. Ilman tätä yhdistys
              // pudotti koko yoelama-luokittelun.
              // Teksti ja kategoriat yhdistetään NÄYTTÖÄ varten; luokittelu ei
              // enää riipu niistä (vibes on jo asetettu unionina yllä).
              if ((e.shortDescription?.length ?? 0) > (existing?.shortDescription?.length ?? 0)) {
                upgrades.shortDescription = e.shortDescription
              }
              if ((e.description?.length ?? 0) > (existing?.description?.length ?? 0)) {
                upgrades.description = e.description
              }
              // Kirjainkoko normalisoidaan vertailussa mutta säilyttäjän
              // kirjoitusasu voittaa — muuten "juoksu" ja "Juoksu" näkyisivät
              // kahtena erillisenä kategoriana (LinkedEvents pienellä,
              // skraperit isolla alkukirjaimella).
              const catSeen = new Set((existing?.categories ?? []).map((c) => c.toLowerCase()))
              const mergedCats = [...(existing?.categories ?? [])]
              for (const c of e.categories ?? []) {
                const k = c.toLowerCase()
                if (!catSeen.has(k)) { catSeen.add(k); mergedCats.push(c) }
              }
              if (mergedCats.length > (existing?.categories?.length ?? 0)) upgrades.categories = mergedCats
              // ysoIds ovat luokittelun tarkin signaali (L0) — myös ne yhdistetään
              const mergedYso = [...new Set([...(existing?.ysoIds ?? []), ...(e.ysoIds ?? [])])]
              if (mergedYso.length > (existing?.ysoIds?.length ?? 0)) upgrades.ysoIds = mergedYso
              // Päivä-/kellonaikaliite otsikossa on skraperin jäännös ("Bo Kaspers
              // Orkester – Il Magnifico 29.11.2026 klo 16:00"): tulokkaan puhdas
              // otsikko voittaa, kun sillä ei ole liitettä. Ainoa poikkeus
              // "säilyttäjän kirjoitusasu voittaa" -sääntöön.
              if (existing && otsikossaPaivaliite(existing.title) && !otsikossaPaivaliite(e.title)) upgrades.title = e.title
              if (Object.keys(upgrades).length > 0) events[existingIdx] = { ...existing, ...upgrades }
            } else {
              seenMap.set(key, events.length)
              lisaaPaivaan(paiva, events.length)
              events.push(e)
              total++
            }
            } catch (err) {
              perEventFailures++
              console.warn(`[events] ${name}: tapahtuma ohitettu (${(err as Error).message})`, e?.id)
            }
          }
          // Status only after the whole batch merged — a mid-merge throw
          // (malformed row) must not report the source as both ok and counted.
          // ok = lähteen viimeisin haku onnistui; count = yhdistetyt rivit
          // (katkossa varaston säilyttämät).
          ok = res.ok
          count = incoming.length
        } catch {
          ok = false
          count = 0
        }
      }
      sources.push({ name, ok, count })
    }

    // Toimituksellisesti estetyt paikat pois KAIKISTA lähteistä (lib/venue-
    // blocklist): omistaja 24.9.2026, Stadin yhteisötalo Alppila. Ennen
    // päivärajausta, jotta total ja lähdelaskurit eivät lupaa rivejä joita ei
    // näytetä.
    {
      const ennen = events.length
      events = events.filter((e: Event) => !onEstettyPaikka(e))
      total -= ennen - events.length
    }
    // Käsin piilotetut kaksoiskappaleet (data/tapahtumakorjaukset.json,
    // piilota: true), joita dedup ei tunnista eri nimien takia. Omistaja
    // 14.11.2026: stadissan "Aleksin joulukadun avajaiset" on sama kuin
    // kaupungin kalenterin "Helsingin Suuri Joulunavaus 2026". Samassa
    // kohdassa kuin estetyt paikat, jotta total ei lupaa piilotettua riviä.
    {
      const ennen = events.length
      events = poistaPiilotetut(events, (tapahtumakorjaukset as TapahtumakorjausTiedosto).korjaukset)
      total -= ennen - events.length
    }

    // Enforce date boundaries for all sources — external APIs may ignore the date params
    // and return events from wrong dates (e.g. past events, future events, wrong month).
    // Compare HELSINKI calendar dates: LinkedEvents emits Z-suffixed UTC times, so a
    // naive ISO-prefix compare would assign a 00:30 Helsinki event to the previous day.
    // total seuraa myös tätä rajausta (30.12.2026): ennen se jäi lukuun ennen
    // päivärajausta (201, kun rivejä palautettiin 52), ja työpöydän etusivu
    // näytti sen tapahtumamääränä.
    const ennenPaivarajausta = events.length
    events = events.filter((e: Event) => {
      const d = helsinkiDateOf(e.startTime)
      if (d >= start && d <= end) return true
      // Käynnissä oleva LYHYT monipäiväinen tapahtuma (esim. 2 pv katuruoka-
      // festari) kuuluu ikkunaan myös jatkopäivinään — aiemmin se katosi
      // "Tänään"-näkymästä aloituspäivän jälkeen vaikka oli yhä käynnissä
      // (todettu 5.9.2026: Street Food Siesta Oulunkylä 5.–6.9.). Kesto
      // rajataan 4 päivään, ettei kuukausien näyttely täytä joka päivää.
      if (!e.endTime) return false
      const loppu = helsinkiDateOf(e.endTime)
      if (!(d <= end && loppu >= start)) return false
      const kestoPv = (new Date(e.endTime).getTime() - new Date(e.startTime).getTime()) / 86400000
      return kestoPv > 0 && kestoPv <= 4
    })
    total -= ennenPaivarajausta - events.length

    if (startAfter) {
      // Compare as timestamps, not strings — startAfter is UTC (…Z) while most
      // sources emit +03:00 offsets, so lexicographic comparison lets in events
      // up to 3 h before the intended cutoff.
      const cutoff = new Date(startAfter).getTime()
      events = events.filter((e: Event) => new Date(e.startTime).getTime() >= cutoff)
    }

    events.sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())

    // Kaupunginteatterin esityksillä ainoa kuva on lippukaupan 222 px:n
    // listakuva: tilalle teatterin oman ohjelmistosivun kuva (lib/teatterikuvat).
    // Välimuistissa vuorokauden; kylmänä odotetaan enintään 2,5 s, ja virheessä
    // kuvat jäävät ennalleen. Ennen sarjakuvan lainausta, jotta lainattu kuva
    // on jo se parempi.
    paivitaHktKuvat(events, await hktKuvat)

    // Sarja-tason kuvan lainaus: monipäiväisen festarin/sarjan yksi instanssi voi
    // olla kuvaton (esim. festivals-lähteen "Craft Beer Garden … – CoolHead Brew"
    // lauantaina), kun sama sarja on TOISENA päivänä KUVALLISENA toisesta lähteestä
    // ("Craft Beer Garden Festival 2026" perjantaina, linked-events). Päivä-avaimen
    // dedup ei yhdistä eri päiviä, joten lainataan kuva saman sarjan (normalisoitu
    // otsikko, 3 ensimmäistä sanaa) kuvalliselta instanssilta.
    {
      const normBase = (title: string): string => title
        .replace(/\s*\|.*$/, '')
        .replace(/\b20\d{2}\b/g, '')
        .replace(/\s*\(päivä\s*\d+\/\d+\)/gi, '')
        .replace(/[^\wäöåÄÖÅ\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase()
      // Ryhmittely 3 ensimmäisellä sanalla (nopea); alle 3 sanaa = liian geneerinen.
      const key3 = (base: string): string => {
        const w = base.split(' ').filter(Boolean)
        return w.length >= 3 ? w.slice(0, 3).join(' ') : ''
      }
      const donors = new Map<string, { base: string; image: string }>()
      for (const e of events) {
        if (!e.image) continue
        const base = normBase(e.title)
        const k = key3(base)
        if (k && !donors.has(k)) donors.set(k, { base, image: e.image })
      }
      for (const e of events) {
        if (e.image) continue
        const base = normBase(e.title)
        const k = key3(base)
        if (!k) continue
        const d = donors.get(k)
        // Lainaa VAIN jos sama sarja: toinen normalisoitu otsikko on toisen alku
        // ("craft beer garden festival" ⊂ "craft beer garden festival coolhead brew").
        // Containment estää väärät osumat kuten "stand up comedy X" ↔ "…Y".
        if (d && (base.startsWith(d.base) || d.base.startsWith(base))) e.image = d.image
      }
    }

    // Enrich events without images using venue-specific Wikipedia thumbnails only.
    // Category fallbacks are intentionally omitted — they cause every event of the
    // same category to share the same image, which looks wrong in carousels.
    const { venues: venueMap } = await fetchImagesCached()
    for (const e of events) {
      if (!e.image) {
        const fallback = getEventImage(e.location?.name, e.categories, venueMap, {})
        if (fallback) e.image = fallback
      }
    }

    // Yhä kuvaton: paikan oma kuva erilliseen kenttään (lib/paikkakuvat).
    // Se EI ole tapahtuman kuva: nostot ja syötteen kärki katsovat vain
    // image-kenttää, ja kortti näyttää paikan kuvan pienessä kehyksessä.
    for (const e of events) {
      if (e.image) continue
      const kuva = etsiPaikanKuva(e.location?.name)
      if (kuva) e.paikanKuva = kuva
    }

    // Kategorialuokitus KERRAN täällä (venue-kartta + lähdekategoriat +
    // avainsanasäännöt + globaalit vetot) — klientti ja SEO lukevat valmiin
    // tuloksen sen sijaan että jokainen laskisi omansa.
    // ISOLOITU per-tapahtuma: yksittäisen tapahtuman luokitteluvirhe EI SAA
    // kaataa koko syötettä (aiemmin poikkeus → 500 → sovellus tyhjä). Rikkinäinen
    // tapahtuma jää luokittelematta (näkyy Kaikki-syötteessä), muut säilyvät.
    for (const e of events) {
      // Dedupissa yhdistetyillä vibes on jo asetettu UNIONINA säilyttäjän ja
      // tulokkaan luokitteluista. Uudelleenlaskenta yhdistetystä tekstistä
      // voisi pudottaa kategorian (veto), joten sitä ei tehdä.
      if (e.vibes) continue
      try {
        e.vibes = classifyEvent(e)
      } catch (err) {
        e.vibes = []
        console.error('classifyEvent failed for event', e.id, err)
      }
    }
    if (perEventFailures > 0) console.warn(`[events] ${perEventFailures} tapahtumaa ohitettiin jäsennysvirheen takia`)

    // Uniformi hakusanasuodatus KOKO lopputulokseen: osuma otsikossa,
    // kategorioissa tai vipeissä (luokittelu on juuri laskettu yllä).
    // Aiemmin keyword vaikutti vain osaan lähteistä → "punk"-haku toi
    // käytännössä koko suodattamattoman syötteen (käyttäjäraportti 8/2026).
    if (keyword) {
      events = events.filter((e: Event) => eventMatchesKeyword(e, keyword))
    }

    // Entiteettien purku KAIKKIEN lähteiden yhdistetylle listalle — otsikot
    // kuten "Obi Blanche &#038; Kristina" näkyivät käyttäjälle raakana
    // (mitattu 5.9.2026). Yksi purkupiste vastauksen reunalla kattaa myös
    // skrapelähteet, ei vain LinkedEventsin.
    events = events.map((e) => ({
      ...e,
      title: decodeHtmlEntities(e.title),
      shortDescription: decodeHtmlEntities(e.shortDescription ?? ''),
      description: decodeHtmlEntities(e.description ?? ''),
      price: e.price ? hintaTeksti(decodeHtmlEntities(e.price)) : e.price,
      // Isojen paikkojen koordinaatit nimen perusteella, kun lähde (lippu.fi,
      // stadissa, festivals) ei antanut niitä — lib/venue-coords. Lähteen omat
      // koordinaatit voittavat aina.
      location: e.location ? taydennaKoordinaatit({ ...e.location, name: decodeHtmlEntities(e.location.name ?? '') }) : e.location,
      // http-kuva https-sivulla on sekasisältöä jonka selain estää — kulke-
      // lähteen vanhat osoitteet päivitetään (palvelin vastaa https:llä).
      image: e.image ? e.image.replace(/^http:\/\//, 'https://') : e.image,
      // Maksunkeruulinkki ei ole sivu: pois ticketUrlista, jolloin CTA:t
      // putoavat infoUrliin (ks. lib/event-links.ts onMaksunkeruuUrl).
      // Linkit siistitään ensin (lib/event-links siistiLinkki): lähteiden
      // "route:<nolink>", alkuvälilyönnit ja "Http://" rikkoivat linkit ja
      // JSON-LD:n url-kentän (Search Console 21.11.2026).
      ticketUrl: (() => { const u = siistiLinkki(e.ticketUrl); return onMaksunkeruuUrl(u) ? null : u })(),
      infoUrl: siistiLinkki(e.infoUrl),
    }))
    // Käsin tehdyt korjaukset (kuva, lippulinkki) tapahtumiin, joille lähde
    // ei niitä anna — data/tapahtumakorjaukset.json, ks. lib/tapahtumakorjaukset.
    // Viimeisenä, jotta korjaus näkyy kaikissa lähteissä ja myös jaetulla
    // /e/-sivulla, joka lukee tämän koosteen.
    events = sovellaTapahtumakorjaukset(events, (tapahtumakorjaukset as TapahtumakorjausTiedosto).korjaukset)
    // Kartan kevyt muoto VIIMEISENÄ: korjaukset ja koordinaattitäydennys ovat
    // jo mukana, joten kevyt rivi on muuten identtinen täyden kanssa.
    if (kevytKartalle) events = kevennaKartalle(events)
    // Reunavälimuisti: ilman otsaketta Vercel antaa max-age=0:n eikä reuna
    // koskaan osu (mitattu 5.9.2026: x-vercel-cache MISS, TTFB 3,7–6,7 s per
    // käynti). 5 min tuoreus + SWR tunniksi → tyypillinen käynti ~0,2 s.
    // Virhepolku (alla) EI saa otsaketta — 500 ei cachetu.
    return NextResponse.json(
      // varasto: lähdevaraston tila tälle pyynnölle (luettu/puuttui/vanhin) —
      // admin ja mittaukset näkevät, kulkeeko kooste varastosta.
      { events, hasMore, total, generatedAt: new Date().toISOString(), sources, varasto: ulkoiset?.varasto ?? null },
      // Kevyt kuukausipaketti saa 15 min reunan: kuukauden rakennus maksaa
      // kylmänä 7,8 s ja 31 LinkedEvents-päiväpalaa, eikä kuukauden päähän
      // ilmestyvä tapahtuma tarvitse 5 min tuoreutta. Lämmitys (/api/warm)
      // käy 5 min välein → kuukausi rakentuu enintään neljästi tunnissa.
      { headers: { 'Cache-Control': kevytKartalle
        ? 'public, max-age=60, s-maxage=900, stale-while-revalidate=3600'
        : 'public, max-age=60, s-maxage=300, stale-while-revalidate=3600' } },
    )
  } catch (err) {
    console.error('Events API error:', err)
    return NextResponse.json({ error: 'Internal error' }, { status: 500 })
  }
}
