import { NextRequest, NextResponse } from 'next/server'
import { Event } from '@/lib/types'
import { PAST_DAYS_SAME_YEAR, FUTURE_DAYS_SAME_YEAR } from '@/lib/finnish-date'
import { scrapeMeta } from '@/lib/scrape-meta'
import { helsinkiISO } from '@/lib/helsinki-time'
import { parseTavastiaAikataulut, tavastianAlku } from '@/lib/tavastia-parse'

interface VenueEvent {
  url: string
  date: string
  slug: string
  id: string
  title: string
  image: string | null
  city: string
  address: string
  venueName: string
  price: string | null
  /** Lähde sanoo itse, että tapahtuma on ilmainen ("vapaa pääsy", hinta 0).
   *  Puuttuva hinta EI ole ilmainen: ks. toEvent. */
  ilmainen?: boolean
  /** Lähteen kertoma alkamisaika "HH:MM". Puuttuu → klo 19 arviona. */
  klo?: string
  /** klo on ovien aukeaminen, ei esityksen alku (toisen lähteen oikea aika voittaa). */
  kloArvio?: boolean
  /** Infokortin teksti ("Ovet klo 19.00. Esitys alkaa klo 20.30."). */
  kuvaus?: string
}

// ── Tavastia & Semifinal (same site, different URL) ──────────────────────────

async function scrapeTavastiaLike(pageUrl: string, venueName: string, address: string): Promise<VenueEvent[]> {
  const res = await fetch(pageUrl, {
    next: { revalidate: 3600, tags: ['events'] },
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Helsinki-Tapahtumat/1.0)' },
    signal: AbortSignal.timeout(8000),
  })
  if (!res.ok) throw new Error('HTTP ' + res.status)

  const html = await res.text()
  const daysectionMatch = html.match(/id="block-tiketti-daylist"[\s\S]*/)
  const section = daysectionMatch ? daysectionMatch[0] : html

  const blockPattern = /<a href="(https:\/\/tavastiaklubi\.fi\/events\/(\d{4}-\d{2}-\d{2})\/([^/]+)\/(\d+)\/?)"[^>]*class="item"[\s\S]*?<\/a>/g

  // Kellonajat ovat sivun toisessa listassa (lib/tavastia-parse).
  const aikataulut = parseTavastiaAikataulut(html)

  const results: VenueEvent[] = []
  const seen = new Set<string>()
  let match: RegExpExecArray | null

  while ((match = blockPattern.exec(section)) !== null) {
    const [block, url, date, slug, eid] = match
    if (seen.has(eid)) continue
    seen.add(eid)
    const alku = tavastianAlku(aikataulut.get(eid))

    const titleMatch = block.match(/<div class="title">\s*([\s\S]*?)\s*<\/div>/)
    const title = titleMatch ? titleMatch[1].replace(/<[^>]+>/g, '').trim() : ''
    if (!title) continue

    const priceMatch = block.match(/(\d+)\s*€/)
    const price = priceMatch ? `${priceMatch[1]} €` : null
    const ilmainen = !priceMatch && VAPAA_PAASY.test(block.replace(/<[^>]+>/g, ' '))

    results.push({
      url,
      date,
      slug,
      id: eid,
      title,
      image: `https://www.tiketti.fi/kuvat/EV${eid}_7_768x470.jpg`,
      city: 'Helsinki',
      address,
      venueName,
      price,
      ilmainen,
      klo: alku.klo,
      kloArvio: alku.arvio,
      kuvaus: alku.kuvaus,
    })
  }
  return results
}

// ── Kuudes Linja ─────────────────────────────────────────────────────────────

function parseFinnishDate(pvm: string): string {
  const m = pvm.match(/(\d{1,2})\.(\d{1,2})\./)
  if (!m) return new Date().toISOString().split('T')[0]
  const day = parseInt(m[1])
  const month = parseInt(m[2])
  const today = new Date()
  let year = today.getFullYear()
  // Vuoden päättely 60/183-säännöllä (jaetut vakiot lib/finnish-date.ts):
  // äskeiset tapahtumat pysyvät kuluvalla vuodella, yli ~puoli vuotta
  // tulevat tulkitaan edellisen vuoden lopuksi.
  const msDay = 86400000
  const candMs = Date.UTC(year, month - 1, day)
  const todayMs = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())
  if (candMs > todayMs + FUTURE_DAYS_SAME_YEAR * msDay) year--
  else if (todayMs - candMs > PAST_DAYS_SAME_YEAR * msDay) year++
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

async function scrapeKuudesLinja(): Promise<VenueEvent[]> {
  const res = await fetch('https://kuudeslinja.com', {
    next: { revalidate: 3600, tags: ['events'] },
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Helsinki-Tapahtumat/1.0)' },
    signal: AbortSignal.timeout(8000),
  })
  if (!res.ok) throw new Error('HTTP ' + res.status)

  const html = await res.text()
  const articles = html.match(/<article class="event">([\s\S]*?)<\/article>/g) ?? []

  return articles.map((block, i): VenueEvent | null => {
    const pvmMatch = block.match(/class="pvm">([\s\S]*?)</)
    const titleMatch = block.match(/class="title">([\s\S]*?)</)
    const ticketMatch = block.match(/href="(https:\/\/[^"]*tiketti[^"]+)"/)
    const infoMatch = block.match(/class="info">([\s\S]*?)<\/div>/)

    const rawDate = pvmMatch?.[1]?.trim() ?? ''
    const title = titleMatch?.[1]?.trim() ?? ''
    if (!title || !rawDate) return null

    const date = parseFinnishDate(rawDate)
    const priceMatch = infoMatch?.[1]?.match(/(\d+)\s*€/)

    return {
      url: 'https://kuudeslinja.com',
      date,
      slug: `kuudeslinja-${i}`,
      id: `kl-${date}-${i}`,
      title,
      image: null,
      city: 'Helsinki',
      address: 'Hämeentie 13',
      venueName: 'Kuudes Linja',
      price: priceMatch ? `${priceMatch[1]} €` : null,
      ilmainen: !priceMatch && VAPAA_PAASY.test(infoMatch?.[1] ?? ''),
    }
  }).filter((e): e is VenueEvent => e !== null)
}

// ── Bar Loose ─────────────────────────────────────────────────────────────────

interface BarLooseEvent {
  id: number
  title: string
  start_date: string
  url: string
  image?: { url?: string }
  cost?: string
  description?: string
}

async function scrapeBarLoose(): Promise<VenueEvent[]> {
  const today = new Date().toISOString().split('T')[0]
  const res = await fetch(
    `https://barloose.com/wp-json/tribe/events/v1/events?per_page=50&start_date=${today}`,
    { next: { revalidate: 3600, tags: ['events'] }, signal: AbortSignal.timeout(8000) }
  )
  if (!res.ok) throw new Error('HTTP ' + res.status)

  const data = await res.json()
  const events: BarLooseEvent[] = data.events ?? []

  return events.map((e): VenueEvent => {
    const dt = new Date(e.start_date)
    const date = e.start_date.slice(0, 10)
    return {
      url: e.url,
      date,
      slug: `barloose-${e.id}`,
      id: String(e.id),
      title: e.title.replace(/&amp;/g, '&').replace(/&#8217;/g, "'").replace(/&#8220;/g, '"').replace(/&#8221;/g, '"'),
      image: e.image?.url ?? null,
      city: 'Helsinki',
      address: 'Fredrikinkatu 34',
      venueName: 'Bar Loose',
      price: e.cost && e.cost !== '0' ? e.cost : null,
      ilmainen: e.cost === '0' || VAPAA_PAASY.test(e.cost ?? ''),
    }
  })
}

// ── Ääniwalli ─────────────────────────────────────────────────────────────────

async function scrapeAaniwalli(): Promise<VenueEvent[]> {
  const res = await fetch('https://aaniwalli.fi/', {
    next: { revalidate: 3600, tags: ['events'] },
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Helsinki-Tapahtumat/1.0)' },
    signal: AbortSignal.timeout(8000),
  })
  if (!res.ok) throw new Error('HTTP ' + res.status)

  const html = await res.text()

  // Match event anchors: <a href="/events/YYYY-MM-DD-slug">...</a>
  const eventPattern = /<a\s+href="(\/events\/(\d{4}-\d{2}-\d{2})[^"]*)"[^>]*>([\s\S]*?)<\/a>/g
  const results: VenueEvent[] = []
  const seen = new Set<string>()
  let m: RegExpExecArray | null

  while ((m = eventPattern.exec(html)) !== null) {
    const [block, href, date, inner] = m
    if (seen.has(href)) continue
    seen.add(href)

    const titleMatch = inner.match(/<h3[^>]*>([\s\S]*?)<\/h3>/)
    const title = titleMatch?.[1]?.replace(/<[^>]+>/g, '').trim()
    if (!title) continue

    const imgMatch = inner.match(/<img[^>]+src="([^"]+)"/)
    const image = imgMatch?.[1] ? `https://aaniwalli.fi${imgMatch[1]}` : null

    // Adjacent "Osta liput" link immediately after this event block
    const after = html.slice(m.index + block.length, m.index + block.length + 400)
    const ticketMatch = after.match(/<a\s+href="([^"]+)"[^>]*>\s*Osta liput\s*<\/a>/)
    const ticketUrl = ticketMatch?.[1] ?? `https://aaniwalli.fi${href}`

    results.push({
      url: ticketUrl,
      date,
      slug: href.replace('/events/', ''),
      id: `aaniwalli-${href.replace('/events/', '')}`,
      title,
      image,
      city: 'Helsinki',
      address: '',
      venueName: 'Ääniwalli',
      price: null,
    })
  }
  return results
}

/** Lähteen oma ilmaismerkintä hintatekstissä. */
const VAPAA_PAASY = /vapaa\s*pääsy|ilmainen|ilmaiseksi|free\s*(?:entry|entrance|admission)|(?<![a-zåäö])free(?![a-zåäö])/i

// ── Shared toEvent ─────────────────────────────────────────────────────────────

function toEvent(v: VenueEvent): Event {
  const [h, min] = (v.klo ?? '19:00').split(':').map(Number)
  return {
    id: `venue-${v.venueName.toLowerCase().replace(/\s/g, '-')}-${v.id}`,
    title: v.title,
    shortDescription: `${v.venueName} — ${v.city}`,
    description: v.kuvaus ?? '',
    // Tavastia ja Semifinal kertovat ovien ja usein esityksen ajan
    // (lib/tavastia-parse); muilta paikoilta skrapataan vain PÄIVÄ, ja klo 19
    // on ovien avautumisen konventio. startTimeApprox = aika ei ole esityksen
    // alku: jos sama keikka tulee toisesta lähteestä oikealla kellonajalla,
    // se voittaa. helsinkiISO hoitaa kesä/talviajan (kiinteä +03:00 oli
    // tunnin väärässä loka–maaliskuussa).
    startTime: helsinkiISO(Number(v.date.slice(0, 4)), Number(v.date.slice(5, 7)), Number(v.date.slice(8, 10)), h, min),
    startTimeApprox: v.klo ? v.kloArvio !== false : true,
    endTime: null,
    location: {
      name: v.venueName,
      streetAddress: v.address,
      city: v.city,
    },
    image: v.image,
    // ILMAINEN vain, kun lähde sanoo sen. Aiemmin puuttuva hinta tulkittiin
    // ilmaiseksi: Tavastian loppuunmyyty Käärijä (hintaa ei enää näy) ja kaikki
    // Ääniwallin keikat (hintaa ei skrapata) näkyivät merkinnällä "Ilmainen" ja
    // Ilmaiset-listassa (todettu 9.12.2026).
    isFree: v.ilmainen === true || (!!v.price && VAPAA_PAASY.test(v.price)),
    price: v.price,
    ticketUrl: v.url,
    infoUrl: v.url,
    categories: ['Musiikki', 'Keikka'],
    source: 'linked-events',
  }
}

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl
  const start = searchParams.get('start') || new Date().toISOString().split('T')[0]
  const end = searchParams.get('end') || start
  const keyword = searchParams.get('keyword')?.toLowerCase() || ''

  const [tavastiaRes, semifinalRes, kuudesLinjaRes, barLooseRes, aaniwalliRes] = await Promise.allSettled([
    scrapeTavastiaLike('https://tavastiaklubi.fi/', 'Tavastia', 'Urho Kekkosen katu 4-6'),
    scrapeTavastiaLike('https://tavastiaklubi.fi/semifinal/', 'Semifinal', 'Urho Kekkosen katu 4-6'),
    scrapeKuudesLinja(),
    scrapeBarLoose(),
    scrapeAaniwalli(),
  ])

  const startTs = new Date(start).getTime()
  const endTs = new Date(end).getTime() + 24 * 60 * 60 * 1000

  const results = [tavastiaRes, semifinalRes, kuudesLinjaRes, barLooseRes, aaniwalliRes]
  const scraperNames = ['Tavastia', 'Semifinal', 'Kuudes Linja', 'Bar Loose', 'Ääniwalli']

  const allRaw = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
  // Kovat virheet eivät enää muutu hiljaiseksi []:ksi — ne näkyvät meta.scrapeErrorissa
  const failed = results
    .map((r, i) => (r.status === 'rejected' ? `${scraperNames[i]}: ${r.reason}` : null))
    .filter((s): s is string => s !== null)
  const scrapeError = failed.length > 0 ? failed.join('; ') : null

  const events = allRaw
    .map(toEvent)
    .filter((e) => {
      const ts = new Date(e.startTime).getTime()
      return ts >= startTs && ts <= endTs
    })

  return NextResponse.json({ events, ...scrapeMeta(allRaw.length, scrapeError) })
}
