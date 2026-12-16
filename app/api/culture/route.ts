import { NextRequest, NextResponse } from 'next/server'
import { helsinkiToday } from '@/lib/helsinki-time'
import { Event } from '@/lib/types'
import { scrapeMeta } from '@/lib/scrape-meta'
import { parseOopperaSivu, oopperaJatkuu } from '@/lib/ooppera-parse'

// ── Musiikkitalo (RSS feed, date parsed from URL slug) ───────────────────────

async function scrapeMusiikkitalo(): Promise<Event[]> {
  const res = await fetch('https://musiikkitalo.fi/konsertit-ja-tapahtumat/feed/', {
    next: { revalidate: 3600, tags: ['events'] },
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Helsinki-Tapahtumat/1.0)' },
    signal: AbortSignal.timeout(8000),
  })
  if (!res.ok) throw new Error('HTTP ' + res.status)

  const xml = await res.text()
  const items = xml.match(/<item>([\s\S]*?)<\/item>/g) ?? []

  return items.map((item): Event | null => {
    const title = item.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/)?.[1]?.trim()
    const link = item.match(/<link>([\s\S]*?)<\/link>/)?.[1]?.trim()
    const desc = item.match(/<description>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/description>/)?.[1]
      ?.replace(/<[^>]+>/g, '').slice(0, 200).trim()
    const imgMatch = item.match(/<media:content[^>]+url="([^"]+)"/i) ||
      item.match(/src="(https:\/\/musiikkitalo\.fi[^"]+\.(?:jpg|jpeg|png|webp))"/i)

    if (!title || !link) return null
    // Syöte tavuttaa pitkät sanat pehmeillä tavuviivoilla (U+00AD, esim. "Ur-ku-ma-ti-nea" näkymättöminä):
    // ne rikkovat haun ja otsikkovertailun.
    const otsikko = title.replace(/\u00ad/g, '')

    // Date is embedded in the slug: "event-name-31-10-2026" or "event-name-31-10-2026-2"
    const dateInSlug = link.match(/(\d{1,2})-(\d{1,2})-(\d{4})(?:-\d+)?(?:\/)?$/)
    let startTime: string
    if (dateInSlug) {
      const [, day, month, year] = dateInSlug
      startTime = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}T19:00:00`
    } else {
      return null // skip items without parseable date
    }

    // Tunniste osoitteen viimeisestä osasta (nimi + päivä). Aiempi
    // base64(osoite).slice(0, 16) katkesi ennen erottelevaa osaa, joten
    // JOKAINEN konsertti sai saman tunnisteen: sydän yhdelle merkitsi kaikki
    // ja jaettu linkki avasi satunnaisen konsertin (todettu 16.12.2026).
    const tunniste = link.replace(/\/+$/, '').split('/').pop()!.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 90)

    return {
      id: `musiikkitalo-${tunniste}`,
      title: otsikko,
      shortDescription: desc ?? '',
      description: desc ?? '',
      startTime,
      startTimeApprox: true, // päivä luetaan slugista, klo 19 on oletus
      endTime: null,
      location: { name: 'Musiikkitalo', streetAddress: 'Mannerheimintie 13 A', city: 'Helsinki' },
      image: imgMatch?.[1] ?? null,
      isFree: false,
      price: null,
      ticketUrl: link,
      infoUrl: link,
      categories: ['Klassinen musiikki', 'Konsertti'],
      source: 'linked-events',
    }
  }).filter((e): e is Event => e !== null)
}

// ── Kansallisooppera ja -baletti (talon oma näytöskalenteri) ──────────────────
// Jokainen näytös omana rivinään oikealla kellonajalla: lib/ooppera-parse.

const OOPPERA_SIVUJA_ENINTAAN = 9
const OOPPERA_RINNAKKAIN = 3

async function haeOopperaSivu(sivu: number): Promise<unknown> {
  const res = await fetch(`https://oopperabaletti.fi/wp-json/ooppera/events?page=${sivu}`, {
    next: { revalidate: 3600, tags: ['events'] },
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Helsinki-Tapahtumat/1.0)' },
    signal: AbortSignal.timeout(7000),
  })
  if (!res.ok) throw new Error('HTTP ' + res.status)
  return res.json()
}

/** Näytökset tästä päivästä `end`-päivään asti. Sivut ovat aikajärjestyksessä,
 *  joten haku loppuu, kun sivun viimeinen näytös on välin jälkeen. Virhe
 *  heitetään: hiljainen tyhjä lista pudottaisi koko talon varastosta. */
async function scrapeOoppera(end: string): Promise<Event[]> {
  const out: Event[] = []
  for (let eka = 1; eka <= OOPPERA_SIVUJA_ENINTAAN; eka += OOPPERA_RINNAKKAIN) {
    // Kolme sivua rinnakkain (lähipäivien väli tarvitsee yleensä vain
    // ensimmäisen). Virhe kaataa haun vain, jos sivua oikeasti tarvittiin.
    const sivut = await Promise.allSettled(
      Array.from({ length: OOPPERA_RINNAKKAIN }, (_, i) => haeOopperaSivu(eka + i))
    )
    let jatkuu = true
    for (const s of sivut) {
      if (s.status === 'rejected') throw s.reason
      out.push(...parseOopperaSivu(s.value))
      if (!oopperaJatkuu(s.value, end)) { jatkuu = false; break }
    }
    if (!jatkuu) break
  }
  return out
}

// ── Helsingin Kaupunginteatteri (HTML, show list) ─────────────────────────────

// HKT POISTETTU LÄHTEENÄ 5.9.2026 (auditointi): hkt.fi/esitykset on
// OHJELMISTOSIVU (koko repertuaari), ei näytöskalenteri. Skrape keksi
// jokaiselle näytelmälle esitysajan "tänään klo 19" joka ikinen päivä —
// tuotannossa 18 tapahtumaa väärällä ajalla ja samalla id:llä
// (base64(url).slice(0,16) katkesi ennen erottelevaa osaa). Samat näytelmät
// tulevat sovellukseen lippu.fi:stä ja stadissasta OIKEILLA näytösajoilla
// ("& Julia" näkyi kolmena korttina, joista vain kaksi oli oikein).
// Jos HKT halutaan omana lähteenä takaisin, skrapattava näytelmäsivujen
// näytöskalenteri tai lippu.fi:n erid-sivu — ei ohjelmistosivua.

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl
  // Oletus HELSINKI-päivä: UTC-päivä on yöllä 00–03 eilinen (auditointi).
  const start = searchParams.get('start') || helsinkiToday()
  const end = searchParams.get('end') || start

  const [musiikkitaloRes, oopperaRes] = await Promise.allSettled([
    scrapeMusiikkitalo(),
    scrapeOoppera(end),
  ])

  // Kumpikin lähde epäonnistui tai toinen niistä: vastataan virheellä, EI
  // vajaalla listalla. Lähdevarasto tallentaa vain onnistuneet haut
  // (lib/lahdevarasto), joten edellinen ehjä pala jää voimaan. Aiemmin hidas
  // oopperabaletti.fi palautti hiljaa tyhjän listan, se tallentui varastoon ja
  // Oopperan näytökset katosivat sovelluksesta jopa kahdeksi tunniksi.
  const nimet = ['Musiikkitalo', 'Ooppera']
  const virheet = [musiikkitaloRes, oopperaRes]
    .map((r, i) => (r.status === 'rejected' ? `${nimet[i]}: ${r.reason}` : null))
    .filter((v): v is string => v !== null)

  const startTs = new Date(start).getTime()
  const endTs = new Date(end).getTime() + 24 * 60 * 60 * 1000

  // Musiikkitalo: päivä luetaan osoitteesta, väljä ikkuna kuten ennen.
  const musiikkitalo = (musiikkitaloRes.status === 'fulfilled' ? musiikkitaloRes.value : []).filter((e) => {
    const ts = new Date(e.startTime).getTime()
    return ts >= startTs - 7 * 86400000 && ts <= endTs + 60 * 86400000
  })
  // Ooppera: jokaisella näytöksellä oma oikea aika, joten väli on tarkka.
  const ooppera = (oopperaRes.status === 'fulfilled' ? oopperaRes.value : []).filter((e) => {
    const ts = new Date(e.startTime).getTime()
    return ts >= startTs && ts <= endTs
  })
  const events: Event[] = [...musiikkitalo, ...ooppera]
  const live = (musiikkitaloRes.status === 'fulfilled' ? musiikkitaloRes.value.length : 0)
    + (oopperaRes.status === 'fulfilled' ? oopperaRes.value.length : 0)

  if (virheet.length > 0) {
    return NextResponse.json({ events, ...scrapeMeta(live, virheet.join('; ')) }, { status: 502 })
  }
  return NextResponse.json({ events, ...scrapeMeta(live) })

}
