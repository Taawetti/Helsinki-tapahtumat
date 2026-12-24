'use client'

import Link from 'next/link'
import { usePolku } from '@/hooks/usePolku'
import { VIBES, NEIGHBORHOODS } from '@/lib/types'
import { VENUE_PAGES } from '@/lib/venue-pages'
import { useLanguage } from '@/contexts/LanguageContext'
import type { TranslationKey } from '@/lib/i18n'

// Sivuston footer — KAKSI ROOLIA (omistajan linjaus: "alhaalla ei saisi olla
// valikoita mitä käyttäjä käyttää", mutta SEO pitää olla kunnossa):
//
//   Sovelluksessa (/): pelkkä brändirivi. Käyttäjän valikot ovat ylhäällä —
//   kategoriat ruudukossa, kaupunginosat ja oppaat pillereissä.
//
//   Laskeutumissivuilla (/saunat, /terassit, /tapahtumat/*…): täysi
//   linkkifooter. Sinne Google ja hakijat tulevat, siellä sisäinen linkitys
//   tekee työnsä ja "katso myös" on aidosti hyödyllinen.
// Kategorialinkin teksti poikkeaa suodatinpaneelin tekstistä yhdessä kohdassa:
// VIBES.tKey on paneelin monikko ('Festivaalit'), mutta footerin linkki vie
// yhdelle /tapahtumat/-sivulle jonka otsikko on yksikössä ('Festivaali') —
// linkkitekstin on vastattava kohdesivua. Muilla kategorioilla tKey kelpaa.
const FOOTER_TKEY: Record<string, TranslationKey> = {
  festivaali: 'footer.cat_festivaali',
}

// Oppaat: [suomenkielinen osoite, englanninkielinen vastine, linkkiteksti].
const OPPAAT: [string, string, TranslationKey][] = [
  ['/uutta-helsingissa', '/en/new-in-helsinki', 'footer.whats_new'],
  ['/saunat',            '/en/saunas',          'footer.saunas'],
  ['/kirpputorit',       '/en/flea-markets',    'footer.flea_markets'],
  ['/jamit',             '/en/jam-sessions',    'footer.jams'],
  ['/ilmaiset-museot',   '/en/free-museums',    'footer.free_museums'],
  ['/terassit',          '/en/terraces',        'footer.terraces'],
  ['/yokerhot',          '/en/nightclubs',      'footer.nightclubs'],
  ['/pubivisat',         '/en/pub-quizzes',     'footer.pub_quizzes'],
]

/** ETUSIVUN LINKKIOSIO (24.12.2026). Etusivu on sivuston vahvin sivu, mutta
 *  siltä lähti Googlelle vain kuusi sisäistä linkkiä (laskeutumissivuilta
 *  25–36). Keikkapaikkojen ohjelmasivuihin (30) ja kaupunginosasivuihin (14)
 *  ei osoittanut etusivulta eikä päälaskeutumissivuilta yksikään linkki: ne
 *  linkittivät vain toisiinsa (mitattu tuotannosta 24.12.2026).
 *
 *  SULJETTU <details>, koska omistajan linjaus on, ettei sovelluksen alaosassa
 *  ole valikkoa: kävijä näkee yhden hillityn rivin, ja linkit ovat silti
 *  HTML:ssä hakukoneelle (sama ratkaisu kuin laskeutumissivujen listoissa,
 *  11.12.2026). Englanninkielisellä etusivulla vain oppaat, koska muilla
 *  sivuilla ei ole englanninkielistä vastinetta (ks. alla '/en'). */
function KaikkiSivut({ taysi = false }: { taysi?: boolean }) {
  const { t, lang } = useLanguage()
  const en = lang === 'en'
  // LASKEUTUMISSIVUT (24.12.2026, omistajan valinta "vaihtoehto 2"): täydessä
  // alatunnisteessa kategoriat ja oppaat ovat jo näkyvissä, joten suljetun
  // rivin takana ovat vain ne kaksi ryhmää, jotka puuttuivat: keikkapaikkojen
  // ohjelmasivut ja kaupunginosat. Näkyvinä sarakkeina 44 linkkiä olisi
  // pidentänyt jokaisen laskeutumissivun loppua. Englanninkielisillä sivuilla
  // ei näytetä: kohdesivuilla ei ole englanninkielistä versiota.
  if (taysi) {
    if (en) return null
    const l = 'inline-block py-1 hover:text-white transition-colors'
    const r = (otsikko: string, linkit: { href: string; teksti: string }[]) => (
      <nav aria-label={otsikko}>
        <p className="font-semibold text-white/80 mb-1.5">{otsikko}</p>
        <ul className="flex flex-wrap gap-x-4 gap-y-0.5 text-white/50">
          {linkit.map((x) => (
            <li key={x.href}><Link href={x.href} className={l}>{x.teksti}</Link></li>
          ))}
        </ul>
      </nav>
    )
    return (
      <details className="group mt-8 text-sm">
        <summary className="inline-flex items-center gap-1.5 py-2 cursor-pointer list-none [&::-webkit-details-marker]:hidden font-semibold text-white/80 hover:text-white transition-colors">
          {t('footer.more_pages')}
          <svg aria-hidden width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="transition-transform group-open:rotate-180">
            <path d="M2 3.5 5 6.5 8 3.5" />
          </svg>
        </summary>
        <div className="mt-3 space-y-5">
          {r(t('footer.venues'), VENUE_PAGES.map((v) => ({ href: `/ohjelma/${v.slug}`, teksti: v.name })))}
          {r(t('discover.neighborhoods'), NEIGHBORHOODS.map((n) => ({ href: `/tapahtumat/${n.id}`, teksti: n.name })))}
        </div>
      </details>
    )
  }
  const linkki = 'inline-block py-1 underline decoration-white/15 underline-offset-2 hover:text-white/60 transition-colors'
  const ryhma = (otsikko: string, linkit: { href: string; teksti: string }[]) => (
    <nav aria-label={otsikko}>
      <p className="text-white/45 font-semibold mb-1">{otsikko}</p>
      <ul className="flex flex-wrap gap-x-3 gap-y-0.5">
        {linkit.map((l) => (
          <li key={l.href}><Link href={l.href} className={linkki}>{l.teksti}</Link></li>
        ))}
      </ul>
    </nav>
  )
  return (
    <details className="group mt-2 text-white/30 text-xs">
      <summary className="inline-flex items-center gap-1.5 py-2 cursor-pointer list-none [&::-webkit-details-marker]:hidden hover:text-white/60 transition-colors">
        <span className="underline decoration-white/15 underline-offset-2">{t('footer.all_pages')}</span>
        <svg aria-hidden width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="transition-transform group-open:rotate-180">
          <path d="M2 3.5 5 6.5 8 3.5" />
        </svg>
      </summary>
      <div className="mt-2 space-y-4">
        {!en && ryhma(t('footer.categories'), VIBES.map((v) => ({
          href: `/tapahtumat/${v.id}`,
          teksti: t(FOOTER_TKEY[v.id] ?? (v.tKey as TranslationKey)),
        })))}
        {ryhma(t('discover.guides'), OPPAAT.map(([fi, enOsoite, avain]) => ({ href: en ? enOsoite : fi, teksti: t(avain) })))}
        {!en && ryhma(t('footer.venues'), VENUE_PAGES.map((v) => ({ href: `/ohjelma/${v.slug}`, teksti: v.name })))}
        {!en && ryhma(t('discover.neighborhoods'), NEIGHBORHOODS.map((n) => ({ href: `/tapahtumat/${n.id}`, teksti: n.name })))}
      </div>
    </details>
  )
}

export default function Footer() {
  // usePolku eikä usePathname: Vercelin esirenderöinti antaa juurelle polun
  // "/index" (lib/polku), ja vertailu '/':aan valitsi palvelimella täyden
  // footerin ja selaimessa kevyen → hydraatiovirhe joka latauksella.
  const pathname = usePolku()
  const { t, lang } = useLanguage()
  // Jaettu suunnitelma (/s/…) on yksi kortti ja yksi nappi: kaveri tulee
  // WhatsApp-linkistä, eikä 25 linkin alatunniste kuulu siihen (omistaja
  // 16.12.2026: "selkeä korttimainen ... yksi nappi joka vie sovellukseen").
  if (pathname.startsWith('/s/')) return null
  // '/en' on sama SOVELLUSNÄKYMÄ kuin '/', vain eri kielellä — sen on saatava
  // sama kevyt footer. Ilman tätä englanninkielinen etusivu sai laskeutumis-
  // sivujen 26 linkin valikon, jonka jokainen linkki vie suomenkieliselle
  // sivulle (mitattu 25.8.2026).
  if (pathname === '/' || pathname === '/en') {
    return (
      <footer className="border-t border-white/10 mt-16 pb-24 md:pb-8">
        <div className="max-w-5xl mx-auto px-4 pt-8">
          <p className="font-bold text-white">Mitä tänään</p>
          <p className="text-white/40 text-sm mt-1">{t('footer.tagline')}</p>
          {/* Kevyt footer on tarkoituksella lyhyt, mutta NÄMÄ KAKSI kuuluvat
              tännekin. Latauslinkki, koska etusivu on se sivu jolla kävijä
              useimmiten on. Tietosuojalinkki, koska evästebanneri katoaa
              valinnan jälkeen — ilman tätä etusivulta ei pääsisi selosteeseen
              eikä peruuttamaan suostumusta lainkaan. */}
          <p className="text-white/30 text-xs mt-6 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>© {new Date().getFullYear()} Mitä tänään</span>
            <Link href={lang === 'en' ? '/en/download' : '/lataa'}
              className="underline decoration-white/15 underline-offset-2 hover:text-white/60 transition-colors">
              {t('dl.nav')}
            </Link>
            <Link href={lang === 'en' ? '/en/privacy' : '/tietosuoja'}
              className="underline decoration-white/15 underline-offset-2 hover:text-white/60 transition-colors">
              {t('priv.title')}
            </Link>
          </p>
          {/* SISÄINEN LINKITYS (SEO-suunnitelma 2, 4.11.2026): etusivu on
              sivuston vahvin sivu, ja päiväsivut kilpailevat hauista
              "tapahtumat helsinki tänään / viikonloppu / ilmaiset". Kolme
              tekstilinkkiä samassa hillityssä rivissä kuin yllä — ei valikko,
              joten omistajan footer-linjaus pysyy. Englanniksi vastinsivut. */}
          <p className="text-white/30 text-xs mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
            <Link href={lang === 'en' ? '/en/events-today' : '/tapahtumat/tanaan'}
              className="underline decoration-white/15 underline-offset-2 hover:text-white/60 transition-colors">
              {t('discover.grid_title')}
            </Link>
            <Link href={lang === 'en' ? '/en/events-this-weekend' : '/tapahtumat/viikonloppu'}
              className="underline decoration-white/15 underline-offset-2 hover:text-white/60 transition-colors">
              {t('footer.events_weekend')}
            </Link>
            <Link href={lang === 'en' ? '/en/free-events' : '/tapahtumat/ilmaiset'}
              className="underline decoration-white/15 underline-offset-2 hover:text-white/60 transition-colors">
              {t('footer.events_free')}
            </Link>
          </p>
          <KaikkiSivut />
        </div>
      </footer>
    )
  }
  return (
    <footer className="border-t border-white/10 mt-16 pb-24 md:pb-8">
      <div className="max-w-5xl mx-auto px-4 pt-10">
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-8 text-sm">
          <div>
            <p className="font-bold text-white mb-1">Mitä tänään</p>
            <p className="text-white/50 leading-relaxed">
              {t('footer.tagline')}
            </p>
          </div>

          <nav aria-label={t('nav.home')}>
            <p className="font-semibold text-white/80 mb-2">{t('nav.home')}</p>
            <ul className="space-y-1.5 text-white/50">
              <li><Link className="hover:text-white transition-colors" href="/tapahtumat/tanaan">{t('discover.grid_title')}</Link></li>
              <li><Link className="hover:text-white transition-colors" href="/tapahtumat/viikonloppu">{t('footer.events_weekend')}</Link></li>
              <li><Link className="hover:text-white transition-colors" href="/tapahtumat/ilmaiset">{t('footer.events_free')}</Link></li>
              <li><Link className="hover:text-white transition-colors" href="/uutta-helsingissa">{t('footer.whats_new')}</Link></li>
              <li><Link className="hover:text-white transition-colors" href="/saunat">{t('footer.saunas')}</Link></li>
              <li><Link className="hover:text-white transition-colors" href="/kirpputorit">{t('footer.flea_markets')}</Link></li>
              <li><Link className="hover:text-white transition-colors" href="/jamit">{t('footer.jams')}</Link></li>
              <li><Link className="hover:text-white transition-colors" href="/ilmaiset-museot">{t('footer.free_museums')}</Link></li>
              <li><Link className="hover:text-white transition-colors" href="/terassit">{t('footer.terraces')}</Link></li>
              <li><Link className="hover:text-white transition-colors" href="/yokerhot">{t('footer.nightclubs')}</Link></li>
              <li><Link className="hover:text-white transition-colors" href="/pubivisat">{t('footer.pub_quizzes')}</Link></li>
            </ul>
          </nav>

          <nav aria-label={t('footer.categories')}>
            <p className="font-semibold text-white/80 mb-2">{t('footer.categories')}</p>
            <ul className="space-y-1.5 text-white/50">
              {VIBES.map((v) => (
                <li key={v.id}>
                  <Link className="hover:text-white transition-colors" href={`/tapahtumat/${v.id}`}>
                    {t(FOOTER_TKEY[v.id] ?? (v.tKey as TranslationKey))}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

        </div>

        <KaikkiSivut taysi />

        <p className="text-white/30 text-xs mt-10 flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>© {new Date().getFullYear()} Mitä tänään</span>
          {/* Tietosuojaseloste on evästebannerin ehto: valinnan on löydyttävä
              myös sen jälkeen kun banneri on kuitattu pois. */}
          <Link href={lang === 'en' ? '/en/download' : '/lataa'}
            className="underline decoration-white/15 underline-offset-2 hover:text-white/60 transition-colors">
            {t('dl.nav')}
          </Link>
          <Link href={lang === 'en' ? '/en/privacy' : '/tietosuoja'}
            className="underline decoration-white/15 underline-offset-2 hover:text-white/60 transition-colors">
            {t('priv.title')}
          </Link>
        </p>
      </div>
    </footer>
  )
}
