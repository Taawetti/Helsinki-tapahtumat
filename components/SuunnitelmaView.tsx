'use client'

// Suunnitelma-välilehti: käyttäjän itse kokoama päivän/illan ohjelma.
//
// PUHELIMELLA SUUNNITELMA RAKENNETAAN TÄLLÄ SIVULLA (16.12.2026, components/
// SuunnitelmaRakennin): päivä valitaan rivistä, ja "+ Lisää askel" avaa
// arkin, josta lisätään tapahtuma, ravintola, baari tai oma askel poistumatta
// välilehdeltä. Ennen napit veivät Tapahtumat-välilehdelle (ks. mittaus
// lib/suunnitelma-rakennin). Infokorttien "Lisää suunnitelmaan" toimii yhä.
// Askeleet kerätään tapahtuma-/ravintola-/paikkapaneelien "Lisää
// suunnitelmaan" -napeista; täällä ne järjestetään (RAAHAAMALLA kahvasta
// tai ↑↓-nuolista), ajat sovitetaan (lib/suunnitelma sovitaAjat) ja valmis
// suunnitelma jaetaan linkkinä (/api/suunnitelma → /s/[token]).
//
// Kellonajat vaihdetaan iPhone-tyylisellä rullavalitsimella (AikaValitsin)
// — natiivi <input type="time"> oli puhelimella kömpelö (omistaja 6.9.2026).
//
// Raahaus: kahvasta (⠿) pointer-tapahtumilla — touch-action: none VAIN
// kahvassa, joten listan normaali vieritys ei häiriinny. Raahattu kortti
// seuraa sormea; pudotuskohta näytetään indigoviivana; järjestys
// vahvistetaan varastoon vasta irrotettaessa.

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import dynamic from 'next/dynamic'
import { Loader2, X, ChevronUp, ChevronDown, Share2, AlertTriangle, GripVertical, Navigation } from 'lucide-react'
import { useLanguage } from '@/contexts/LanguageContext'
import {
  lueSuunnitelma, lueSuunnitelmaServer, lueSuunnitelmat, lueSuunnitelmatServer, tilaaSuunnitelma, sovitaAjat,
  uusiSuunnitelma, vaihdaSuunnitelma, poistaSuunnitelma, SUUNNITELMA_MAX,
  poistaAskel, siirraAskelta, siirraIndeksiin, asetaOtsikko, asetaPaiva, kuittaaVaroitus,
  asetaAlkuKlo, asetaKasinKlo, tyhjennaSuunnitelma, korvaaSuunnitelma,
  reittiohjeUrl, asetaKulkutapa, askeleenKesto, askeleenEmoji, OMAN_ASKELEEN_KESTO_H, kloTunneiksi, tunnitKloksi,
  KULKUTAPA_META, type VaroitusSyy, type SuunnitelmaAskel, type AskelData, type Suunnitelma,
} from '@/lib/suunnitelma'
import { useTaaksepain } from '@/hooks/useTaaksepain'
import { OmatSuunnitelmatPalkki, OmatSuunnitelmatSheet } from '@/components/OmatSuunnitelmat'
import KulkutapaValitsin from '@/components/KulkutapaValitsin'
import { walkMinutesBetween } from '@/lib/group'
import type { Event, Restaurant } from '@/lib/types'
import { rakennaRungot, kaytaRunko, seuraavaRunko, rungonTapahtumat, type Runko } from '@/lib/illan-rungot'
import { aktiivisetNostot, yhdistaNostot, type NostoTiedosto } from '@/lib/nostot'
import nostoData from '@/data/nostot.json'
import { addDays } from '@/lib/arvo-ilta'
import { naytaToast } from '@/lib/toast'
import { getDateRange } from '@/lib/utils'
import RestaurantDetailPanel from '@/components/RestaurantDetailPanel'
import PlaceDetailPanel from '@/components/PlaceDetailPanel'
import { helsinkiToday } from '@/lib/helsinki-time'
import { track } from '@/lib/track'
import AikaValitsin from '@/components/AikaValitsin'
import { hasOwnEventPage } from '@/lib/event-links'
import { PaivaRivi, LisaaAskelSheet, type LisaaVaihe } from '@/components/SuunnitelmaRakennin'
import { vieraanPaivanTapahtumat } from '@/lib/suunnitelma-rakennin'

const PlannerMap = dynamic(() => import('@/components/PlannerMap'), { ssr: false })

// Työpöytäleveys (md, 768 px): kartta piirretään työpöydällä aina ja
// puhelimella vasta napista.
const LEVEA = '(min-width: 768px)'
const tilaaLeveys = (cb: () => void) => { const m = window.matchMedia(LEVEA); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb) }
const lueLeveys = () => window.matchMedia(LEVEA).matches

const VAROITUS_AVAIN: Record<VaroitusSyy, string> = {
  kiinni: 'plan.warn_kiinni',
  'ei-ehdi': 'plan.warn_ei_ehdi',
  myohaan: 'plan.warn_myohaan',
  mennyt: 'plan.warn_mennyt',
}

interface Props {
  onAvaaTapahtuma?: (e: Event) => void
  /** Tyhjän tilan selauspolut: vie käyttäjän Tapahtumat- tai Ravintolat-osioon. */
  onSiirryOsioon?: (osio: 'discover' | 'restaurants') => void
}

/** Kuori: avain = aktiivisen suunnitelman id. Kun suunnitelma vaihtuu
 *  (Omat suunnitelmat: avaus, uusi, poisto), näkymä mountataan uudelleen ja
 *  istuntokohtainen tila — runkokierto ja sen kumoamispohja, jakolinkki,
 *  avoimet valitsimet, listasheet — nollautuu itsestään. Rungon käyttö ja
 *  kumoaminen eivät vaihda id:tä, joten ne eivät remounttaa. */
export default function SuunnitelmaView(props: Props) {
  const suunnitelma = useSyncExternalStore(tilaaSuunnitelma, lueSuunnitelma, lueSuunnitelmaServer)
  return <SuunnitelmaNakyma key={suunnitelma.id} {...props} />
}

function SuunnitelmaNakyma({ onAvaaTapahtuma, onSiirryOsioon }: Props) {
  const { t } = useLanguage()
  const suunnitelma = useSyncExternalStore(tilaaSuunnitelma, lueSuunnitelma, lueSuunnitelmaServer)
  // Omat suunnitelmat (components/OmatSuunnitelmat): kaikki tallennetut +
  // listasheetin tila. Aktiivinen on `suunnitelma`.
  const suunnitelmat = useSyncExternalStore(tilaaSuunnitelma, lueSuunnitelmat, lueSuunnitelmatServer)
  const [listaAuki, setListaAuki] = useState(false)
  const [jakoTila, setJakoTila] = useState<'idle' | 'busy' | 'done' | 'error'>('idle')
  const [jakoLinkki, setJakoLinkki] = useState<string | null>(null)
  /** Auki oleva aikavalitsin: askeleen id tai 'alku' (aloitusaika). */
  const [aikaAuki, setAikaAuki] = useState<string | null>(null)
  /** Auki oleva kulkutapavalitsin: askeleen id, jonka siirtymää muokataan. */
  const [kulkutapaAuki, setKulkutapaAuki] = useState<string | null>(null)
  /** VARAtila: suppea infolevitys (askeleen id) niille askeleille, joilta
   *  puuttuu täysi lähdeolio (vanha varasto, jaetusta kopioitu pohja). */
  const [infoAuki, setInfoAuki] = useState<string | null>(null)
  // Valmiit rungot (HANDOFF-mobiili §7; 4.10.2026 myös työpöydällä).
  // Raakadata (tämän JA huomisen päivän tapahtumat + ravintolat) haetaan
  // kerran kun välilehti avataan tyhjänä; null = ei haettu. Data pidetään
  // tallessa, koska "Vaihda ehdotusta" (omistaja 24.9.2026) laskee siitä
  // aina uuden ehdotuksen ohittaen jo ehdotetut tapahtumat.
  const [runkoData, setRunkoData] = useState<{ events: Event[]; restaurants: Restaurant[] } | null>(null)
  /** Jo ehdotettujen iltojen tapahtuma-id:t — seuraava ilta ohittaa nämä. */
  const [ohita, setOhita] = useState<Set<string>>(() => new Set())
  /** Tässä istunnossa käyttöön otettu runko + sen askelten viitteet (jotta
   *  huomataan jos käyttäjä on jo muokannut iltaa ennen vaihtoa). */
  const [runkoTila, setRunkoTila] = useState<{ id: Runko['id']; viitteet: string } | null>(null)
  const tyhja = suunnitelma.askeleet.length === 0
  // ── Rakennin (puhelin): päivä, lisäysarkki ja juuri lisätty oma askel ──
  const [lisaaVaihe, setLisaaVaihe] = useState<LisaaVaihe | null>(null)
  const [lisaysNyt, setLisaysNyt] = useState(0)
  /** Kello luetaan napin painalluksessa, ei piirrossa. */
  const avaaLisays = useCallback((v: LisaaVaihe) => { setLisaysNyt(Date.now()); setLisaaVaihe(v) }, [])
  const [uusiOmaId, setUusiOmaId] = useState<string | null>(null)
  // PUHELIMEN SIVU ON RIISUTTU (omistaja 16.12.2026: "ulkoasu on hieman
  // sekava, johtuuko se tuosta kartasta ja ylimääräisistä nappuloista";
  // "mahdollisimman selkeä"). Ennen ensimmäistä askelta oli neljä
  // ohjainlohkoa ja askelten jälkeen kartta ja neljä nappia. Nyt järjestys on
  // päivä, askeleet, Lisää askel, Jaa, ja niiden alla pieni rivi Kartta ·
  // Reittiohjeet · Tyhjennä sekä Omat suunnitelmat. Kartta aukeaa napista,
  // nimi kysytään jaon yhteydessä, ja Aloitus-laatikko jäi pois (ensimmäisen
  // askeleen kellonaika tekee saman). Työpöytä on ennallaan.
  const [karttaAuki, setKarttaAuki] = useState(false)
  const tyopoyta = useSyncExternalStore(tilaaLeveys, lueLeveys, () => false)
  /** Suunnitelman päivä; valitsematon = tämä päivä (sama oletus kuin sovittimessa). */
  const paiva = /^\d{4}-\d{2}-\d{2}$/.test(suunnitelma.paiva) ? suunnitelma.paiva : helsinkiToday()
  /** Päivän vaihto. Toisen päivän tapahtumat eivät kuulu uuteen päivään:
   *  niiden kellonaika jäisi suunnitelmaan väärälle päivälle. Kysytään ensin. */
  function vaihdaPaiva(uusi: string) {
    if (uusi === suunnitelma.paiva) return
    const vieraat = vieraanPaivanTapahtumat(suunnitelma.askeleet, uusi)
    if (vieraat.length > 0 && !confirm(t('plan.day_change_confirm').replace('{n}', String(vieraat.length)))) return
    vieraat.forEach((a) => poistaAskel(a.id))
    asetaPaiva(uusi)
  }
  // Tyhjän tilan ehdotukset EIVÄT ohita mitään: ohituslista kuuluu vain
  // "Vaihda iltaa" -kiertoon (mitattu 24.9.: tyhjennyksen jälkeen näkyi enää
  // 1 runko 3:sta, koska aiemmin katsotut oli ohitettu).
  const rungot = useMemo(
    // Kärkinostot (lib/nostot) rungon pääasiaksi, kun nosto on tarjolla tänään
    // tai huomenna — sama tapahtuma kuin etusivun "✦ Tulossa" -kortissa.
    () => (runkoData ? rakennaRungot(runkoData.events, runkoData.restaurants, new Date(), {
      nostot: new Set(yhdistaNostot(aktiivisetNostot((nostoData as NostoTiedosto).nostot, helsinkiToday()), runkoData.events).map((n) => n.event.id)),
    }) : null),
    [runkoData],
  )
  useEffect(() => {
    if (!tyhja || runkoData !== null) return
    let peruttu = false
    // Tänään JA huomenna yhdellä haulla: myöhään illalla rungot ehdottavat
    // huomisen isoja tapahtumia (lib/illan-rungot, omistaja 4.10.2026).
    const { start } = getDateRange('today')
    const end = addDays(start, 1)
    Promise.all([
      fetch(`/api/events?start=${start}&end=${end}&page=1&municipality=helsinki`).then((r) => (r.ok ? r.json() : { events: [] })).catch(() => ({ events: [] })),
      fetch('/api/restaurants').then((r) => (r.ok ? r.json() : { restaurants: [] })).catch(() => ({ restaurants: [] })),
    ]).then(([e, r]: [{ events?: Event[] }, { restaurants?: Restaurant[] }]) => {
      if (peruttu) return
      setRunkoData({ events: e.events ?? [], restaurants: r.restaurants ?? [] })
    })
    return () => { peruttu = true }
  }, [tyhja, runkoData])

  const viitteet = (askeleet: { viiteId?: string }[]) => askeleet.map((a) => a.viiteId ?? '').join('|')
  /** Suunnitelma sellaisena kuin se oli ENNEN rungon käyttöönottoa (käytännössä
   *  tyhjä, koska rungot näkyvät vain tyhjässä tilassa). Paluuele palauttaa
   *  tämän — "Vaihda iltaa" ei muuta lähtötilannetta. */
  const ennenRunkoa = useRef<Suunnitelma | null>(null)
  function otaRunko(r: Runko) {
    ennenRunkoa.current ??= suunnitelma
    kaytaRunko(r, t(r.otsikkoAvain))
    // Uusi ilta alkaa: ohituslista alkaa tästä rungosta, ei vanhoista kierroista.
    setOhita(new Set(rungonTapahtumat(r)))
    setRunkoTila({ id: r.id, viitteet: viitteet(r.askeleet) })
  }
  function vaihdaIlta() {
    if (!runkoData || !runkoTila) return
    // Käyttäjä on jo muokannut iltaa → varmista ennen korvaamista.
    if (viitteet(suunnitelma.askeleet) !== runkoTila.viitteet && !confirm(t('plan.vaihda_confirm'))) return
    const nykyiset = new Set(suunnitelma.askeleet.flatMap((a) => (a.tyyppi === 'tapahtuma' && a.viiteId ? [a.viiteId] : [])))
    const tulos = seuraavaRunko(runkoData.events, runkoData.restaurants, new Date(), runkoTila.id, ohita, nykyiset)
    if (!tulos) { naytaToast({ teksti: t('plan.ei_uusia') }); return }
    kaytaRunko(tulos.runko, t(tulos.runko.otsikkoAvain), 'runko-vaihto')
    setOhita(tulos.ohita)
    setRunkoTila({ id: tulos.runko.id, viitteet: viitteet(tulos.runko.askeleet) })
  }
  // Runkotila raukeaa kun suunnitelma tyhjennetään — "Vaihda iltaa" ei jää
  // roikkumaan tyhjään tilaan.
  const runkoAktiivinen = !!runkoTila && !tyhja && !!runkoData
  /** Paluuele rungosta kootussa illassa vie takaisin runkovalintaan, ei ulos
   *  välilehdeltä (omistaja 25.9.2026: "pyyhkäisy taaksepäin pitäisi viedä
   *  edelliselle sivulle eikä etusivulle"). Sama kuin kumoa: palautetaan
   *  rungon käyttöönottoa edeltänyt suunnitelma. Ehto on TAHALLAAN suppea —
   *  jos käyttäjä on lisännyt tai poistanut askeleita, ilta on hänen omansa
   *  eikä paluuele saa pyyhkiä sitä, vaan poistuu välilehdeltä kuten ennen. */
  const runkoMuokkaamaton = !!runkoTila && viitteet(suunnitelma.askeleet) === runkoTila.viitteet
  useTaaksepain(runkoAktiivinen && runkoMuokkaamaton, () => {
    const edellinen = ennenRunkoa.current
    ennenRunkoa.current = null
    setRunkoTila(null)
    setOhita(new Set())
    if (edellinen && edellinen.askeleet.length > 0) korvaaSuunnitelma(edellinen)
    else tyhjennaSuunnitelma()
  })

  // ── Omat suunnitelmat: vaihto, uusi, poisto ──
  // Vaihto remounttaa näkymän (kuoren key), joten istuntotilaa ei nollata
  // täällä käsin; sheetkin sulkeutuu remountissa.
  const taynna = suunnitelmat.length >= SUUNNITELMA_MAX
  /** Uusi tyhjä suunnitelma; edellinen jää listaan. Toast kertoo sen, kun
   *  edellisessä oli sisältöä — muuten näyttäisi siltä että ilta katosi. */
  function luoUusi() {
    const edellisessaSisaltoa = suunnitelma.askeleet.length > 0
    if (!uusiSuunnitelma()) return
    if (edellisessaSisaltoa) naytaToast({ teksti: t('plan.saved_toast') })
  }
  function valitseSuunnitelma(id: string) {
    vaihdaSuunnitelma(id)
  }
  /** Tyhjän voi poistaa kysymättä; sisällöllinen varmistetaan. */
  function poistaTallennettu(id: string) {
    const kohde = suunnitelmat.find((x) => x.id === id)
    if (!kohde) return
    if (kohde.askeleet.length > 0 && !confirm(t('plan.delete_confirm'))) return
    poistaSuunnitelma(id)
  }
  /** Napautuksesta avattu OIKEA infopaneeli — sama kuin muualla sovelluksessa. */
  const [avattuRavintola, setAvattuRavintola] = useState<Extract<AskelData, { laji: 'ravintola' }> | null>(null)
  const [avattuPaikka, setAvattuPaikka] = useState<Extract<AskelData, { laji: 'paikka' }> | null>(null)

  // Askeleen napautus: avaa täyden paneelin jos lähdeolio on tallessa,
  // muuten togglaa suppean levityksen (AskelInfo).
  function avaaAskel(askel: SuunnitelmaAskel) {
    const d = askel.data
    if (d?.laji === 'tapahtuma' && onAvaaTapahtuma) return onAvaaTapahtuma(d.tapahtuma)
    if (d?.laji === 'ravintola') return setAvattuRavintola(d)
    if (d?.laji === 'paikka') return setAvattuPaikka(d)
    setInfoAuki(infoAuki === askel.id ? null : askel.id)
  }

  // ── Raahaus ──
  const listaRef = useRef<HTMLDivElement>(null)
  const raahausAlkuY = useRef(0)
  const [raahaus, setRaahaus] = useState<{ id: string; dy: number; kohde: number; lahto: number } | null>(null)

  const sovitetut = useMemo(() => sovitaAjat(suunnitelma, new Date()), [suunnitelma])

  const karttaItemit = useMemo(
    () => sovitetut
      .filter((r) => r.askel.lat != null && r.askel.lon != null)
      .map((r) => ({ title: `${r.klo} ${r.askel.nimi}`, location: r.askel.osoite ?? '', coords: [r.askel.lat!, r.askel.lon!] as [number, number] })),
    [sovitetut],
  )

  // Google Maps -kävelyreitti askelten järjestyksessä — nappi kartan alla.
  const reittiUrl = useMemo(() => reittiohjeUrl(sovitetut.map((r) => r.askel)), [sovitetut])

  function kohdeIndeksi(clientY: number, raahattuId: string): number {
    const kortit = [...(listaRef.current?.querySelectorAll<HTMLElement>('[data-askel-id]') ?? [])]
      .filter((el) => el.dataset.askelId !== raahattuId)
    let kohde = 0
    for (const el of kortit) {
      const r = el.getBoundingClientRect()
      if (clientY > r.top + r.height / 2) kohde++
    }
    return kohde
  }

  function raahausAlkaa(e: React.PointerEvent, id: string, indeksi: number) {
    e.preventDefault()
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    raahausAlkuY.current = e.clientY
    setRaahaus({ id, dy: 0, kohde: indeksi, lahto: indeksi })
  }

  function raahausLiikkuu(e: React.PointerEvent) {
    if (!raahaus) return
    const dy = e.clientY - raahausAlkuY.current
    setRaahaus({ ...raahaus, dy, kohde: kohdeIndeksi(e.clientY, raahaus.id) })
  }

  function raahausLoppuu() {
    if (!raahaus) return
    if (raahaus.kohde !== raahaus.lahto) siirraIndeksiin(raahaus.id, raahaus.kohde)
    setRaahaus(null)
  }

  async function jaa() {
    if (jakoTila === 'busy') return
    setJakoTila('busy')
    try {
      const res = await fetch('/api/suunnitelma', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          otsikko: suunnitelma.otsikko,
          paiva: suunnitelma.paiva,
          alkuKlo: suunnitelma.alkuKlo,
          // data (täysi lähdeolio) ei kuulu jakoon — snapshot-kentät riittävät
          // jaetulla sivulla, ja API:n siivoaAskel pudottaisi sen joka tapauksessa.
          askeleet: sovitetut.map((r) => {
            const { data: _pois, ...askel } = r.askel
            return { ...askel, klo: r.klo, kavelyMin: r.kavelyMin, kulkutapa: askel.kulkutapa }
          }),
        }),
      })
      if (!res.ok) throw new Error(String(res.status))
      const { token, poistoAvain } = (await res.json()) as { token: string; poistoAvain: string }
      const url = `${location.origin}/s/${token}`
      try {
        const avaimet = JSON.parse(localStorage.getItem('jaetut-suunnitelmat') ?? '{}') as Record<string, string>
        avaimet[token] = poistoAvain
        localStorage.setItem('jaetut-suunnitelmat', JSON.stringify(avaimet))
      } catch { /* privaattitila */ }
      setJakoLinkki(url)
      track('share', { label: 'suunnitelma', meta: `${sovitetut.length} askelta` })
      if (navigator.share) {
        await navigator.share({ title: suunnitelma.otsikko || 'Mitä tänään — suunnitelma', url }).catch(() => {})
        setJakoTila('done')
      } else {
        await navigator.clipboard.writeText(url)
        setJakoTila('done')
      }
    } catch {
      setJakoTila('error')
    }
  }

  const aikaAskel = aikaAuki && aikaAuki !== 'alku'
    ? sovitetut.find((r) => r.askel.id === aikaAuki)
    : null
  /** Juuri lisätyn oman askeleen ehdotettu kellonaika: ehtii illan
   *  ensimmäiseen askeleeseen (sen alku miinus oma kesto ja siirtymäpuskuri).
   *  Sovittimen oma ehdotus olisi illan loppu, koska askel lisätään listan
   *  viimeiseksi. */
  const omanOletusKlo = (() => {
    const eka = sovitetut.find((r) => r.askel.id !== uusiOmaId)
    const h = eka ? kloTunneiksi(eka.klo) : null
    return h === null ? '18:00' : tunnitKloksi(Math.max(0, Math.floor((h - OMAN_ASKELEEN_KESTO_H - 0.25) * 12) / 12))
  })()

  return (
    <>
    {/* Suunnitelmasivu on TUMMA. Valkoinen sivu kokeiltiin 16.12.2026 ja
        omistaja palasi tummaan ("muutetaan tummaksi"); ilme tulee sinisistä
        viivoista ja kellonajoista. Arkit ja valitsimet ovat main-elementin
        ulkopuolella. */}
    <main className="max-w-3xl mx-auto px-4 pt-5 pb-28 space-y-5">
      <h1 className="font-black text-white text-[22px]" style={{ letterSpacing: '-0.02em' }}>
        🗓 {t('nav.suunnitelma')}
        {sovitetut.length > 0 && <span className="text-white/30 text-[14px] font-bold ml-2">· {sovitetut.length} {t('plan.steps')}</span>}
      </h1>
      {/* PUHELIN: yksi rivi kertoo, mitä sivulla tehdään (omistaja 16.12.2026:
          ei erillistä ohjelaatikkoa). Toinen vihje on "+ Lisää askel" -napin
          alla, kun askelia on yksi. */}
      {tyhja && (
        <p className="md:hidden -mt-2 text-[15px] font-medium leading-snug" style={{ color: 'rgba(var(--vasta-rgb),.62)' }}>
          {t('plan.hint_empty')}
        </p>
      )}
      {/* Omat suunnitelmat -palkki: täytetyssä tilassa aina; tyhjässä vain kun
          tallessa on muitakin (ensikertalaisen tyhjä tila pysyy ennallaan).
          "+ Uusi" vain täytetyssä — tyhjästä ei ole mitä tallentaa. */}
      {(!tyhja || suunnitelmat.length > 1) && (
        <div className="hidden md:block">
          <OmatSuunnitelmatPalkki maara={suunnitelmat.length} onAvaa={() => setListaAuki(true)}
            onUusi={tyhja ? undefined : luoUusi} uusiEstetty={taynna} />
        </div>
      )}

      {sovitetut.length === 0 ? (
        <>
          {/* MOBIILI (HANDOFF-mobiili §7): otsikko + selite, valmiit illan
              rungot päivän oikeasta datasta (lib/illan-rungot) ja 52 px
              "Tai selaa tapahtumia". Työpöydällä TyhjaTila kuten ennen. */}
          {/* PUHELIN: tyhjä sivu alkaa kahdella kysymyksellä, ei selityksellä
              (16.12.2026). Päivä ensin, sitten mistä aloitetaan: napit avaavat
              listan TÄLLÄ sivulla. Valmiit rungot ovat alla ehdotuksina; ne
              lasketaan tälle ja huomiselle päivälle, joten muulle päivälle
              niitä ei näytetä. */}
          <div className="md:hidden space-y-6">
            <PaivaRivi paiva={paiva} onValitse={vaihdaPaiva} />
            <div>
              <p className="text-white font-black text-[20px]" style={{ letterSpacing: '-0.01em' }}>{t('plan.start_from')}</p>
              <div className="grid grid-cols-2 gap-2.5 mt-3">
                {/* Neljä aloitusta (omistaja 16.12.2026: "en pysty valitsemaan
                    kahvilaa tai baaria"): ne olivat vain + Lisää askel -napin
                    takana, joka näkyy vasta ensimmäisen askeleen jälkeen. */}
                {([['tapahtuma', '🎟', 'plan.pick_event'], ['ravintola', '🍽', 'plan.pick_food'], ['kahvila', '☕', 'plan.pick_cafe'], ['baari', '🍸', 'plan.pick_bar']] as const).map(([v, emoji, avain]) => (
                  <button key={v} type="button" onClick={() => avaaLisays(v)}
                    className="flex flex-col items-center justify-center gap-1.5 min-h-[92px] rounded-[18px] active:scale-95 transition-transform"
                    // Sivun kaksi päävalintaa: puhelimen teemassa tumma laatta ja
                    // sininen liukureunus (sama ilme kuin valitulla lapulla).
                    // Harmaa läpikuultava laatikko näytti ankealta (omistaja
                    // 16.12.2026: "harmaat laatikot ovat masentavan näköisiä")
                    // ja valkoinen täyttö oli osa "sieluttomaksi" jäänyttä
                    // mustavalkoista kokeilua.
                    style={{ background: 'var(--valittu)', color: 'var(--valittu-teksti)', border: 'var(--valittu-kehys)' }}>
                    <span aria-hidden className="text-[28px] leading-none">{emoji}</span>
                    <span className="text-[17px] font-extrabold">{t(avain)}</span>
                  </button>
                ))}
              </div>
            </div>
            {rungot && rungot.length > 0 && paiva <= addDays(helsinkiToday(), 1) && <RunkoLista rungot={rungot} onOta={otaRunko} />}
          </div>
          <div className="hidden md:block"><TyhjaTila onSiirry={onSiirryOsioon} rungot={rungot ?? []} onOta={otaRunko} /></div>
        </>
      ) : (
        <>
          {/* PUHELIN: päivän valinta ylhäällä. "Jaa kavereille" oli tässä
              ensimmäisenä jo yhdellä askeleella; nyt se on askelten alla. */}
          <div className="md:hidden"><PaivaRivi paiva={paiva} onValitse={vaihdaPaiva} tiivis /></div>
          {/* "Vaihda ehdotusta" (omistaja 24.9.2026): arpoo uuden ehdotuksen eri
              tapahtumista joka painalluksella — nopea tapa katsoa mitä
              rungot tuottavat. Näkyy vain kun suunnitelma on otettu rungosta
              tässä istunnossa; käsin koottua ei korvata ilman varmistusta.
              Myös työpöydällä (4.10.2026), koska rungot ovat sielläkin. */}
          {runkoAktiivinen && (
            <button onClick={vaihdaIlta}
              className="flex items-center justify-center gap-2 w-full h-12 -mt-1 rounded-[16px] font-black text-[15px] transition-transform active:scale-[.99]"
              style={{ border: '1px solid rgba(var(--kor-rgb),.35)', background: 'rgba(var(--kor-rgb),.08)', color: 'var(--kor-vaalea2)' }}>
              🔀 {t('plan.vaihda_ilta')}
            </button>
          )}

          {/* Otsikko + päivä + aloitusaika (työpöytä; puhelimella nimi on
              jakonapin yllä ja päivä PaivaRivissä) */}
          <div className="hidden md:block space-y-3 rounded-2xl p-4" style={{ background: 'rgba(var(--vasta-rgb),.04)', border: '1px solid rgba(var(--vasta-rgb),.08)' }}>
            <input
              value={suunnitelma.otsikko}
              onChange={(e) => asetaOtsikko(e.target.value)}
              placeholder={t('plan.title_ph')}
              className="w-full bg-transparent text-white font-black text-[17px] placeholder:text-white/25 focus:outline-none"
            />
            <div className="flex items-center gap-3 flex-wrap">
              <label className="hidden md:flex items-center gap-2 text-[12px] font-bold text-white/45">
                {t('plan.date')}
                <input type="date" value={suunnitelma.paiva} min={helsinkiToday()}
                  onChange={(e) => asetaPaiva(e.target.value)}
                  className="bg-white/6 border border-white/10 rounded-lg px-2 py-1.5 text-white text-[13px] [color-scheme:dark]" />
              </label>
              <span className="flex items-center gap-2 text-[12px] font-bold text-white/45">
                {t('plan.start')}
                <button onClick={() => setAikaAuki('alku')}
                  className="bg-white/6 border border-white/10 rounded-lg px-3 py-1.5 text-white text-[13px] font-black">
                  {suunnitelma.alkuKlo ?? (sovitetut[0]?.klo ?? '18:00')}
                </button>
              </span>
            </div>
          </div>

          {/* Aikajana */}
          <div ref={listaRef} className="space-y-2">
            {sovitetut.map((r, i) => {
              const raahattava = raahaus?.id === r.askel.id
              // Pudotusviiva: näytetään sen kortin YLÄPUOLELLA jonka kohdalle
              // raahattu putoaisi (indeksit ilman raahattua itseään).
              const indeksiIlman = raahaus && !raahattava
                ? sovitetut.filter((x) => x.askel.id !== raahaus.id).findIndex((x) => x.askel.id === r.askel.id)
                : -1
              const viivaYlle = raahaus && !raahattava && indeksiIlman === raahaus.kohde && raahaus.kohde !== raahaus.lahto
              return (
                <div key={r.askel.id}>
                  {viivaYlle && <div className="h-0.5 rounded-full my-1" style={{ background: 'var(--kor)' }} />}
                  {r.kavelyMin !== undefined && !raahaus && (
                    /* Siirtymä on napautettava: valitsin hakee oikeat ajat
                       (kävely/julkiset/pyörä) Digitransitista ja valinta
                       lasketaan aikatauluun. Pilleripinta + reunus + nuoli
                       kertovat painettavuuden — pelkkä harmaa teksti ei
                       kutsunut painamaan (omistaja 7.9.2026). */
                    <div className="pl-[58px] md:pl-14 py-1">
                      <button onClick={() => setKulkutapaAuki(r.askel.id)}
                        className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-bold text-white/70 hover:text-white transition-all active:scale-95"
                        style={{ background: 'rgba(var(--vasta-rgb),.06)', border: '1px solid rgba(var(--vasta-rgb),.13)' }}>
                        <span>{KULKUTAPA_META[r.askel.kulkutapa ?? 'kavely'].emoji} {r.kavelyMin} min{' '}
                        {t(KULKUTAPA_META[r.askel.kulkutapa ?? 'kavely'].riviAvain as Parameters<typeof t>[0])}</span>
                        <ChevronDown size={12} className="text-white/45" />
                      </button>
                    </div>
                  )}
                  {/* MOBIILI (HANDOFF-mobiili §7): kellonaika 13 px aksentti +
                      pystyviiva vasemmalla, kortissa 56 px kuvakaista, otsikko
                      15 px, 📍 paikka 13 px, poista-✕ 44 px. Kaikki toiminnot
                      (raahaus, ajan vaihto, kulkutapa, varoitukset) säilyvät;
                      ↑↓-napit ovat mobiilissa piilossa — raahaus riittää.
                      Työpöydän asettelu md:-luokilla ennallaan. */}
                  <div className="flex gap-3.5 md:block">
                  <div className="md:hidden flex flex-col items-center w-11 shrink-0">
                    {r.askel.ankkuriISO ? (
                      <span className="text-[13px] font-black pt-[18px]" style={{ color: 'var(--kor-vaalea)' }}>{r.klo}</span>
                    ) : (
                      <button onClick={() => setAikaAuki(r.askel.id)} aria-label={t('plan.start')}
                        className="text-[13px] font-black pt-[18px] min-h-11" style={{ color: 'var(--kor-vaalea)' }}>{r.klo}</button>
                    )}
                    <span className="flex-1 w-0.5 mt-2 rounded-full" style={{ background: i < sovitetut.length - 1 ? 'rgba(var(--kor-rgb),.3)' : 'transparent' }} />
                  </div>
                  <div data-askel-id={r.askel.id}
                    className="flex gap-0 md:gap-2 rounded-2xl p-0 md:p-3 items-stretch md:items-start overflow-hidden md:overflow-visible flex-1 min-w-0 mb-3 md:mb-0"
                    style={{
                      background: raahattava ? 'var(--kortti-nosto)' : 'var(--askel-pohja)',
                      border: `1px solid ${r.varoitus ? 'rgba(255,159,67,.4)' : raahattava ? 'rgba(var(--kor-rgb),.5)' : 'var(--askel-reuna)'}`,
                      transform: raahattava ? `translateY(${raahaus!.dy}px) scale(1.02)` : undefined,
                      boxShadow: raahattava ? '0 14px 34px -8px rgba(0,0,0,.7)' : undefined,
                      zIndex: raahattava ? 10 : undefined,
                      position: 'relative',
                      transition: raahattava ? 'none' : 'transform .15s',
                    }}>
                    {/* Raahauskahva — touch-action none VAIN tässä */}
                    <button
                      onPointerDown={(e) => raahausAlkaa(e, r.askel.id, i)}
                      onPointerMove={raahausLiikkuu}
                      onPointerUp={raahausLoppuu}
                      onPointerCancel={raahausLoppuu}
                      aria-label={t('plan.drag')}
                      className="shrink-0 w-7 self-stretch flex items-center justify-center md:w-auto md:self-center md:p-1 md:-ml-1 text-white/25 cursor-grab active:cursor-grabbing"
                      style={{ touchAction: 'none' }}>
                      <GripVertical size={17} />
                    </button>
                    {/* Aika: ankkuri kiinteä, muut avaavat rullavalitsimen (työpöytä;
                        mobiilissa aika on kortin vasemmalla puolella). */}
                    <div className="hidden md:block shrink-0 w-[52px] text-center self-center">
                      {r.askel.ankkuriISO ? (
                        <span className="block text-[color:var(--kor-vaalea)] font-black text-[14px]">{r.klo}</span>
                      ) : (
                        <>
                          <button onClick={() => setAikaAuki(r.askel.id)}
                            className="w-[52px] text-[color:var(--kor-vaalea)] font-black text-[13px] text-center border border-white/10 rounded-lg py-1 bg-white/4">
                            {r.klo}
                          </button>
                          {!r.askel.kasinKlo && (
                            <span className="block text-white/25 text-[9px] font-bold mt-0.5">{t('plan.time_auto')}</span>
                          )}
                        </>
                      )}
                    </div>
                    {r.askel.kuva ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img src={r.askel.kuva} alt="" loading="lazy" className="w-14 self-stretch rounded-none md:w-12 md:h-12 md:self-auto md:rounded-xl object-cover shrink-0" />
                    ) : (
                      /* Kuvaton askel: mobiilin 56 px kaista roolin emojilla */
                      <div className="md:hidden w-14 shrink-0 self-stretch flex items-center justify-center text-[20px]" style={{ background: 'rgba(var(--kor-rgb),.12)' }} aria-hidden>
                        {askeleenEmoji(r.askel)}
                      </div>
                    )}
                    <div className="min-w-0 flex-1 cursor-pointer py-3 pl-3 md:py-0 md:pl-0 self-center md:self-auto" role="button" tabIndex={0}
                      onClick={() => avaaAskel(r.askel)}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); avaaAskel(r.askel) } }}>
                      <p className="text-white font-black md:font-bold text-[15px] md:text-[14px] leading-[1.25] md:leading-snug" style={{ letterSpacing: '-0.01em' }}>{askeleenEmoji(r.askel)} {r.askel.nimi}</p>
                      {r.askel.osoite && <p className="text-white/50 md:text-white/35 text-[13px] md:text-[12px] truncate"><span className="md:hidden">📍 </span>{r.askel.osoite}</p>}
                      {r.varoitus && !r.askel.varoitusKuitattu && (
                        <p className="flex items-center gap-1 text-[12px] font-bold mt-0.5" style={{ color: '#ff9f43' }}>
                          <AlertTriangle size={12} /> {t(VAROITUS_AVAIN[r.varoitus] as Parameters<typeof t>[0])}
                          {/* Kuittaus: käyttäjä tietää paremmin (esim. kulkee ratikalla,
                              jota sovitin ei mallinna) — varoituksen saa pois häiritsemästä. */}
                          <button onClick={(e) => { e.stopPropagation(); kuittaaVaroitus(r.askel.id) }}
                            aria-label={t('common.close')}
                            className="ml-1 p-0.5 rounded text-white/35 hover:text-white">
                            <X size={12} />
                          </button>
                        </p>
                      )}
                      {infoAuki === r.askel.id && <AskelInfo askel={r.askel} />}
                    </div>
                    <div className="hidden md:flex shrink-0 flex-col gap-0.5">
                      <button onClick={() => siirraAskelta(r.askel.id, -1)} disabled={i === 0} aria-label="↑"
                        className="p-1 text-white/35 hover:text-white disabled:opacity-20"><ChevronUp size={15} /></button>
                      <button onClick={() => siirraAskelta(r.askel.id, 1)} disabled={i === sovitetut.length - 1} aria-label="↓"
                        className="p-1 text-white/35 hover:text-white disabled:opacity-20"><ChevronDown size={15} /></button>
                    </div>
                    <button onClick={() => poistaAskel(r.askel.id)} aria-label={t('common.close')}
                      className="shrink-0 self-center w-11 h-11 mr-1.5 rounded-full flex items-center justify-center bg-white/6 text-white/60 md:mr-0 md:w-auto md:h-auto md:self-auto md:rounded-none md:bg-transparent md:p-1.5 md:text-white/30 hover:text-white"><X size={15} /></button>
                  </div>
                  </div>
                </div>
              )
            })}
            {/* Pudotusviiva listan loppuun */}
            {raahaus && raahaus.kohde >= sovitetut.length - 1 && raahaus.kohde !== raahaus.lahto && (
              <div className="h-0.5 rounded-full my-1" style={{ background: 'var(--kor)' }} />
            )}
          </div>

          {/* PUHELIN: "+ Lisää askel" avaa lisäysarkin tällä sivulla
              (tapahtuma, ravintola, baari tai oma askel). */}
          <button onClick={() => avaaLisays('valinta')} aria-haspopup="dialog"
            className="md:hidden flex items-center justify-center gap-2 w-full h-14 rounded-[16px] font-black text-[16px] transition-transform active:scale-[.99]"
            style={{ border: '1.5px solid var(--kor)', background: 'transparent', color: 'var(--kor-vaalea2)' }}>
            + {t('plan.add_any')}
          </button>
          {/* Jako ilmestyy vasta kahdella askeleella; yhdellä kerrotaan miksi
              toinen kannattaa lisätä. */}
          {sovitetut.length === 1 && (
            <p className="md:hidden -mt-2 text-center text-[15px] font-medium leading-snug" style={{ color: 'rgba(var(--vasta-rgb),.62)' }}>
              {t('plan.hint_one')}
            </p>
          )}

          {/* PUHELIN: jako heti askelten alla, kun jaettavaa on (vähintään
              kaksi askelta); nimi kysytään tässä, koska sitä tarvitaan vasta
              jaettaessa. Yhden tapahtuman jakaa sen omasta infokortista. */}
          {sovitetut.length >= 2 && (
            <div className="md:hidden space-y-2.5">
              <input
                value={suunnitelma.otsikko}
                onChange={(e) => asetaOtsikko(e.target.value)}
                placeholder={t('plan.title_ph_short')}
                aria-label={t('plan.title_ph')}
                className="w-full h-12 px-4 rounded-[14px] bg-white/5 border border-white/10 text-white font-bold text-[16px] placeholder:text-white/30 focus:outline-none focus:border-[color:var(--kor)]"
              />
              <button onClick={jaa} disabled={jakoTila === 'busy'}
                className="flex items-center justify-center gap-2.5 w-full h-14 rounded-[16px] font-black text-white text-[16px] transition-all active:scale-[.99] disabled:opacity-60"
                style={{ background: 'var(--kor-nappi)', color: 'var(--kor-nappi-teksti)', boxShadow: '0 12px 32px -8px rgba(var(--kor-hehku-rgb),.55)' }}>
                {jakoTila === 'busy' ? <Loader2 size={20} className="animate-spin" /> : <Share2 size={20} />}
                {jakoTila === 'busy' ? t('plan.sharing') : t('plan.share_friends')}
              </button>
            </div>
          )}

          {/* PUHELIN: harvoin tarvittavat toiminnot yhdellä pienellä rivillä. */}
          <div className="md:hidden flex items-stretch gap-2">
            {karttaItemit.length > 0 && (
              <button type="button" onClick={() => setKarttaAuki((a) => !a)} aria-expanded={karttaAuki}
                className="flex-1 min-w-0 h-11 px-2 rounded-xl text-[14px] font-bold border border-white/10 text-white/75 truncate">
                🗺 {karttaAuki ? t('plan.map_hide') : t('plan.map_show')}
              </button>
            )}
            {reittiUrl && (
              <a href={reittiUrl} target="_blank" rel="noopener noreferrer"
                onClick={() => track('external_click', { surface: 'plan', label: 'reittiohjeet' })}
                className="flex-1 min-w-0 h-11 px-2 rounded-xl text-[14px] font-bold border border-white/10 text-white/75 flex items-center justify-center gap-1.5">
                <span className="truncate">{t('plan.directions')}</span>
              </a>
            )}
            <button type="button" onClick={() => { if (confirm(t('plan.clear_confirm'))) tyhjennaSuunnitelma() }}
              className="flex-1 min-w-0 h-11 px-2 rounded-xl text-[14px] font-bold border border-white/10 text-white/55 truncate">
              {t('plan.clear')}
            </button>
          </div>

          {/* Kartta + reittiohjeet: työpöydällä aina, puhelimella Kartta-napista.
              Kartta piirretään vasta kun se näkyy (Leaflet mittaa kehyksensä). */}
          {karttaItemit.length > 0 && (tyopoyta || karttaAuki) && (
            <div className="space-y-2">
              <div className="rounded-2xl overflow-hidden border border-white/10" style={{ height: 260 }}>
                <PlannerMap items={karttaItemit} korkeus={260} />
              </div>
              {reittiUrl && (
                <a href={reittiUrl} target="_blank" rel="noopener noreferrer"
                  onClick={() => track('external_click', { surface: 'plan', label: 'reittiohjeet' })}
                  className="hidden md:flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-bold text-[13px] border border-white/10 text-white/70 hover:text-white transition-colors">
                  <Navigation size={14} /> {t('plan.directions')} ↗
                </a>
              )}
            </div>
          )}

          {/* Toiminnot (työpöytä) */}
          <div className="hidden md:flex items-center gap-2 flex-wrap">
            <button onClick={jaa} disabled={jakoTila === 'busy'}
              className="hidden md:flex items-center gap-2 px-5 py-3 rounded-xl font-black text-white text-[14px] transition-all active:scale-95 disabled:opacity-60"
              style={{ background: 'var(--kor-nappi)', color: 'var(--kor-nappi-teksti)', boxShadow: '0 8px 20px -6px rgba(var(--kor-hehku-rgb),.6)' }}>
              {jakoTila === 'busy' ? <Loader2 size={15} className="animate-spin" /> : <Share2 size={15} />}
              {jakoTila === 'busy' ? t('plan.sharing') : t('plan.share')}
            </button>
            <button onClick={() => { if (confirm(t('plan.clear_confirm'))) tyhjennaSuunnitelma() }}
              className="min-h-11 md:min-h-0 px-4 py-3 rounded-xl font-bold text-white/45 hover:text-white text-[13px] border border-white/10 transition-colors">
              {t('plan.clear')}
            </button>
          </div>
          {jakoTila === 'done' && jakoLinkki && (
            <p className="text-emerald-400 text-[13px] font-bold break-all">✓ {t('plan.share_done')} {jakoLinkki}</p>
          )}
          {jakoTila === 'error' && (
            <p className="text-[13px] font-bold" style={{ color: '#ff9f43' }}>{t('plan.share_error')}</p>
          )}
        </>
      )}

      {/* PUHELIN: Omat suunnitelmat sivun lopussa (useimmilla on yksi). */}
      {(!tyhja || suunnitelmat.length > 1) && (
        <div className="md:hidden pt-1">
          <OmatSuunnitelmatPalkki maara={suunnitelmat.length} onAvaa={() => setListaAuki(true)}
            onUusi={tyhja ? undefined : luoUusi} uusiEstetty={taynna} />
        </div>
      )}

    </main>

      <LisaaAskelSheet vaihe={lisaaVaihe} onVaihe={setLisaaVaihe} suunnitelma={suunnitelma} sovitetut={sovitetut} paiva={paiva} nyt={lisaysNyt}
        onSiirryOsioon={onSiirryOsioon} onVaihdaPaiva={vaihdaPaiva}
        onOmaLisatty={(id) => { setUusiOmaId(id); setAikaAuki(id) }} />

      <OmatSuunnitelmatSheet open={listaAuki} onClose={() => setListaAuki(false)} suunnitelmat={suunnitelmat}
        aktiivinenId={suunnitelma.id} onValitse={valitseSuunnitelma} onPoista={poistaTallennettu} onUusi={luoUusi} />

      {/* Rullavalitsin: aloitusaika tai askeleen aika */}
      {aikaAuki === 'alku' && (
        <AikaValitsin
          otsikko={t('plan.start')}
          arvo={suunnitelma.alkuKlo ?? sovitetut[0]?.klo ?? '18:00'}
          onValmis={(klo) => { asetaAlkuKlo(klo); setAikaAuki(null) }}
          onAuto={() => { asetaAlkuKlo(undefined); setAikaAuki(null) }}
          onSulje={() => setAikaAuki(null)}
        />
      )}
      {aikaAskel && (
        <AikaValitsin
          otsikko={aikaAskel.askel.nimi}
          arvo={aikaAskel.askel.kasinKlo ?? (aikaAskel.askel.id === uusiOmaId ? omanOletusKlo : aikaAskel.klo)}
          onValmis={(klo) => {
            const id = aikaAskel.askel.id
            asetaKasinKlo(id, klo)
            // Juuri lisätty oma askel siirtyy kellonaikansa kohdalle: listan
            // lopussa "Tavataan 18.15" keikan jälkeen antaisi varoituksen.
            if (id === uusiOmaId) {
              const h = kloTunneiksi(klo)
              if (h !== null) siirraIndeksiin(id, sovitetut.filter((r) => r.askel.id !== id && (kloTunneiksi(r.klo) ?? 0) <= h).length)
            }
            setUusiOmaId(null); setAikaAuki(null)
          }}
          onAuto={() => { asetaKasinKlo(aikaAskel.askel.id, undefined); setUusiOmaId(null); setAikaAuki(null) }}
          onSulje={() => { setUusiOmaId(null); setAikaAuki(null) }}
        />
      )}

      {/* Siirtymän kulkutapavalitsin */}
      {(() => {
        if (!kulkutapaAuki) return null
        const i = sovitetut.findIndex((r) => r.askel.id === kulkutapaAuki)
        const nyt = sovitetut[i]
        const edellinen = i > 0 ? sovitetut[i - 1] : null
        if (!nyt || !edellinen || edellinen.askel.lat == null || edellinen.askel.lon == null
          || nyt.askel.lat == null || nyt.askel.lon == null) return null
        // Julkisten lähtöhetki: edellisen askeleen loppu (alku + roolin kesto).
        const lahtoTunti = (kloTunneiksi(edellinen.klo) ?? 18) + askeleenKesto(edellinen.askel)
        return (
          <KulkutapaValitsin
            otsikko={`${edellinen.askel.nimi} → ${nyt.askel.nimi}`}
            mista={{ lat: edellinen.askel.lat, lon: edellinen.askel.lon }}
            minne={{ lat: nyt.askel.lat, lon: nyt.askel.lon }}
            paiva={/^\d{4}-\d{2}-\d{2}$/.test(suunnitelma.paiva) ? suunnitelma.paiva : undefined}
            lahtoKlo={tunnitKloksi(lahtoTunti)}
            valittu={nyt.askel.kulkutapa}
            kavelyArvioMin={walkMinutesBetween(edellinen.askel, nyt.askel)}
            onValitse={(tapa, min) => { asetaKulkutapa(kulkutapaAuki, tapa, min); setKulkutapaAuki(null) }}
            onSulje={() => setKulkutapaAuki(null)}
          />
        )
      })()}

      {/* Askeleen napautuksesta avautuvat OIKEAT infopaneelit — samat
          komponentit kuin Ravintolat- ja opasnäkymissä. Tapahtuma avataan
          HomeClientin globaaliin EventDetailPaneliin (onAvaaTapahtuma). */}
      <RestaurantDetailPanel
        r={avattuRavintola?.ravintola ?? null}
        tyyli={avattuRavintola?.tyyli}
        onClose={() => setAvattuRavintola(null)}
      />
      <PlaceDetailPanel
        paikka={avattuPaikka?.paikka ?? null}
        guideSlug={avattuPaikka?.guideSlug ?? ''}
        onClose={() => setAvattuPaikka(null)}
      />
    </>
  )
}

// ── Tyhjä tila: haamuesimerkki oikealla aikajanaulkoasulla ─────────────────────
// Tyhjä tila on ominaisuuden ensivaikutelma: sen pitää NÄYTTÄÄ mitä käyttäjä
// on rakentamassa (esimerkki samalla visuaalisella kielellä kuin oikea
// aikajana), myydä koukku (ajat + jako) ja tarjota suora polku alkuun —
// pelkkä ohjeteksti oli umpikuja (omistaja 6.9.2026). Esimerkin askeleet
// ovat napautettavia: illallinen/drinkit → Ravintolat, keikka → Tapahtumat.
const ESIMERKKI_PISTEET = [
  { klo: '18:00', emoji: '🍽', nimi: 'plan.ex_food', osio: 'restaurants', kavely: null, lat: 60.1675, lon: 24.9455 },
  { klo: '20:00', emoji: '🎟', nimi: 'plan.ex_event', osio: 'discover', kavely: 8, lat: 60.1662, lon: 24.9388 },
  { klo: '22:30', emoji: '🍸', nimi: 'plan.ex_drinks', osio: 'restaurants', kavely: 5, lat: 60.1648, lon: 24.9490 },
] as const

function TyhjaTila({ onSiirry, rungot, onOta }: { onSiirry?: (osio: 'discover' | 'restaurants') => void; rungot: Runko[]; onOta: (r: Runko) => void }) {
  const { t } = useLanguage()
  // Vakaa viite: PlannerMapin effekti purkaa ja rakentaa kartan aina kun
  // items-viite vaihtuu — ilman memoa joka renderöinti tekisi sen ja
  // fitBounds jäisi kesken (kartta rajautui väärin, 6.9.2026).
  const karttaItemit = useMemo(() => ESIMERKKI_PISTEET.map((e) => ({
    title: e.klo, location: '', coords: [e.lat, e.lon] as [number, number],
  })), [])

  // Yksi ensisijainen nappi riittää: esimerkin askeleet vievät jo ravintoloihin
  // (1 ja 3) ja tapahtumiin (2) — kolmas rinnakkainen kutsu oli melua.
  const cta = (
    <div className="space-y-2.5 text-center md:text-left">
      <button onClick={() => onSiirry?.('discover')}
        className="px-6 py-3 rounded-xl font-black text-white text-[14px] transition-all active:scale-95"
        style={{ background: 'var(--kor-nappi)', color: 'var(--kor-nappi-teksti)', boxShadow: '0 8px 20px -6px rgba(var(--kor-hehku-rgb),.6)' }}>
        🎟 {t('plan.empty_browse_events')}
      </button>
    </div>
  )
  return (
    // Työpöydällä kaksi palstaa (teksti + CTA vasemmalla H1:n linjassa,
    // esimerkki "tuotekuvana" oikealla) — keskitetty kapea palsta näytti
    // venytetyltä mobiililta (kritiikkipaneeli 6.9.2026).
    <div className="max-w-md md:max-w-3xl mx-auto pt-2 pb-2 md:grid md:grid-cols-[1fr_1.1fr] md:gap-10 md:items-center">
      <div className="md:space-y-7">
        <div className="text-center md:text-left space-y-2.5">
          <p className="text-white font-black text-[20px] md:text-[24px]" style={{ letterSpacing: '-0.01em' }}>{t('plan.empty_title')}</p>
          <p className="text-white/45 text-[13.5px] md:text-[14px] leading-relaxed">{t('plan.empty_sub')}</p>
        </div>
        <div className="hidden md:flex justify-start animate-askel-esiin" style={{ animationDelay: '460ms' }}>{cta}</div>
      </div>

      {/* Valmiit ehdotukset päivän oikeasta datasta (omistaja 4.10.2026:
          "kolme esimerkkiä … nostetaan isot tapahtumat") korvaavat haamu-
          esimerkin aina kun niitä on; esimerkki jää vain tyhjälle päivälle. */}
      {rungot.length > 0 ? (
        <div className="mt-5 md:mt-0"><RunkoLista rungot={rungot} onOta={onOta} /></div>
      ) : (
      <>
        {/* Haamuesimerkki — katkoviivakehys ja himmeä indigopohja erottavat
            sen oikeasta sisällöstä, ESIMERKKI-merkki sanoo sen ääneen. */}
        <div className="mt-5 md:mt-0 rounded-3xl p-4 pt-3"
          style={{ border: '1px dashed rgba(var(--kor-rgb),.4)', background: 'rgba(var(--kor-rgb),.06)' }}>
          <p className="text-[10px] font-black uppercase tracking-[.16em] mb-2.5" style={{ color: 'var(--kor-vaalea)' }}>
            {t('plan.empty_example')}
          </p>
          <div className="relative">
            <div className="absolute left-[13px] top-6 bottom-6 w-px" style={{ background: 'rgba(var(--vasta-rgb),.12)' }} />
            <div className="space-y-2">
              {ESIMERKKI_PISTEET.map((e, i) => (
                <div key={e.nimi} className="animate-askel-esiin" style={{ animationDelay: `${i * 140}ms` }}>
                  {e.kavely !== null && (
                    <div className="flex items-center gap-3 py-0.5">
                      <span className="w-7 shrink-0" />
                      <span className="text-white/25 text-[11px] font-bold">🚶 {e.kavely} min {t('plan.walk')}</span>
                    </div>
                  )}
                  <div className="flex gap-3 items-center">
                    <span className="shrink-0 w-7 flex justify-center">
                      <span className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-black text-white"
                        style={{ background: 'var(--kor)', border: '2px solid rgba(var(--vasta-rgb),.28)', boxShadow: '0 2px 10px rgba(0,0,0,.4)' }}>
                        {i + 1}
                      </span>
                    </span>
                    <button onClick={() => onSiirry?.(e.osio)}
                      className="min-w-0 flex-1 text-left flex gap-3 items-center rounded-2xl p-3 transition-all active:scale-[.98] hover:border-white/20"
                      style={{ background: 'rgba(var(--vasta-rgb),.05)', border: '1px solid rgba(var(--vasta-rgb),.09)' }}>
                      <span className="shrink-0 w-[46px] text-center text-[color:var(--kor-vaalea)] font-black text-[14px]">{e.klo}</span>
                      <span className="min-w-0 flex-1 font-bold text-white/85 text-[14px]">
                        {e.emoji} {t(e.nimi as Parameters<typeof t>[0])}
                      </span>
                      <span className="shrink-0 text-white/30 text-[16px] font-bold pr-1" aria-hidden>›</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
          {/* Sama kartta kuin oikeassa suunnitelmassa — pinnien numerot
              vastaavat aikajanaa. Koriste (pointer-events-none): esimerkin
              kartta ei saa kaapata vieritystä eikä zoomia. */}
          <div className="mt-3 rounded-xl overflow-hidden border border-white/10 pointer-events-none select-none" style={{ height: 150 }} aria-hidden>
            <PlannerMap items={karttaItemit} korkeus={150} />
          </div>
          {/* Ainoa rivi joka kertoo esimerkin olevan napautettava — täysi
              aksenttiväri ja 13 px, ettei se huku. */}
          <p className="text-center text-[13px] font-bold mt-3" style={{ color: 'var(--kor-vaalea)' }}>
            {t('plan.empty_hint')}
          </p>
        </div>
      </>
      )}

      <div className="mt-5 flex justify-center md:hidden animate-askel-esiin" style={{ animationDelay: '460ms' }}>{cta}</div>
    </div>
  )
}

// ── Valmiit ehdotukset (lib/illan-rungot): otsikko + enintään kolme korttia ──
// Sama lista mobiilissa ja työpöydän tyhjässä tilassa (omistaja 4.10.2026).
// Alaotsikko "Paikka klo X → Paikka klo Y" samalla sovittimella kuin oikea
// aikajana — ei erillistä aikalogiikkaa. Huomisen ehdotus (runko.paiva ≠
// tänään) saa "Huomenna"-merkin, jotta päivä ei jää arvattavaksi.
function RunkoLista({ rungot, onOta }: { rungot: Runko[]; onOta: (r: Runko) => void }) {
  const { t } = useLanguage()
  const tanaan = helsinkiToday()
  return (
    <div className="flex flex-col gap-2.5">
      <p className="text-[12px] font-bold uppercase pt-1" style={{ color: 'rgba(var(--vasta-rgb),.4)', letterSpacing: '.08em' }}>{t('plan.templates_heading')}</p>
      {rungot.map((r, i) => {
        const sov = sovitaAjat({ otsikko: '', paiva: r.paiva, askeleet: r.askeleet.map((a, j) => ({ ...a, id: `r${j}` })) }, new Date())
        const eka = sov[0], vika = sov[sov.length - 1]
        const sub = eka && vika ? `${eka.askel.nimi} ${t('share.at_time')} ${eka.klo} → ${vika.askel.nimi} ${t('share.at_time')} ${vika.klo}` : ''
        const huomenna = r.paiva !== tanaan
        return (
          // Avain sisältää päivän ja indeksin: kaksi "Tapahtuma ja ruokaa"
          // -ehdotusta (tänään + huomenna) jakavat saman id:n.
          <button key={`${r.id}-${r.paiva}-${i}`} onClick={() => onOta(r)}
            className="flex items-center gap-3.5 w-full text-left p-4 rounded-[18px] text-white transition-transform active:scale-[.99]"
            style={{ border: '1px solid rgba(var(--kor-rgb),.25)', background: 'rgba(var(--kor-rgb),.07)' }}>
            <span className="text-[30px] leading-none shrink-0">{r.emoji}</span>
            <span className="flex flex-col gap-[3px] min-w-0 flex-1">
              {/* flex-wrap: kun otsikko + merkki eivät mahdu riville (390 px),
                  merkki rivittyy otsikon ALLE eikä otsikkoa katkaista
                  ("Festivaali ja r…", mitattu 4.10.2026). */}
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
                <span className="text-[16px] font-black leading-tight" style={{ letterSpacing: '-0.01em' }}>{t(r.otsikkoAvain)}</span>
                {huomenna && (
                  <span className="shrink-0 text-[10px] font-black uppercase px-1.5 py-0.5 rounded-full"
                    style={{ background: 'rgba(var(--kor-rgb),.18)', color: 'var(--kor-vaalea2)', letterSpacing: '.06em' }}>
                    {t('date.tomorrow')}
                  </span>
                )}
              </span>
              <span className="text-[13px] font-semibold truncate" style={{ color: 'rgba(var(--vasta-rgb),.55)' }}>{sub}</span>
            </span>
            <span className="shrink-0 text-[13px] font-black" style={{ color: 'var(--kor-vaalea)' }}>{t('plan.template_use')} →</span>
          </button>
        )
      })}
    </div>
  )
}

// ── Askeleen infokortti: kuvaus + turvalinkit (sama sisältö jaetulla sivulla) ──
function AskelInfo({ askel }: { askel: { viiteId?: string; kuvaus?: string; linkki?: string | null; kuva?: string | null; nimi: string } }) {
  const { t } = useLanguage()
  const omaSivu = askel.viiteId && hasOwnEventPage({ id: askel.viiteId })
  if (!askel.kuvaus && !askel.linkki && !omaSivu && !askel.kuva) return null
  return (
    <div className="mt-2 space-y-2" onClick={(e) => e.stopPropagation()}>
      {askel.kuva && (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img src={askel.kuva} alt="" loading="lazy" className="w-full max-h-44 object-cover rounded-xl" />
      )}
      {askel.kuvaus && <p className="text-white/55 text-[12.5px] leading-relaxed">{askel.kuvaus}</p>}
      <div className="flex gap-3">
        {askel.linkki && (
          <a href={askel.linkki} target="_blank" rel="noopener noreferrer"
            className="text-[12.5px] font-black" style={{ color: 'var(--kor-vaalea)' }}>
            {t('common.more_info')} →
          </a>
        )}
        {omaSivu && (
          <a href={`/e/${encodeURIComponent(askel.viiteId!)}`} target="_blank" rel="noopener"
            className="text-[12.5px] font-black" style={{ color: 'var(--kor-vaalea)' }}>
            {t('detail.read_more')} →
          </a>
        )}
      </div>
    </div>
  )
}
