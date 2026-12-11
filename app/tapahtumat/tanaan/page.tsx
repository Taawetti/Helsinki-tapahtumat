import type { Metadata } from 'next'
import SivunOtsikko from '@/components/SivunOtsikko'
import Listaosio from '@/components/Listaosio'
import { cache } from 'react'
import { paivaEssiivi, paivaLyhyt, vilkkaimmatPaikat, alkamisaikavali, luettelo, isoAlkukirjain } from '@/lib/seo-intro'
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
import { haeIkkunanKooste, paivienRivit, sivunNostot, type SivunRivi } from '@/lib/sivun-kooste'

export const revalidate = 900 // 15 min — today's events update frequently

const BASE = process.env.NEXT_PUBLIC_SITE_URL || 'https://mitatanaan.fi'

const DESC = 'Mitä tänään tapahtuu Helsingissä? Kaikki päivän keikat, klubit, näyttelyt ja perhetapahtumat yhdessä paikassa — päivitetty joka tunti 41 lähteestä.'

const OG_TITLE = "Tapahtumat Helsinki tänään – mitä tapahtuu nyt"

// ELÄVÄ OTSIKKO JA KUVAUS (SEO-suunnitelma 2, 4.11.2026): hakutuloksessa
// päivämäärä ja päivän oikeat luvut ("87 tapahtumaa, joista 23 ilmaista")
// kertovat hakijalle heti, että sivu vastaa juuri tämän päivän kysymykseen.
// Luvut tulevat samasta listasta jonka sivu näyttää (React cache → yksi haku
// per pyyntö). Jos haku epäonnistuu (tyhjä lista), palataan pysyvään
// tekstiin, jottei hakutulokseen jää "0 tapahtumaa".
// HAKIJAN SANAT (Search Console, 3 kk 11.12.2026): "helsinki tapahtumat tänään"
// 260 näyttöä sijalla 39, "helsinki tänään" 129, "keikat tänään helsinki" 69,
// "minne mennä tänään" 56, "helsinki tänään menot" 32, "mitä tehdä helsingissä
// tänään" 22. Mikään niistä ei esiintynyt sivulla. Siksi otsikossa "keikat ja
// menot" ja näkyvissä kysymyksissä minne mennä / mitä tehdä.
export async function generateMetadata(): Promise<Metadata> {
  const events = await fetchToday()
  const today = helsinkiToday()
  const ilmaisia = events.filter((e) => e.isFree).length
  const title = events.length > 0
    ? `Tapahtumat Helsinki tänään ${paivaLyhyt(today)} – keikat ja menot`
    : 'Tapahtumat Helsinki tänään – keikat ja menot'
  const description = events.length > 0
    ? `Minne mennä tänään? ${isoAlkukirjain(paivaEssiivi(today))} Helsingissä on ${events.length} tapahtumaa, joista ${ilmaisia} ilmaista: keikat, klubit, näyttelyt ja perhemenot. Päivittyy joka tunti.`
    : DESC
  return {
    title: { absolute: title },
    description,
    alternates: {
      canonical: `${BASE}/tapahtumat/tanaan`,
      languages: {
        fi: `${BASE}/tapahtumat/tanaan`,
        en: `${BASE}/en/events-today`,
        'x-default': `${BASE}/tapahtumat/tanaan`,
      },
    },
    openGraph: {
      // Jakokuva. Ilman tätä sivu peri juurilayoutin openGraphin EI lainkaan
      // (sivun oma openGraph korvaa sen kokonaan), joten jaettu linkki näkyi
      // WhatsAppissa ja Facebookissa pelkkänä tekstirivinä ilman kuvaa.
      images: [{ url: `/api/og?brand=HELSINKI%20TAPAHTUMAT&title=${encodeURIComponent(OG_TITLE)}`, width: 1200, height: 630 }],
      title: 'Tapahtumat Helsinki tänään',
      description,
      locale: 'fi_FI',
      type: 'website',
      url: `${BASE}/tapahtumat/tanaan`,
    },
  }
}

interface LEEvent {
  id: string
  name: { fi?: string; en?: string; sv?: string }
  start_time: string
  images?: { url: string }[]
  location?: {
    name?: { fi?: string; en?: string }
    street_address?: { fi?: string; en?: string }
  }
  offers?: { is_free: boolean; price?: { fi?: string }; info_url?: { fi?: string; en?: string } }[]
  info_url?: { fi?: string; en?: string }
}

// href/ulkoinen: koosteen rivillä (lib/sivun-kooste) linkin kohde on valmiina;
// kalenterihaun rivillä (varapolku) ne puuttuvat ja rivi vie omalle sivulleen.
interface PageEvent {
  id: string; title: string; startTime: string; venue: string
  isFree: boolean; price: string | null; image: string | null; ticketUrl: string | null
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
    ticketUrl: offer?.info_url?.fi || offer?.info_url?.en || raw.info_url?.fi || null,
  }
}

// Ajaton rivi (lippukaupan päivätarkkuus, 00.00-merkki): ei kellonaikaa.
function formatTime(iso: string): string {
  if (tuntematonAika(iso)) return ''
  return new Date(iso).toLocaleTimeString('fi-FI', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Helsinki' })
}

// React cache: generateMetadata ja sivu jakavat yhden haun per pyyntö.
const fetchToday = cache(async (): Promise<PageEvent[]> => {
  // Helsingin päivä kirjaston kautta. Tässä oli kovakoodattu +3 h, joka on
  // oikea vain kesäaikana (EEST): talvella (EET, +2) offset heitti päivän
  // väärin klo 22–24 UTC, eli "Tänään"-sivu näytti huomista.
  const today = helsinkiToday()

  // SAMA DATA KUIN SOVELLUKSESSA (lib/sivun-kooste, 11.12.2026): koko päivän
  // tapahtumat yhdistetystä koosteesta, jonka sovellusnäkymän siemen on jo
  // hakenut. Kalenterihaku alla on varapolku, jos kooste ei vastaa.
  const kooste = await haeIkkunanKooste('today')
  if (kooste) {
    const rivit: PageEvent[] = paivienRivit(kooste, [today])
    if (rivit.length > 0) return curateForLanding(rivit)
  }

  try {
    // Descending sort + date filter: LinkedEvents `start=` also matches
    // months-old ongoing exhibitions, which ascending order would put first —
    // eating the whole page and hiding today's real (esp. evening) events.
    //
    // SIVUMÄÄRÄ EI OLE ENÄÄ KOVAKOODATTU. Tässä haettiin kiinteästi sivut 1–2
    // ("two pages cover festival days with >100 starts"). Mitattu vilkkain
    // yksittäinen päivä 24.9.2026 = 170 alkavaa, eli 200 rivin katosta jäi 30
    // rivin marginaali — festivaalipäivä ylittää sen ja katkeaisi hiljaa.
    // Nyt sivumäärä luetaan API:n omasta osumaluvusta, ja apuri lukee myös
    // vastausten rungot saman lupauksen sisällä (aiemmin ne luettiin vasta
    // Promise.allSettledin jälkeen — sama ajoitusansa joka kaatoi 44/45
    // lähdettä /api/events-reitillä).
    const { rows } = await fetchLinkedEventsAll<LEEvent>(
      (page) =>
        `https://api.hel.fi/linkedevents/v1/event/?${new URLSearchParams({
          format: 'json', start: today, end: today, division: 'helsinki', language: 'fi',
          page: String(page), page_size: String(LE_MAX_PAGE_SIZE),
          sort: '-start_time', include: 'location',
        })}`,
      () => ({ next: { revalidate: 900 }, signal: AbortSignal.timeout(10000) }),
    )

    const events: PageEvent[] = []
    const seen = new Set<string>()
    for (const raw of rows) {
      if (seen.has(raw.id)) continue
      seen.add(raw.id)
      const e = normalize(raw)
      // Helsinki calendar date — LE emits UTC, so a 00:30 event's ISO prefix
      // would point at the previous day
      if (helsinkiDateOf(e.startTime) === today) events.push(e)
    }
    // Kuratoitu järjestys: kiinnostavimmat ensin, kohderyhmän ulkopuoliset
    // (seniori, vauva, lapsi, neulonta) pohjalle. MITÄÄN EI POISTETA — sama
    // määrä kuin ennen. Ks. lib/seo-curation.ts.
    return curateForLanding(events)
  } catch {
    return []
  }
})

// Päivän nostot esittelylauseeseen: samat kortit kuin sovellusnäkymän kärjessä.
const haeNostot = cache(async (): Promise<SivunRivi[]> => {
  const kooste = await haeIkkunanKooste('today')
  return kooste ? sivunNostot(kooste, Date.now()) : []
})

export default async function TanaanPage() {
  const events = await fetchToday()
  const nostot = await haeNostot()
  // Rakenteiseen listaan vain rivit, joilla on oma sivu tällä sivustolla, eikä
  // peruttuja: lista ilmoittaa tapahtumat toteutuviksi (EventScheduled).
  const omat = events.filter((e) => e.href !== null && !PERUTTU_REGEX.test(e.title))
  // Sama korjaus kuin fetchTodayssa: kovakoodattu +3 h näytti talvella väärää
  // päivää otsikossa ja FAQ-tekstissä. Keskipäiväankkuri pitää kalenteripäivän.
  const dateStr = new Date(`${helsinkiToday()}T12:00:00Z`).toLocaleDateString('fi-FI', {
    weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC',
  })

  const eventListLd = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'Tapahtumat Helsinki tänään',
    url: `${BASE}/tapahtumat/tanaan`,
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

  // Usein kysyttyä: sama sisältö näkyvänä osiona ja FAQPage-rakenteena
  // (Google ei hyväksy pelkästään rakenteessa olevaa FAQ:ta). Vastaukset
  // ovat yleisiä tai lasketaan päivän listasta, ei keksittyjä yksityiskohtia.
  const kysymykset: { k: string; v: string }[] = [
    { k: 'Mitä tapahtuu Helsingissä tänään?', v: `Tänään, ${paivaEssiivi(helsinkiToday())}, Helsingissä on ${events.length} tapahtumaa. Tarjolla on keikkoja, klubeja, teatteria, näyttelyitä, urheilua ja perhetapahtumia.` },
    { k: 'Minne mennä tänään Helsingissä?', v: 'Illaksi kannattaa katsoa keikat, klubit ja teatteri: sovelluksen Illalla-valinta näyttää vain illan tapahtumat, ja Keikka-sivulla ovat päivän keikat. Päivällä vaihtoehtoja ovat museot, näyttelyt ja kirjastojen tapahtumat.' },
    { k: 'Mitä tehdä Helsingissä tänään ilmaiseksi?', v: `Tänään ilmaisia tapahtumia on ${events.filter(e => e.isFree).length}. Ne löytyvät listasta yllä ja Ilmaiset tapahtumat -sivulta. Saunat, museot ja ravintolat löydät sovelluksen omilta välilehdiltä.` },
    { k: 'Mistä löydän kaikki Helsingin tapahtumat?', v: 'Mitä tänään kokoaa tapahtumat automaattisesti yli 40 lähteestä: Helsingin kaupungin tapahtumakalenterista, lipunmyyjiltä kuten Ticketmaster ja Lippu.fi sekä keikkapaikkojen omista kalentereista.' },
  ]
  const faqLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: kysymykset.map((q) => ({ '@type': 'Question', name: q.k, acceptedAnswer: { '@type': 'Answer', text: q.v } })),
  }

  const freeCount = events.filter(e => e.isFree).length
  const aikavali = alkamisaikavali(events)
  const paikat = vilkkaimmatPaikat(events)

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdHtml(eventListLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdHtml(faqLd) }} />
      {/* Sovellusnäkymä valmiiksi tämän sivun suodattimella — sama tila kuin
          jos käyttäjä säätäisi sen itse etusivulla. Sivun oma sisältö jää
          alle: se on tämän sivun hakukonearvo, eikä sitä saa menettää. */}
      <HomeShell initialDateFilter="today" />

      <section className="max-w-2xl mx-auto px-4 pb-10 pt-2">

          <div className="mb-8">
            <SivunOtsikko>Tapahtumat Helsingissä tänään</SivunOtsikko>
            <p className="text-gray-400 mb-4">{dateStr}</p>

            <div className="text-sm text-gray-400 leading-relaxed space-y-3">
              {/* Vastaus hakijan kysymykseen heti ja konkreettisesti: päivä,
                  määrä, ilmaiset, kellonaikaväli ja vilkkaimmat paikat — samasta
                  listasta jonka sivu näyttää (lib/seo-intro). Yleisteksti vain
                  jos haku epäonnistui. */}
              {events.length > 0 ? (
                <p>
                  <strong>{isoAlkukirjain(paivaEssiivi(helsinkiToday()))} Helsingissä on {events.length} tapahtumaa</strong>, joista {freeCount} on ilmaisia.
                  {aikavali && <> Päivän ohjelma alkaa klo {aikavali.ensimmainen} ja viimeiset tapahtumat alkavat klo {aikavali.viimeinen}.</>}
                  {nostot.length > 0 && <> Päivän nostot: {luettelo(nostot.map((n) => (n.venue ? `${n.title} (${n.venue})` : n.title)))}.</>}
                  {paikat.length > 0 && <> Vilkkaimmat paikat tänään: {luettelo(paikat)}.</>}
                  {' '}Lista päivittyy automaattisesti, ja jokaiselta tapahtumalta pääset suoraan lippuihin tai järjestäjän sivulle.
                </p>
              ) : (
                <p>
                  Helsinki on Suomen aktiivisin tapahtumakaupunki. Joka päivä kaupungissa on tarjolla kymmeniä
                  konsertteja, näyttelyjä, teatteriesityksiä, urheilutapahtumia ja muita elämyksiä.
                  Tältä sivulta löydät <strong>tämän päivän kaikki tapahtumat Helsingissä</strong>.
                </p>
              )}
              <p>
                Keikat, klubit, näyttelyt, teatteri, urheilu ja perhetapahtumat ovat samassa listassa — koottuna
                automaattisesti yli 40 lähteestä, muun muassa Helsingin kaupungin tapahtumakalenterista,
                lipunmyyjiltä ja keikkapaikkojen omista kalentereista. Illan keikat, viikonlopun ohjelma ja
                ilmaiset tapahtumat löytyvät myös omilta sivuiltaan alta.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 mb-8">
            {[
              { href: '/tapahtumat/viikonloppu', label: '🎉 Viikonloppu' },
              { href: '/tapahtumat/ilmaiset', label: '🆓 Ilmaiset' },
              { href: '/tapahtumat/keikka', label: '🎸 Keikka' },
              { href: '/tapahtumat/standup', label: '😂 Stand up' },
              { href: '/tapahtumat/museo', label: '🏛 Museot' },
              { href: '/tapahtumat/lapset', label: '👨‍👩‍👧 Perhe' },
            ].map(l => (
              <Link key={l.href} href={l.href}
                className="text-sm bg-gray-800 hover:bg-gray-700 text-gray-300 px-3 py-1.5 rounded-full transition-colors">
                {l.label}
              </Link>
            ))}
          </div>

          {events.length === 0 ? (
            <p className="text-gray-500 text-center py-16">Ei tapahtumia löydetty tänään.</p>
          ) : (
            <Listaosio otsikko="Tämän päivän tapahtumat listana" lisa={`${events.length} tapahtumaa`}>
            <ul className="space-y-2">
              {events.map(e => (
                <li key={e.id}>
                  <RivinLinkki rivi={e}
                    className="flex items-start gap-3 bg-gray-900 hover:bg-gray-800 rounded-xl p-4 transition-colors group">
                    {e.image && <img src={e.image} alt="" width={56} height={56} loading="lazy" decoding="async" className="w-14 h-14 object-cover rounded-lg flex-shrink-0" />}
                    <div className="flex-1 min-w-0">
                      <h3 className="font-semibold text-white group-hover:text-blue-300 transition-colors line-clamp-2 leading-snug">
                        {e.title}
                      </h3>
                      <p className="text-sm text-gray-400 mt-0.5">
                        {formatTime(e.startTime)}
                        {e.venue && <span className="text-gray-500">{formatTime(e.startTime) ? ' · ' : ''}{e.venue}</span>}
                      </p>
                    </div>
                    <div className="flex-shrink-0 self-center">
                      {e.isFree
                        ? <span className="text-green-400 text-xs font-medium">Ilmainen</span>
                        : e.price
                        ? <span className="text-gray-400 text-xs">{e.price}</span>
                        : null}
                    </div>
                  </RivinLinkki>
                </li>
              ))}
            </ul>
            </Listaosio>
          )}

          <section className="mt-10">
            <h2 className="text-lg font-bold mb-3 text-white">Usein kysyttyä</h2>
            <dl className="space-y-4">
              {kysymykset.map((q) => (
                <div key={q.k}>
                  <dt className="font-semibold text-white text-sm">{q.k}</dt>
                  <dd className="text-sm text-gray-400 leading-relaxed mt-1">{q.v}</dd>
                </div>
              ))}
            </dl>
          </section>

          <div className="mt-10 pt-6 border-t border-gray-800 space-y-3">
            <div className="flex flex-wrap gap-4">
              <Link href="/tapahtumat/viikonloppu" className="text-blue-400 hover:text-blue-300 text-sm">Viikonlopun tapahtumat →</Link>
              <Link href="/tapahtumat/ilmaiset" className="text-blue-400 hover:text-blue-300 text-sm">Ilmaiset tapahtumat →</Link>
            </div>
            <Link href="/" className="block text-gray-500 hover:text-gray-300 text-sm">← Avaa sovellus</Link>
          </div>
      </section>
    </>
  )
}
