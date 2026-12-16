'use client'

import Link from 'next/link'
import { usePolku } from '@/hooks/usePolku'
import { VIBES } from '@/lib/types'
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
