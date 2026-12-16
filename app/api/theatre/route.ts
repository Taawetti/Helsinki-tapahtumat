import { NextRequest, NextResponse } from 'next/server'
import { Event } from '@/lib/types'
import { parseOgKuva } from '@/lib/teatterikuvat'

// Kansallisteatteri (Finnish National Theatre)
// Server-rendered Drupal calendar — no API key needed
const KT_CALENDAR = 'https://www.kansallisteatteri.fi/ohjelmisto/ohjelmistokalenteri'
const KT_BASE = 'https://www.kansallisteatteri.fi'

interface TheatreEvent {
  date: string    // YYYY-MM-DD
  time: string    // HH:MM
  title: string
  url: string
  stage: string
  soldOut: boolean
}

async function scrapeKansallisteatteri(): Promise<TheatreEvent[]> {
  const res = await fetch(KT_CALENDAR, {
    next: { revalidate: 3600, tags: ['events'] },
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Helsinki-Tapahtumat/1.0)' },
    signal: AbortSignal.timeout(12000),
  })
  if (!res.ok) return []

  const html = await res.text()
  const results: TheatreEvent[] = []
  const seen = new Set<string>()

  // Each performance is in a paragraph--performance div
  const blockRe = /<div class="paragraph paragraph--performance([^"]*)">([\s\S]*?)(?=<div class="paragraph paragraph--performance|<\/div>\s*<\/div>\s*<\/div>\s*<\/section|$)/g
  let m: RegExpExecArray | null

  while ((m = blockRe.exec(html)) !== null) {
    const classes = m[1]
    const block = m[2]

    // ISO datetime: used for the date part only (time may use local convention)
    const dtMatch = block.match(/<time datetime="(\d{4}-\d{2}-\d{2})/)
    if (!dtMatch) continue
    const date = dtMatch[1]

    // Display time: "klo HH:MM"
    const timeMatch = block.match(/klo\s+(\d{1,2}:\d{2})/)
    const time = timeMatch ? timeMatch[1].padStart(5, '0') : '18:00'

    // Show title + URL
    const linkMatch = block.match(/<a href="(\/esitys\/[^"]+)">([^<]+)<\/a>/)
    if (!linkMatch) continue
    const url = `${KT_BASE}${linkMatch[1]}`
    const title = linkMatch[2].trim()

    // Stage/venue name
    const stageMatch = block.match(/field--name-field-location[\s\S]{0,200}?<div[^>]*>\s*([^<]{2,60})\s*<\/div>/)
    const stage = stageMatch
      ? stageMatch[1].replace(/\s+/g, ' ').trim()
      : 'Kansallisteatteri'

    const soldOut = classes.includes('availability-sold-out')

    const key = `${date}|${time}|${title}`
    if (seen.has(key)) continue
    seen.add(key)

    results.push({ date, time, title, url, stage, soldOut })
  }

  return results
}

/** Esityksen oma kuva sen sivulta (og:image, 1200×630). Kalenterisivulla ei
 *  ole kuvia, joten esitykset saivat kuvansa lainaamalla lippukaupan 222 px:n
 *  listakuvan samannimiseltä riviltä. Sivu haetaan kerran vuorokaudessa per
 *  esitys; virheessä kuva jää tyhjäksi ja lainaus toimii kuten ennen. */
async function haeEsityksenKuva(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, {
      next: { revalidate: 86400, tags: ['events'] },
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Helsinki-Tapahtumat/1.0)' },
      signal: AbortSignal.timeout(4000),
    })
    if (!res.ok) return null
    return parseOgKuva(await res.text())
  } catch {
    return null
  }
}

function stageAddress(stage: string): string {
  if (stage.toLowerCase().includes('suuri')) return 'Läntinen Teatterikuja 1'
  if (stage.toLowerCase().includes('pieni')) return 'Läntinen Teatterikuja 1'
  if (stage.toLowerCase().includes('willensauna')) return 'Läntinen Teatterikuja 1'
  if (stage.toLowerCase().includes('lavaklubi')) return 'Läntinen Teatterikuja 1'
  return ''
}

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl
  const start = searchParams.get('start') || new Date().toISOString().split('T')[0]
  const end = searchParams.get('end') || start
  const keyword = searchParams.get('keyword')?.toLowerCase() || ''

  try {
    const shows = await scrapeKansallisteatteri()

    const startTs = new Date(start).getTime()
    const endTs = new Date(end).getTime() + 24 * 60 * 60 * 1000

    const valilla = shows.filter((s) => {
      const ts = new Date(`${s.date}T${s.time}:00`).getTime()
      return ts >= startTs && ts <= endTs
    })
    // Kuvat vain välin esityksille (10 päivän palassa noin kymmenen eri sivua).
    const sivut = [...new Set(valilla.map((s) => s.url))]
    const kuvat = new Map(await Promise.all(sivut.map(async (u) => [u, await haeEsityksenKuva(u)] as const)))

    let events: Event[] = valilla
      .map((s): Event => ({
        // Tunniste päivästä, kellonajasta ja esityksen osoitteesta. Aiempi
        // `…-${i}` oli järjestysnumero HAETUN VÄLIN sisällä, joten saman
        // näytöksen tunniste vaihtui sen mukaan, mistä päivästä haku alkoi:
        // suosikki ja jaettu linkki osoittivat toisella kerralla eri näytökseen.
        id: `theatre-kt-${s.date}-${s.time.replace(':', '')}-${s.url.split('/').pop()!.replace(/[^a-z0-9-]/gi, '').slice(0, 60)}`,
        title: s.title,
        shortDescription: `Kansallisteatteri${s.stage ? ' · ' + s.stage : ''}`,
        description: s.soldOut ? 'Tämä esitys on loppuunmyyty.' : '',
        soldOut: s.soldOut || undefined,
        startTime: `${s.date}T${s.time}:00`,
        endTime: null,
        location: {
          name: s.stage || 'Kansallisteatteri',
          streetAddress: stageAddress(s.stage),
          city: 'Helsinki',
        },
        image: kuvat.get(s.url) ?? null,
        isFree: false,
        price: null,
        ticketUrl: s.url,
        infoUrl: s.url,
        categories: ['Teatteri', 'Kulttuuri'],
        source: 'linked-events',
      }))

    if (keyword) {
      events = events.filter(
        (e) =>
          e.title.toLowerCase().includes(keyword) ||
          e.location?.name?.toLowerCase().includes(keyword)
      )
    }

    return NextResponse.json({ events })
  } catch (err) {
    console.error('Theatre error:', err)
    return NextResponse.json({ events: [] })
  }
}
