'use client'

// Kelluva asennuskehote. Asennuslogiikka tulee lib/install.ts:stä.
//
// KOLME MUOTOA LAITTEEN MUKAAN (omistaja 1.9.2026: kaveri ei nähnyt
// asennuskehotetta lainkaan — hän avasi jaetun linkin, jolloin selain oli
// todennäköisesti WhatsAppin sisäinen tai iPhonen Safari, eikä kumpikaan
// laukaise beforeinstallprompt-tapahtumaa jota vanha banneri vaati):
//
//   1. prompt saatavilla (Android/työpöytä-Chrome) → suora Asenna-nappi
//   2. iOS Safari → ohje: Jaa → Lisää Kotivalikkoon (muuta tapaa iOS:llä
//      EI OLE — Apple ei tarjoa asennus-APIa millekään sivustolle)
//   3. sovelluksen sisäinen selain (WhatsApp, Instagram…) → kehote avata
//      sivu oikeassa selaimessa, koska asennus ei ole siellä mahdollista
//
// 28.12.2026: ANDROID SAA AINA PLAY-KAUPAN LINKIN (muoto 'play'), myös
// sisäisessä selaimessa ja ilman selaimen kehotetta. iPhone ja iPad eivät
// koskaan: muoto valitaan lib/install detectPlatformin arvosta, joka tarkistaa
// Applen laitteen ensin.
//
// AJOITUS (omistaja 28.12.2026, säännöt lib/install kehotteenAika): kehote ei
// tule koskaan heti sivun auettua. Uudelle kävijälle se tulee, kun hän on
// avannut tapahtuman ja sulkenut sen tai selannut noin viisi korttia;
// palaavalle noin kahden kortin selauksen jälkeen. Sama joka sivulla. Sivulla,
// joka on viittä korttia lyhyempi, sivun loppuun selaaminen riittää.
//
// Työpöydällä ilman promptia (Safari/Firefox) banneria EI näytetä — siellä
// riittää yläpalkin pysyvä latausnappi, eikä työpöytäkäyttäjää kannata
// häiritä kelluvalla kehotteella jota ei voi täyttää yhdellä napilla.
//
// MIKSI JAETTU LÄHDE. Selain laukaisee beforeinstallprompt-tapahtuman VAIN
// KERRAN sivulatausta kohden. lib/install.ts ottaa tapahtuman talteen heti
// moduulin latautuessa, ja banneri ja latausivu lukevat samaa arvoa.

import { useEffect, useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import { X, Download, Share, ExternalLink } from 'lucide-react'
import { useLanguage } from '@/contexts/LanguageContext'
import {
  subscribeInstall, getInstallPrompt, getInstallPromptServer, isInstalled,
  detectPlatform, isInAppBrowser, isBannerDismissed, dismissBanner,
  naytaAsennuskehote, PLAY_URL, kirjaaPlaySiirtyma,
  kehotteenAika, onTapahtumaAvattu, palaavaKavija, SELAUS_UUSI_PX,
} from '@/lib/install'

const alwaysFalse = () => false

export default function InstallBanner({ korttiAuki = false }: {
  /** Tapahtuman tietokortti on auki: kehote odottaa, kunnes se suljetaan. */
  korttiAuki?: boolean
}) {
  const { t, lang } = useLanguage()
  const prompt = useSyncExternalStore(subscribeInstall, getInstallPrompt, getInstallPromptServer)
  const installed = useSyncExternalStore(subscribeInstall, isInstalled, alwaysFalse)
  const [dismissed, setDismissed] = useState(false)
  // Laitetieto vasta mountissa: palvelin ei tunne selainta, ja eri sisältö
  // palvelimen ja selaimen ensimmäisessä maalauksessa rikkoisi hydraation.
  const [laite, setLaite] = useState<'native' | 'play' | 'ios' | 'inapp' | null>(null)

  useEffect(() => {
    // Hiljennetty banneri: laite jää nulliin eikä mitään renderöidä — yksi
    // setState riittää, erillistä dismissed-asetusta ei tarvita tässä.
    if (isBannerDismissed()) return
    const alusta = detectPlatform()
    // eslint-disable-next-line react-hooks/set-state-in-effect -- laitetunnistus mountissa (hydraatio)
    setLaite(alusta === 'android' ? 'play' : isInAppBrowser() ? 'inapp' : alusta === 'ios' ? 'ios' : 'native')
  }, [])

  const tapahtumaAvattu = useSyncExternalStore(subscribeInstall, onTapahtumaAvattu, alwaysFalse)
  const [palaava, setPalaava] = useState(false)
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- selainmuisti luetaan mountissa (hydraatio)
    setPalaava(palaavaKavija())
  }, [])
  // Pisin selaus tällä sivulatauksella, 200 px:n portain (ei renderöintiä joka
  // vierityksellä). Mitataan sekä ikkunasta että sivun sisäisistä vieritys-
  // alueista (capture), koska osa näkymistä vierittää omaa säiliötään.
  const [selattuPx, setSelattuPx] = useState(0)
  useEffect(() => {
    const onScroll = (e?: globalThis.Event) => {
      const kohde = e?.target
      const y = Math.max(window.scrollY, kohde instanceof HTMLElement ? kohde.scrollTop : 0)
      // Lyhyt sivu (työpöydän ruudukko, hakusivu jolla on vähän tapahtumia):
      // sivun loppuun selaaminen vastaa viittä korttia, koska enempää ei ole.
      const pohjassa = window.scrollY >= 600 && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 120
      const porras = pohjassa ? Math.max(SELAUS_UUSI_PX, Math.floor(y / 200) * 200) : Math.floor(y / 200) * 200
      setSelattuPx((ed) => (porras > ed ? porras : ed))
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true, capture: true })
    return () => window.removeEventListener('scroll', onScroll, { capture: true })
  }, [])
  const aika = kehotteenAika({ palaava, selattuPx, tapahtumaAvattu, korttiAuki })

  // native-muoto vaatii promptin; play/ios/inapp eivät (niissä ei promptia tarvita)
  const muoto = laite === 'native' ? (prompt ? 'native' : null) : laite
  if (!muoto || dismissed || installed || !aika) return null

  async function handleInstall() {
    // Jaettu kehote (lib/install): tyhjentää tapahtuman käytön jälkeen ja
    // kirjaa hyväksynnän — toinen painike ei voi kutsua samaa tapahtumaa.
    await naytaAsennuskehote('banner')
    setDismissed(true)
  }

  function handleDismiss() {
    setDismissed(true)
    dismissBanner()
  }

  const lataaHref = lang === 'en' ? '/en/download' : '/lataa'

  return (
    <div className="fixed bottom-24 md:bottom-6 left-4 right-4 md:left-auto md:right-6 md:w-80 z-40 bg-[#131a2e] border border-[color:var(--kor)]/40 rounded-2xl p-4 shadow-2xl shadow-black/60 animate-slide-up">
      <div className="flex items-start gap-3">
        {/* Oikea sovelluskuvake eikä kirjain: banneri kehottaa asentamaan
            sovelluksen, joten sen on näytettävä se kuvake joka kotinäytölle
            oikeasti tulee. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icon-192.png?v=4" alt="" width={40} height={40} className="w-10 h-10 rounded-xl shrink-0" style={{ border: '1px solid rgba(255,255,255,.16)' }} />
        <div className="flex-1 min-w-0">
          <p className="text-white font-semibold text-sm">{t('install.title')}</p>

          {muoto === 'native' && (
            <>
              <p className="text-white/50 text-xs mt-0.5">{t('install.desc')}</p>
              <button
                onClick={handleInstall}
                className="mt-3 flex items-center gap-1.5 bg-[color:var(--kor)] hover:bg-[color:var(--kor2)] text-white text-xs font-bold px-4 py-2 rounded-lg transition-colors"
              >
                <Download size={12} />
                {t('install.button')}
              </button>
            </>
          )}

          {muoto === 'play' && (
            <>
              <p className="text-white/50 text-xs mt-0.5">{t('install.play_desc')}</p>
              <a href={PLAY_URL} target="_blank" rel="noopener"
                onClick={() => { kirjaaPlaySiirtyma('banner'); handleDismiss() }}
                className="mt-3 inline-flex items-center gap-1.5 bg-[color:var(--kor)] hover:bg-[color:var(--kor2)] text-white text-xs font-bold px-4 py-2 rounded-lg transition-colors">
                <Download size={12} />
                {t('install.play_button')}
              </a>
            </>
          )}

          {muoto === 'ios' && (
            <>
              <p className="text-white/50 text-xs mt-0.5 leading-relaxed">
                <Share size={11} className="inline -mt-0.5 mr-1 text-[color:var(--kor-vaalea)]" />
                {t('install.ios_hint')}
              </p>
              <Link href={lataaHref} onClick={handleDismiss}
                className="mt-2.5 inline-flex items-center gap-1.5 text-[color:var(--kor-vaalea)] hover:text-white text-xs font-bold transition-colors">
                {t('install.guide')} →
              </Link>
            </>
          )}

          {muoto === 'inapp' && (
            <>
              <p className="text-white/50 text-xs mt-0.5 leading-relaxed">
                <ExternalLink size={11} className="inline -mt-0.5 mr-1 text-[color:var(--kor-vaalea)]" />
                {t('install.inapp_hint')}
              </p>
              <Link href={lataaHref} onClick={handleDismiss}
                className="mt-2.5 inline-flex items-center gap-1.5 text-[color:var(--kor-vaalea)] hover:text-white text-xs font-bold transition-colors">
                {t('install.guide')} →
              </Link>
            </>
          )}
        </div>
        <button onClick={handleDismiss} aria-label={t('common.close')}
          className="text-white/30 hover:text-white/60 transition-colors shrink-0 mt-0.5">
          <X size={16} />
        </button>
      </div>
    </div>
  )
}
