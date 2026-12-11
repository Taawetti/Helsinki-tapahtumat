import type { Metadata } from 'next'
import SivunOtsikko from '@/components/SivunOtsikko'
import Listaosio from '@/components/Listaosio'
import { cache } from 'react'
import { paivavaliLyhyt, vilkkaimmatPaikat, luettelo } from '@/lib/seo-intro'
import { httpsKuva, tuntematonAika } from '@/lib/utils'
import { curateForLanding } from '@/lib/seo-curation'
import Link from 'next/link'
import HomeShell from '@/components/HomeShell'
import { helsinkiDateOf, helsinkiToday } from '@/lib/helsinki-time'
import { fetchLinkedEventsAll, LE_MAX_PAGE_SIZE } from '@/lib/linked-events'
import { jsonLdHtml } from '@/lib/json-ld'
import { hintaTeksti } from '@/lib/hinta-teksti'
import RivinLinkki from '@/components/RivinLinkki'
import { PERUTTU_REGEX } from '@/lib/picks'
import { haeIkkunanKooste, haePaivanKooste, paivienRivit, sivunNostot, type SivunRivi } from '@/lib/sivun-kooste'

export const revalidate = 3600

const BASE = process.env.NEXT_PUBLIC_SITE_URL || 'https://mitatanaan.fi'

const DESC = 'Helsingin viikonlopun tapahtumat: perjantain, lauantain ja sunnuntain keikat, klubit, festivaalit ja menovinkit — koko viikonlopun ohjelma yhdessä paikassa.'

const OG_TITLE = "Tapahtumat Helsinki viikonloppu – perjantai, lauantai, sunnuntai"

/** Viikonlopun luvut yhdestä listasta: yhteensä, per päivä ja ilmaiset. */
function viikonlopunLuvut(events: PageEvent[], fri: string, sun: string) {
  const la = new Date(Date.parse(`${fri}T12:00:00Z`) + 86400000).toISOString().slice(0, 10)
  const paivana = (d: string) => events.filter((e) => helsinkiDateOf(e.startTime) === d).length
  return { yhteensa: events.length, pe: paivana(fri), la: paivana(la), su: paivana(sun), ilmaisia: events.filter((e) => e.isFree).length }
}

// ELÄVÄ OTSIKKO JA KUVAUS (SEO-suunnitelma 2, 4.11.2026): viikonlopun
// päivämäärät otsikossa ja oikeat luvut kuvauksessa kertovat hakijalle heti,
// että sivu vastaa juuri tämän viikonlopun kysymykseen. Luvut tulevat samasta
// listasta jonka sivu näyttää (React cache → yksi haku per pyyntö); tyhjällä
// listalla palataan pysyvään tekstiin.
export async function generateMetadata(): Promise<Metadata> {
  const events = await fetchWeekend()
  const { fri, sun } = getWeekendRange()
  const vali = paivavaliLyhyt(fri, sun)
  const l = viikonlopunLuvut(events, fri, sun)
  const title = events.length > 0
    ? `Tapahtumat Helsinki viikonloppu ${vali} – pe, la ja su`
    : 'Tapahtumat Helsinki viikonloppu – perjantai, lauantai ja sunnuntai'
  const description = events.length > 0
    ? `Viikonloppuna ${vali} Helsingissä on ${l.yhteensa} tapahtumaa (pe ${l.pe}, la ${l.la}, su ${l.su}), joista ${l.ilmaisia} ilmaista: keikat, klubit, festivaalit ja menovinkit yhdessä paikassa.`
    : DESC
  return {
    title: { absolute: title },
    description,
    alternates: {
      canonical: `${BASE}/tapahtumat/viikonloppu`,
      languages: {
        fi: `${BASE}/tapahtumat/viikonloppu`,
        en: `${BASE}/en/events-this-weekend`,
        'x-default': `${BASE}/tapahtumat/viikonloppu`,
      },
    },
    openGraph: {
      // Jakokuva. Ilman tätä sivu peri juurilayoutin openGraphin EI lainkaan
      // (sivun oma openGraph korvaa sen kokonaan), joten jaettu linkki näkyi
      // WhatsAppissa ja Facebookissa pelkkänä tekstirivinä ilman kuvaa.
      images: [{ url: `/api/og?brand=HELSINKI%20TAPAHTUMAT&title=${encodeURIComponent(OG_TITLE)}`, width: 1200, height: 630 }],
      title: 'Tapahtumat Helsinki viikonloppu',
      description,
      locale: 'fi_FI',
      type: 'website',
      url: `${BASE}/tapahtumat/viikonloppu`,
    },
  }
}

interface LEEvent {
  id: string
  name: { fi?: string; en?: string; sv?: string }
  start_time: string
  images?: { url: string }[]
  location?: { name?: { fi?: string; en?: string } }
  offers?: { is_free: boolean; price?: { fi?: string }; info_url?: { fi?: string; en?: string } }[]
  info_url?: { fi?: string; en?: string }
}

// href/ulkoinen: koosteen rivillä (lib/sivun-kooste) linkin kohde on valmiina;
// kalenterihaun rivillä (varapolku) ne puuttuvat ja rivi vie omalle sivulleen.
interface PageEvent {
  id: string; title: string; startTime: string; venue: string
  isFree: boolean; price: string | null; image: string | null
  href?: string | null; ulkoinen?: string | null
  categories?: string[]; vibes?: string[]
}

function normalize(raw: LEEvent): PageEvent {
  const offer = raw.offers?.[0]
  return {
    id: raw.id,
    title: raw.name?.fi || raw.name?.en || raw.name?.sv || 'Tapahtuma',
    startTime: raw.start_time,
    venue: raw.location?.name?.fi || raw.location?.name?.en || '',
    isFree: offer?.is_free ?? false,
    price: offer?.is_free ? null : hintaTeksti(offer?.price?.fi),
    image: httpsKuva(raw.images?.[0]?.url),
  }
}

function getWeekendRange(): { fri: string; sun: string; label: string } {
  // Perjantai–sunnuntai HELSINGIN kalenterissa. Tässä oli kovakoodattu +3 h,
  // joka on oikea vain kesäaikana — talvella (EET, +2) viikonpäivä laskettiin
  // klo 22–23 UTC väärästä päivästä, joten koko viikonloppuikkuna siirtyi
  // vuorokaudella. Keskipäiväankkuri UTC:ssa vastaa Helsingin kalenteripäivää
  // ympäri vuoden, ja ±vuorokausilaskenta keskipäivästä ei ylitä päivärajaa.
  const anchor = new Date(`${helsinkiToday()}T12:00:00Z`)
  const day = anchor.getUTCDay() // 0=Sun, 1=Mon ... 5=Fri, 6=Sat
  // Fri(5)→0, Sat(6)→-1 (fri was yesterday), Sun(0)→-2, Mon(1)→4, Tue(2)→3, Wed(3)→2, Thu(4)→1
  const daysToFri = day === 5 ? 0 : day === 6 ? -1 : day === 0 ? -2 : 5 - day
  const fri = new Date(anchor.getTime() + daysToFri * 86400000)
  const sun = new Date(fri.getTime() + 2 * 86400000)
  const fmt = (d: Date) => d.toISOString().slice(0, 10)
  const friLabel = fri.toLocaleDateString('fi-FI', { day: 'numeric', month: 'long', timeZone: 'UTC' })
  const sunLabel = sun.toLocaleDateString('fi-FI', { day: 'numeric', month: 'long', timeZone: 'UTC' })
  return { fri: fmt(fri), sun: fmt(sun), label: `${friLabel} – ${sunLabel}` }
}

function formatDate(iso: string): string {
  // Ajaton rivi (lippukaupan päivätarkkuus, 00.00-merkki): pelkkä päivä.
  if (tuntematonAika(iso)) {
    return new Date(iso).toLocaleDateString('fi-FI', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/Helsinki' })
  }
  return new Date(iso).toLocaleDateString('fi-FI', {
    weekday: 'short', day: 'numeric', month: 'short',
    hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Helsinki',
  })
}

/** Montako riviä yhden päivän listaan piirretään. Koosteessa on viikonlopulle
 *  noin 470 tapahtumaa (kalenterissa 323), ja jokainen rivi on HTML:ssä
 *  kahdesti (merkintä + React-data). Mitattu 11.12.2026 hidastetulla
 *  puhelimella: kaikilla riveillä sivu tuli käyttövalmiiksi 0,85 s myöhemmin
 *  kuin ennen. Luvut tekstissä ovat silti päivän kaikki tapahtumat. */
const PAIVAN_RIVEJA = 80

function lauantai(fri: string): string {
  return new Date(Date.parse(`${fri}T12:00:00Z`) + 86400000).toISOString().slice(0, 10)
}

// SAMA DATA KUIN SOVELLUKSESSA (lib/sivun-kooste, 11.12.2026). Lauantai ja
// sunnuntai tulevat viikonloppuikkunan koosteesta, jonka sovellusnäkymän
// siemen on jo hakenut. Perjantai ei kuulu sovelluksen viikonloppuikkunaan
// (la–su), joten se luetaan päivän omasta lämmitetystä ikkunasta. Kun
// perjantai on jo mennyt (la ja su), sille ei ole koostetta: perjantain rivit
// tulevat silloin kalenterihausta. Koko kalenterihaku on myös varapolku, jos
// kooste ei vastaa.
// React cache: generateMetadata ja sivu jakavat yhden haun per pyyntö.
const fetchWeekend = cache(async (): Promise<PageEvent[]> => {
  const { fri, sun } = getWeekendRange()
  const [viikonloppu, perjantai] = await Promise.all([haeIkkunanKooste('weekend'), haePaivanKooste(fri)])
  if (viikonloppu) {
    const rivit: PageEvent[] = paivienRivit([...(perjantai ?? []), ...viikonloppu], [fri, lauantai(fri), sun])
    if (!perjantai) {
      const mukana = new Set(rivit.map((r) => r.id))
      rivit.push(...(await haeKalenterista()).filter((e) => helsinkiDateOf(e.startTime) === fri && !mukana.has(e.id)))
    }
    if (rivit.length > 0) return curateForLanding(rivit)
  }
  return haeKalenterista()
})

// Viikonlopun nostot esittelylauseeseen: samat kortit kuin sovellusnäkymän kärjessä.
const haeNostot = cache(async (): Promise<SivunRivi[]> => {
  const kooste = await haeIkkunanKooste('weekend')
  return kooste ? sivunNostot(kooste, Date.now()) : []
})

/** Kaupungin tapahtumakalenterin oma haku (pe–su): varapolku ja menneen perjantain lähde. */
const haeKalenterista = cache(async (): Promise<PageEvent[]> => {
  const { fri, sun } = getWeekendRange()
  try {
    // Descending sort + date filter: LinkedEvents `start=` also matches
    // months-old ongoing exhibitions, which ascending order would put first —
    // eating the whole page and hiding the weekend's real events.
    //
    // SIVUMÄÄRÄ EI OLE ENÄÄ KOVAKOODATTU. Tässä haettiin ennen kiinteästi
    // sivut 1–3 kommentin perusteluna "viikonlopussa on 125–250 alkua". Arvaus
    // osui juuri ja juuri: mitattu 29.8.2026 viikonloppu = 257 alkavaa, eli
    // 300 rivin katosta jäi 43 rivin marginaali. Vilkkaampi viikonloppu olisi
    // katkennut hiljaa, ja koska järjestys on laskeva, katkaisu olisi osunut
    // PERJANTAIHIN — mitattu: pelkkä sivu 1 näyttää perjantailta 4 tapahtumaa
    // 161:stä. Nyt sivumäärä luetaan API:n omasta osumaluvusta.
    //
    // Sivutusapuri lukee myös jokaisen vastauksen RUNGON saman lupauksen
    // sisällä. Tässä rungot luettiin vasta Promise.allSettledin jälkeen —
    // sama ajoitusansa joka kaatoi 44/45 lähdettä /api/events-reitillä.
    const { rows } = await fetchLinkedEventsAll<LEEvent>(
      (page) =>
        `https://api.hel.fi/linkedevents/v1/event/?${new URLSearchParams({
          format: 'json', start: fri, end: sun, division: 'helsinki', language: 'fi',
          page: String(page), page_size: String(LE_MAX_PAGE_SIZE),
          sort: '-start_time', include: 'location',
        })}`,
      () => ({ next: { revalidate: 3600 }, signal: AbortSignal.timeout(10000) }),
    )

    const events: PageEvent[] = []
    const seen = new Set<string>()
    for (const raw of rows) {
      if (seen.has(raw.id)) continue
      seen.add(raw.id)
      const e = normalize(raw)
      // Helsinki calendar date — LE emits UTC, so a Friday 00:30 event's ISO
      // prefix would point at Thursday
      const d = helsinkiDateOf(e.startTime)
      if (d >= fri && d <= sun) events.push(e)
    }
    // Kuratoitu järjestys: kiinnostavimmat ensin, kohderyhmän ulkopuoliset
    // (seniori, vauva, lapsi, neulonta) pohjalle. MITÄÄN EI POISTETA — sama
    // määrä kuin ennen. Ks. lib/seo-curation.ts.
    return curateForLanding(events)
  } catch {
    return []
  }
})

export default async function ViikonloppuPage() {
  const events = await fetchWeekend()
  const nostot = await haeNostot()
  // Rakenteiseen listaan vain rivit, joilla on oma sivu tällä sivustolla, eikä
  // peruttuja: lista ilmoittaa tapahtumat toteutuviksi (EventScheduled).
  const omat = events.filter((e) => e.href !== null && !PERUTTU_REGEX.test(e.title))
  const { label, fri, sun } = getWeekendRange()
  const luvut = viikonlopunLuvut(events, fri, sun)
  const paikat = vilkkaimmatPaikat(events)
  // FAQ samoilla elävillä luvuilla kuin tanaan- ja ilmaiset-sivuilla.
  const faqLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: [
      { '@type': 'Question', name: 'Mitä Helsingissä tapahtuu viikonloppuna?', acceptedAnswer: { '@type': 'Answer', text: `Viikonloppuna ${paivavaliLyhyt(fri, sun)} Helsingissä on ${luvut.yhteensa} tapahtumaa: perjantaina ${luvut.pe}, lauantaina ${luvut.la} ja sunnuntaina ${luvut.su}. Tarjolla on keikkoja, klubeja, festivaaleja, markkinoita, urheilua ja perhetapahtumia. Katso koko lista mitatanaan.fi/tapahtumat/viikonloppu.` } },
      { '@type': 'Question', name: 'Onko Helsingissä ilmaisia tapahtumia viikonloppuna?', acceptedAnswer: { '@type': 'Answer', text: `Tänä viikonloppuna ilmaisia tapahtumia on ${luvut.ilmaisia}. Kaikki viikon ilmaiset tapahtumat on koottu sivulle mitatanaan.fi/tapahtumat/ilmaiset.` } },
      { '@type': 'Question', name: 'Mistä löydän kaikki viikonlopun tapahtumat Helsingissä?', acceptedAnswer: { '@type': 'Answer', text: 'Mitatanaan.fi kokoaa viikonlopun tapahtumat automaattisesti yli 40 lähteestä ja päivittää listan tunnin välein. Jokaiselta tapahtumalta pääsee suoraan lippuihin tai järjestäjän sivulle.' } },
    ],
  }

  const eventListLd = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'Tapahtumat Helsinki viikonloppu',
    url: `${BASE}/tapahtumat/viikonloppu`,
    numberOfItems: events.length,
    itemListElement: omat.slice(0, 20).map((e, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      item: {
        '@type': 'Event',
        name: e.title,
        startDate: e.startTime,
        eventStatus: 'https://schema.org/EventScheduled',
        eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
        location: { '@type': 'Place', name: e.venue || 'Helsinki', address: { '@type': 'PostalAddress', addressLocality: 'Helsinki', addressCountry: 'FI' } },
        url: `${BASE}/e/${encodeURIComponent(e.id)}`,
      },
    })),
  }

  // Group by date
  const byDate: Record<string, PageEvent[]> = {}
  for (const e of events) {
    // Helsingin kalenteripäivä, sama kuin päiväkohtaisissa luvuissa: UTC-etuliite
    // veisi lauantain aamuyön klubi-illan perjantain listaan.
    const d = helsinkiDateOf(e.startTime)
    if (!byDate[d]) byDate[d] = []
    byDate[d].push(e)
  }

  const dayNames: Record<string, string> = { [fri]: 'Perjantai', [new Date(new Date(fri).getTime() + 86400000).toISOString().slice(0, 10)]: 'Lauantai', [sun]: 'Sunnuntai' }

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdHtml(eventListLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdHtml(faqLd) }} />
      {/* Sovellusnäkymä valmiiksi tämän sivun suodattimella — sama tila kuin
          jos käyttäjä säätäisi sen itse etusivulla. Sivun oma sisältö jää
          alle: se on tämän sivun hakukonearvo, eikä sitä saa menettää. */}
      <HomeShell initialDateFilter="weekend" />

      <section className="max-w-2xl mx-auto px-4 pb-10 pt-2">

          <div className="mb-8">
            <SivunOtsikko>Tapahtumat Helsingissä viikonloppuna</SivunOtsikko>
            <p className="text-gray-400 mb-4">{label}</p>

            <div className="text-sm text-gray-400 leading-relaxed space-y-3">
              {/* Vastaus hakijan kysymykseen heti ja konkreettisesti: päivät,
                  määrä per päivä, ilmaiset ja vilkkaimmat paikat — samasta
                  listasta jonka sivu näyttää (lib/seo-intro). */}
              {events.length > 0 ? (
                <p>
                  <strong>Viikonloppuna {paivavaliLyhyt(fri, sun)} Helsingissä on {luvut.yhteensa} tapahtumaa</strong>: perjantaina {luvut.pe}, lauantaina {luvut.la} ja sunnuntaina {luvut.su}.
                  {' '}Ilmaisia niistä on {luvut.ilmaisia}.
                  {nostot.length > 0 && <> Viikonlopun nostot: {luettelo(nostot.map((n) => (n.venue ? `${n.title} (${n.venue})` : n.title)))}.</>}
                  {paikat.length > 0 && <> Vilkkaimmat paikat: {luettelo(paikat)}.</>}
                  {' '}Lista päivittyy automaattisesti, ja jokaiselta tapahtumalta pääset suoraan lippuihin tai järjestäjän sivulle.
                </p>
              ) : (
                <p>
                  Helsingin <strong>viikonlopun tapahtumatarjonta</strong> on Suomen monipuolisinta.
                  Perjantai-illasta sunnuntai-iltapäivään kaupungissa on käynnissä satoja tapahtumia —
                  keikkoja, festivaaleja, markkinoita, urheiluotteluita, museonäyttelyjä ja ravintolatapahtumia.
                </p>
              )}
              <p>
                Perjantai-ilta on perinteisesti keikkojen ja klubien aikaa: Tavastia, Circus Helsinki,
                Korjaamo ja G Livelab täyttyvät esiintyjistä. Lauantaisin kaupungissa on eniten
                kaikenikäisille sopivaa ohjelmaa — puistoissa, toreilla ja kulttuuritaloissa.
                Sunnuntaisin monet museot ja näyttelyt ovat auki edullisesti tai ilmaiseksi.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 mb-8">
            {[
              { href: '/tapahtumat/tanaan', label: '📅 Tänään' },
              { href: '/tapahtumat/ilmaiset', label: '🆓 Ilmaiset' },
              { href: '/tapahtumat/keikka', label: '🎸 Keikka' },
              { href: '/tapahtumat/yoelama', label: '🌙 Yöelämä' },
              { href: '/tapahtumat/urheilu', label: '⚽ Urheilu' },
            ].map(l => (
              <Link key={l.href} href={l.href}
                className="text-sm bg-gray-800 hover:bg-gray-700 text-gray-300 px-3 py-1.5 rounded-full transition-colors">
                {l.label}
              </Link>
            ))}
          </div>

          {events.length === 0 ? (
            <p className="text-gray-500 text-center py-16">Ei tapahtumia löydetty viikonlopulle.</p>
          ) : (
            <div>
              {Object.entries(byDate).sort(([a], [b]) => a.localeCompare(b)).map(([date, dayEvents]) => (
                <Listaosio key={date} otsikko={<>{dayNames[date] || date} {new Date(date).toLocaleDateString('fi-FI', { day: 'numeric', month: 'long', timeZone: 'UTC' })}</>} lisa={`${dayEvents.length} tapahtumaa`}>
                  <ul className="space-y-2">
                    {dayEvents.slice(0, PAIVAN_RIVEJA).map(e => (
                      <li key={e.id}>
                        <RivinLinkki rivi={e}
                          className="flex items-start gap-3 bg-gray-900 hover:bg-gray-800 rounded-xl p-4 transition-colors group">
                          {e.image && <img src={e.image} alt="" width={56} height={56} loading="lazy" decoding="async" className="w-14 h-14 object-cover rounded-lg flex-shrink-0" />}
                          <div className="flex-1 min-w-0">
                            <h3 className="font-semibold text-white group-hover:text-blue-300 transition-colors line-clamp-2 leading-snug">
                              {e.title}
                            </h3>
                            <p className="text-sm text-gray-400 mt-0.5">
                              {formatDate(e.startTime)}
                              {e.venue && <span className="text-gray-500"> · {e.venue}</span>}
                            </p>
                          </div>
                          <div className="flex-shrink-0 self-center">
                            {e.isFree ? <span className="text-green-400 text-xs font-medium">Ilmainen</span>
                              : e.price ? <span className="text-gray-400 text-xs">{e.price}</span> : null}
                          </div>
                        </RivinLinkki>
                      </li>
                    ))}
                  </ul>
                  {dayEvents.length > PAIVAN_RIVEJA && (
                    <p className="mt-3 px-1 text-[12px] text-white/35">
                      Listassa on {PAIVAN_RIVEJA} ensimmäistä. Kaikki {dayEvents.length} näkyvät sovellusnäkymässä sivun yläosassa.
                    </p>
                  )}
                </Listaosio>
              ))}
            </div>
          )}

          <div className="mt-10 pt-6 border-t border-gray-800">
            <Link href="/" className="text-gray-500 hover:text-gray-300 text-sm">← Avaa sovellus</Link>
          </div>
      </section>
    </>
  )
}
