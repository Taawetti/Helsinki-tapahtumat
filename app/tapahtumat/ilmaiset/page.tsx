import type { Metadata } from 'next'
import SivunOtsikko from '@/components/SivunOtsikko'
import Listaosio from '@/components/Listaosio'
import { cache } from 'react'
import { paivaEssiivi, vilkkaimmatPaikat, luettelo } from '@/lib/seo-intro'
import { httpsKuva, tuntematonAika } from '@/lib/utils'
import { curateForLanding } from '@/lib/seo-curation'
import Link from 'next/link'
import HomeShell from '@/components/HomeShell'
import { helsinkiDateOf, helsinkiToday } from '@/lib/helsinki-time'
import { jsonLdHtml } from '@/lib/json-ld'
import RivinLinkki from '@/components/RivinLinkki'
import { PERUTTU_REGEX } from '@/lib/picks'
import { haeIkkunanKooste, onHelsingissa, sivunRiviksi } from '@/lib/sivun-kooste'
import { onTulossa } from '@/lib/tulevat'

export const revalidate = 3600

const BASE = process.env.NEXT_PUBLIC_SITE_URL || 'https://mitatanaan.fi'

const DESC = 'Ilmaiset tapahtumat Helsingissä: maksuttomat konsertit, näyttelyt, puisto- ja toritapahtumat ja perhemenot — koko ilmainen ohjelma yhdessä paikassa.'

const OG_TITLE = "Ilmaiset tapahtumat Helsinki – maksuton ohjelma"

// ELÄVÄ OTSIKKO JA KUVAUS (SEO-suunnitelma 2, 4.11.2026): ilmaisten määrä
// otsikossa ja kuvauksessa kertoo hakijalle heti, että sivu vastaa juuri tämän
// viikon kysymykseen. Luvut tulevat samasta listasta jonka sivu näyttää (React
// cache → yksi haku per pyyntö); tyhjällä listalla palataan pysyvään tekstiin.
export async function generateMetadata(): Promise<Metadata> {
  const events = await fetchFree()
  const today = helsinkiToday()
  const tanaan = events.filter((e) => helsinkiDateOf(e.startTime) === today).length
  // PYSYVÄ TITLE (11.12.2026). Aiemmin titlessä oli tapahtumien määrä, joka
  // vaihtui tunnin välein ja venytti titlen 89 merkkiin. Luku ei myöskään
  // ollut oikea: haku katkeaa sataan tapahtumaan päivässä. Määrä on yhä
  // kuvauksessa, jossa se erottuu hakutuloksessa.
  const title = 'Ilmaiset tapahtumat Helsinki – tänään ja tällä viikolla'
  const description = events.length > 0
    ? `Seuraavan 7 päivän aikana Helsingissä on ${events.length} ilmaista tapahtumaa, tänään ${tanaan}: konsertit, näyttelyt, kirjastojen ja kulttuuritalojen ohjelma ja perhemenot – koko maksuton lista yhdessä paikassa.`
    : DESC
  return metadataFor(title, description)
}

function metadataFor(title: string, description: string): Metadata {
  return {
  title: { absolute: title },
  description,
  // Kielipari: englanninkielinen vastine on /en/free-events. Vastavuoroisuus on
  // hreflangin ehto — Google jättää yksipuolisen parin huomiotta.
  alternates: {
    canonical: `${BASE}/tapahtumat/ilmaiset`,
    languages: {
      fi: `${BASE}/tapahtumat/ilmaiset`,
      en: `${BASE}/en/free-events`,
      'x-default': `${BASE}/tapahtumat/ilmaiset`,
    },
  },
  openGraph: {
    // Jakokuva. Ilman tätä sivu peri juurilayoutin openGraphin EI lainkaan
    // (sivun oma openGraph korvaa sen kokonaan), joten jaettu linkki näkyi
    // WhatsAppissa ja Facebookissa pelkkänä tekstirivinä ilman kuvaa.
    images: [{ url: `/api/og?brand=HELSINKI%20TAPAHTUMAT&title=${encodeURIComponent(OG_TITLE)}`, width: 1200, height: 630 }],
    title: 'Ilmaiset tapahtumat Helsinki',
    description,
    locale: 'fi_FI',
    type: 'website',
    url: `${BASE}/tapahtumat/ilmaiset`,
  },
  }
}

interface LEEvent {
  id: string
  name: { fi?: string; en?: string; sv?: string }
  start_time: string
  images?: { url: string }[]
  location?: { name?: { fi?: string; en?: string }; street_address?: { fi?: string; en?: string } }
  offers?: { is_free: boolean; price?: { fi?: string }; info_url?: { fi?: string; en?: string } }[]
  info_url?: { fi?: string; en?: string }
}

// href/ulkoinen: koosteen rivillä (lib/sivun-kooste) linkin kohde on valmiina;
// kalenterihaun rivillä (varapolku) ne puuttuvat ja rivi vie omalle sivulleen.
interface PageEvent {
  id: string; title: string; startTime: string; venue: string; image: string | null
  href?: string | null; ulkoinen?: string | null
  categories?: string[]; vibes?: string[]
}

function normalize(raw: LEEvent): PageEvent | null {
  const offer = raw.offers?.[0]
  if (!offer?.is_free) return null
  return {
    id: raw.id,
    title: raw.name?.fi || raw.name?.en || raw.name?.sv || 'Tapahtuma',
    startTime: raw.start_time,
    venue: raw.location?.name?.fi || raw.location?.name?.en || '',
    image: httpsKuva(raw.images?.[0]?.url),
  }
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

// React cache: generateMetadata ja sivu jakavat yhden haun per pyyntö.
const fetchFree = cache(async (): Promise<PageEvent[]> => {
  // helsinkiToday() eikä kiinteä +3 h: kesäajan päätyttyä 25.10. kiinteä
  // siirtymä laskisi "tänään" väärin aamuyöllä (auditointi 5.9.2026).
  const today = helsinkiToday()

  // SAMA DATA JA SAMA SÄÄNTÖ KUIN SOVELLUKSESSA (lib/sivun-kooste,
  // 11.12.2026): viikon kooste, jonka sovellusnäkymän siemen on jo hakenut,
  // ja siitä vielä tulossa olevat ilmaiset (lib/nakyman-suodatus price
  // 'free'). Kalenterihaku alla on varapolku, jos kooste ei vastaa; se katkesi
  // sataan tapahtumaan päivässä, kooste ei katkea.
  const kooste = await haeIkkunanKooste('week')
  if (kooste) {
    const nyt = Date.now()
    const rivit: PageEvent[] = kooste.filter((e) => e.isFree && onHelsingissa(e) && onTulossa(e, nyt)).map(sivunRiviksi)
    if (rivit.length > 0) return curateForLanding(rivit)
  }
  // 7-day window fetched DAY BY DAY (one descending page per day): LinkedEvents
  // `start=` also matches months-old ongoing free exhibitions, which no single
  // multi-day query can avoid from the right end — free events alone start
  // ~30/day, so a shared page cap would drop either the near or far days.
  // Within one day the real starts sort newest-first, junk sinks below.
  const days = Array.from({ length: 7 }, (_, i) =>
    new Date(Date.parse(`${today}T12:00:00Z`) + i * 86400000).toISOString().slice(0, 10)
  )

  try {
    const results = await Promise.allSettled(days.map((d) =>
      fetch(
        `https://api.hel.fi/linkedevents/v1/event/?format=json&start=${d}&end=${d}&division=helsinki&language=fi&page_size=100&sort=-start_time&include=location&is_free=true`,
        { next: { revalidate: 3600 }, signal: AbortSignal.timeout(10000) }
      )
    ))
    const events: PageEvent[] = []
    const seen = new Set<string>()
    const lastDay = days[days.length - 1]
    for (const r of results) {
      if (r.status !== 'fulfilled' || !r.value.ok) continue
      const data = await r.value.json()
      for (const raw of data.data || []) {
        if (seen.has(raw.id)) continue
        seen.add(raw.id)
        const e = normalize(raw)
        if (!e) continue
        const d = helsinkiDateOf(e.startTime)
        if (d >= today && d <= lastDay) events.push(e)
      }
    }
    // Kuratoitu järjestys: kiinnostavimmat ensin, kohderyhmän ulkopuoliset
    // (seniori, vauva, lapsi, neulonta) pohjalle. MITÄÄN EI POISTETA — sama
    // määrä kuin ennen. Ks. lib/seo-curation.ts.
    return curateForLanding(events)
  } catch {
    return []
  }
})

export default async function IlmaisetPage() {
  const events = await fetchFree()
  // Rakenteiseen listaan vain rivit, joilla on oma sivu tällä sivustolla, eikä
  // peruttuja: lista ilmoittaa tapahtumat toteutuviksi (EventScheduled).
  const omat = events.filter((e) => e.href !== null && !PERUTTU_REGEX.test(e.title))
  const tanaanMaara = events.filter((e) => helsinkiDateOf(e.startTime) === helsinkiToday()).length
  const paikat = vilkkaimmatPaikat(events)

  const eventListLd = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'Ilmaiset tapahtumat Helsinki',
    url: `${BASE}/tapahtumat/ilmaiset`,
    numberOfItems: events.length,
    itemListElement: omat.slice(0, 20).map((e, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      item: {
        '@type': 'Event',
        name: e.title,
        startDate: e.startTime,
        isAccessibleForFree: true,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' },
        eventStatus: 'https://schema.org/EventScheduled',
        location: { '@type': 'Place', name: e.venue || 'Helsinki', address: { '@type': 'PostalAddress', addressLocality: 'Helsinki', addressCountry: 'FI' } },
        url: `${BASE}/e/${encodeURIComponent(e.id)}`,
      },
    })),
  }

  const faqLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: [
      { '@type': 'Question', name: 'Mitä Helsingissä voi tehdä ilmaiseksi?', acceptedAnswer: { '@type': 'Answer', text: `Seuraavan viikon aikana Helsingissä on ${events.length} ilmaista tapahtumaa. Tarjolla on muun muassa ilmaisia konsertteja, puistotapahtumia, museovierailuja ja kulttuuritapahtumia.` } },
      { '@type': 'Question', name: 'Milloin museot ovat ilmaiseksi Helsingissä?', acceptedAnswer: { '@type': 'Answer', text: 'Monet Helsingin museot ovat ilmaiseksi alle 18-vuotiaille ympäri vuoden. Lisäksi museoissa on säännöllisiä ilmaisia sisäänpääsypäiviä. Katso ajantasaiset tiedot alta.' } },
      { '@type': 'Question', name: 'Missä järjestetään ilmaisia ulkoilmatapahtumia Helsingissä?', acceptedAnswer: { '@type': 'Answer', text: 'Esplanadin puisto, Kauppatori, Kallio Block Party, Hernesaari ja monet kaupunginosatapahtumat tarjoavat ilmaista ohjelmaa. Kesäisin myös Senaatintori ja Töölönlahti ovat aktiivisia tapahtumapaikkoja.' } },
    ],
  }

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdHtml(eventListLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdHtml(faqLd) }} />
      {/* Sovellusnäkymä valmiiksi tämän sivun suodattimella — sama tila kuin
          jos käyttäjä säätäisi sen itse etusivulla. Sivun oma sisältö jää
          alle: se on tämän sivun hakukonearvo, eikä sitä saa menettää. */}
      <HomeShell initialDateFilter="week" initialPriceFilter="free" />

      <section className="max-w-2xl mx-auto px-4 pb-10 pt-2">

          <div className="mb-8">
            <SivunOtsikko>Ilmaiset tapahtumat Helsingissä</SivunOtsikko>
            <p className="text-gray-400 mb-4">Seuraavat 7 päivää</p>

            <div className="text-sm text-gray-400 leading-relaxed space-y-3">
              {/* Vastaus hakijan kysymykseen heti ja konkreettisesti: määrä
                  viikolle ja tälle päivälle sekä vilkkaimmat paikat — samasta
                  listasta jonka sivu näyttää (lib/seo-intro). */}
              {events.length > 0 ? (
                <p>
                  <strong>Seuraavan seitsemän päivän aikana Helsingissä on {events.length} ilmaista tapahtumaa</strong>, joista {tanaanMaara} on tänään ({paivaEssiivi(helsinkiToday())}).
                  {paikat.length > 0 && <> Vilkkaimmat paikat: {luettelo(paikat)}.</>}
                  {' '}Lista päivittyy automaattisesti, ja jokaiselta tapahtumalta pääset suoraan järjestäjän sivulle.
                </p>
              ) : (
                <p>
                  Helsinki tarjoaa runsaasti <strong>ilmaisia tapahtumia</strong> ympäri vuoden.
                  Kaupungin puistoissa, toreilla ja kulttuurikeskuksissa järjestetään säännöllisesti
                  maksutonta ohjelmaa kaikille ikäryhmille.
                </p>
              )}
              <p>
                Kesäisin Esplanadin puisto, Kauppatori ja Hernesaari täyttyvät ilmaisista konserteista
                ja tapahtumista. Malmitalossa, Vuotalossa ja muissa kaupunginosakulttuuritaloissa
                on ilmaista ohjelmaa ympäri vuoden. Monet museot ovat ilmaiseksi alle 18-vuotiaille
                ja järjestävät säännöllisiä ilmaisvierailuja.
              </p>
              <p>
                Tältä sivulta löydät kaikki tulevat ilmaiset tapahtumat automaattisesti päivitettynä
                — konserteista ja näyttelyistä kirjastotapahtumiin ja pubitriviaan.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 mb-8">
            {[
              { href: '/tapahtumat/tanaan', label: '📅 Tänään' },
              { href: '/tapahtumat/viikonloppu', label: '🎉 Viikonloppu' },
              { href: '/tapahtumat/lapset', label: '👨‍👩‍👧 Lapset' },
              { href: '/tapahtumat/museo', label: '🏛 Museot' },
              { href: '/tapahtumat/taide', label: '🎨 Taide' },
            ].map(l => (
              <Link key={l.href} href={l.href}
                className="text-sm bg-gray-800 hover:bg-gray-700 text-gray-300 px-3 py-1.5 rounded-full transition-colors">
                {l.label}
              </Link>
            ))}
          </div>

          {events.length === 0 ? (
            <p className="text-gray-500 text-center py-16">Ei ilmaisia tapahtumia löydetty.</p>
          ) : (
            <Listaosio otsikko="Viikon ilmaiset tapahtumat listana" lisa={`${events.length} tapahtumaa`}>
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
                        {formatDate(e.startTime)}
                        {e.venue && <span className="text-gray-500"> · {e.venue}</span>}
                      </p>
                    </div>
                    <span className="flex-shrink-0 self-center text-green-400 text-xs font-medium">Ilmainen</span>
                  </RivinLinkki>
                </li>
              ))}
            </ul>
            </Listaosio>
          )}

          <div className="mt-10 pt-6 border-t border-gray-800">
            <Link href="/" className="text-gray-500 hover:text-gray-300 text-sm">← Avaa sovellus</Link>
          </div>
      </section>
    </>
  )
}
