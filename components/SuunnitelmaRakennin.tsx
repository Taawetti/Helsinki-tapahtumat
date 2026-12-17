'use client'

// Suunnitelma-välilehden rakennin (puhelin): päivän valinta ja askeleen
// lisääminen SAMALLA SIVULLA. Säännöt ja mittaus: lib/suunnitelma-rakennin.
//
// - PaivaRivi: Tänään, Huomenna, seuraava lauantai ja Muu päivä (kalenteri).
//   Suunnitelma voidaan tehdä mille tahansa päivälle (omistaja 16.12.2026).
// - LisaaAskelSheet: viisi vaihtoehtoa (tapahtuma, ravintola, kahvila, baari,
//   oma askel) ja niiden listat. Lisäys sulkee arkin, ja käyttäjä on edelleen
//   suunnitelmassaan.
//
// Tapahtumalista on oletuksena sama valikoima kuin etusivun syötteessä kellon
// mukaan (lib/syote rakennaSeuraavaksi): ei kirjastojen kielikahviloita.
// Lajirivistä valittu laji näyttää kaikki sen lajin tapahtumat siltä päivältä.
// Ravintolat ovat lähellä illan tapahtumaa ja auki silloin, kun sinne ehtisi
// syömään. Ravintolalistassa on samanlainen keittiörivi (pizza, japanilainen
// ...): vain keittiöt, joita on tarjolla, ja valinta hakee kaikista ehdot
// täyttävistä ravintoloista, ei vain listan 20 parhaasta. Yli 15 min kävelyn
// päässä olevat paikat ovat listan lopussa otsikon "Kauempana" alla.

import { Fragment, useEffect, useMemo, useState } from 'react'
import type { Event, Restaurant } from '@/lib/types'
import {
  lisaaAskelKohtaan, tapahtumaAskel, ravintolaAskel, omaAskel, askeleenKesto, kloTunneiksi, tunnitKloksi,
  type Suunnitelma, type SovitettuAskel,
} from '@/lib/suunnitelma'
import {
  alkuTunti, tapahtumanKohta, aikaEnnen, paikkaPooli, poolinKeittiot, poolinBaarilajit, baarilajiOsuu, ehdotaPoolista, kauempanaPoolista, paaTapahtuma, paivanTapahtumat, KAHVILAN_KESTO_H,
  tapahtumaLajit, lajinTapahtumat, LAJI_ILMAINEN,
} from '@/lib/suunnitelma-rakennin'
import { KEITTIOLAJIT, BAARILAJIT } from '@/lib/ravintolalajit'
import { VIBES } from '@/lib/types'
import type { TranslationKey } from '@/lib/i18n'
import { rakennaSeuraavaksi } from '@/lib/syote'
import { tapahtumaHakuParams } from '@/lib/events-fetch'
import { onTulossa } from '@/lib/tulevat'
import { walkMinutesBetween } from '@/lib/group'
import { DUR_H } from '@/lib/group-scheduler'
import { helsinkiToday, helsinkiMinutesOfDay, paivaOtsikkoLyhyt } from '@/lib/helsinki-time'
import { addDays } from '@/lib/arvo-ilta'
import { formatTime, httpsKuva } from '@/lib/utils'
import { track } from '@/lib/track'
import { useLanguage } from '@/contexts/LanguageContext'
import BottomSheet from '@/components/BottomSheet'
import { Kalenteri } from '@/components/PaivaSheet'
import { ChevronDown } from 'lucide-react'

export type LisaaVaihe = 'valinta' | 'tapahtuma' | 'ravintola' | 'kahvila' | 'baari' | 'oma'

const PINTA = 'suunnitelma'

// ── Päivän valinta ──────────────────────────────────────────────────────────

/** Seuraava lauantai, joka ei ole tänään eikä huomenna (muuten se olisi
 *  rivillä kahdesti). */
function seuraavaLauantai(tanaan: string): string {
  for (let i = 2; i <= 8; i++) {
    const p = addDays(tanaan, i)
    if (new Date(`${p}T12:00:00Z`).getUTCDay() === 6) return p
  }
  return addDays(tanaan, 7)
}

const lyhytPaiva = (iso: string, lang: 'fi' | 'en') => {
  const [, k, p] = iso.split('-').map(Number)
  const vp = new Date(`${iso}T12:00:00Z`).getUTCDay()
  const nimi = (lang === 'en' ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] : ['su', 'ma', 'ti', 'ke', 'to', 'pe', 'la'])[vp]
  return lang === 'en' ? `${nimi} ${p}/${k}` : `${nimi} ${p}.${k}.`
}

/** @param tiivis  true = yksi nappi, joka avaa valinnat (täytetty suunnitelma:
 *    askeleet pysyvät ylhäällä). false = pikavalinnat näkyvissä (tyhjä sivu).
 *    Neljä nappia yhdellä rivillä katkaisi tekstin ("Huomen…"), joten
 *    pikavalinnat ovat kahdella rivillä. */
export function PaivaRivi({ paiva, onValitse, tiivis = false }: { paiva: string; onValitse: (paiva: string) => void; tiivis?: boolean }) {
  const { t, lang } = useLanguage()
  const kieli = lang === 'en' ? 'en' : 'fi'
  const [arkki, setArkki] = useState(false)
  const tanaan = helsinkiToday()
  const lauantai = seuraavaLauantai(tanaan)
  const pikat = [
    { p: tanaan, nimi: t('date.today') },
    { p: addDays(tanaan, 1), nimi: t('date.tomorrow') },
    { p: lauantai, nimi: lyhytPaiva(lauantai, kieli) },
  ]
  const pika = pikat.find((x) => x.p === paiva)
  const tyyli = (on: boolean) => on
    ? { background: 'var(--valittu)', color: 'var(--valittu-teksti)', border: 'var(--valittu-kehys)' }
    : { background: 'rgba(var(--vasta-rgb),.06)', border: '1px solid rgba(var(--vasta-rgb),.1)', color: 'rgb(var(--vasta-rgb))' }
  const luokka = 'h-12 px-2 rounded-2xl text-[16px] font-extrabold whitespace-nowrap'
  const valitse = (p: string) => { setArkki(false); onValitse(p) }
  const napit = (
    <>
      {pikat.map((x) => (
        <button key={x.p} type="button" onClick={() => valitse(x.p)} aria-pressed={x.p === paiva} className={luokka} style={tyyli(x.p === paiva)}>
          {x.nimi}
        </button>
      ))}
    </>
  )
  // Tänään ja Huomenna näyttävät myös päivämäärän: "Tänään · ke 16.12.".
  const valittuTeksti = pika && pika.p !== lauantai ? `${pika.nimi} · ${lyhytPaiva(paiva, kieli)}` : lyhytPaiva(paiva, kieli)
  return (
    <div>
      {tiivis ? (
        <button type="button" onClick={() => setArkki(true)} aria-haspopup="dialog"
          className="w-full h-12 px-4 rounded-2xl flex items-center gap-2.5 text-[16px] font-extrabold text-white"
          style={{ background: 'rgba(var(--vasta-rgb),.06)', border: '1px solid rgba(var(--vasta-rgb),.1)' }}>
          <span aria-hidden>📅</span>
          <span className="truncate">{valittuTeksti}</span>
          <ChevronDown size={18} className="ml-auto shrink-0 opacity-70" aria-hidden />
        </button>
      ) : (
        <>
          <p className="text-white font-black text-[20px] mb-3" style={{ letterSpacing: '-0.01em' }}>{t('plan.when')}</p>
          <div className="grid grid-cols-2 gap-2.5">
            {napit}
            <button type="button" onClick={() => setArkki(true)} aria-pressed={!pika} aria-haspopup="dialog" className={luokka} style={tyyli(!pika)}>
              {pika ? t('plan.other_day') : lyhytPaiva(paiva, kieli)}
            </button>
          </div>
        </>
      )}
      <BottomSheet open={arkki} onClose={() => setArkki(false)} title={t('plan.when')} maxHeight="90vh">
        <div className="px-4 pb-7 pt-1 space-y-4">
          {tiivis && <div className="grid grid-cols-3 gap-2">{napit}</div>}
          {arkki && <Kalenteri lang={kieli} valittu={paiva} onValitse={valitse} />}
        </div>
      </BottomSheet>
    </div>
  )
}

// ── Datan haku: yksi haku päivää kohden istunnossa ──────────────────────────

const tapahtumaHaut = new Map<string, Promise<Event[]>>()
function haeTapahtumat(paiva: string): Promise<Event[]> {
  let h = tapahtumaHaut.get(paiva)
  if (!h) {
    // Sama osoite kuin etusivun päivähaulla → osuu samaan välimuistiin.
    const params = paiva === helsinkiToday()
      ? tapahtumaHakuParams({ dateFilter: 'today', page: 1, municipality: 'helsinki' })
      : tapahtumaHakuParams({ dateFilter: 'custom', customDate: paiva, page: 1, municipality: 'helsinki' })
    h = fetch(`/api/events?${params}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { events?: Event[] }) => d.events ?? [])
      .catch((e) => { tapahtumaHaut.delete(paiva); throw e })
    tapahtumaHaut.set(paiva, h)
  }
  return h
}
let ravintolaHaku: Promise<Restaurant[]> | null = null
const haeRavintolat = () => (ravintolaHaku ??= fetch('/api/restaurants')
  .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
  .then((d: { restaurants?: Restaurant[] }) => d.restaurants ?? [])
  .catch((e) => { ravintolaHaku = null; throw e }))

type Haku<T> = { tila: 'haussa' } | { tila: 'virhe' } | { tila: 'valmis'; data: T }

/** Hakee kun `avain` on annettu; avaimen vaihtuessa näyttää latauksen. */
function useHaku<T>(avain: string | null, hae: () => Promise<T>): Haku<T> {
  const [tulos, setTulos] = useState<{ avain: string; haku: Haku<T> } | null>(null)
  useEffect(() => {
    if (!avain) return
    let peruttu = false
    hae()
      .then((data) => { if (!peruttu) setTulos({ avain, haku: { tila: 'valmis', data } }) })
      .catch(() => { if (!peruttu) setTulos({ avain, haku: { tila: 'virhe' } }) })
    return () => { peruttu = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hae on avaimen funktio
  }, [avain])
  return tulos && tulos.avain === avain ? tulos.haku : { tila: 'haussa' }
}

// ── Lisäysarkki ─────────────────────────────────────────────────────────────

interface SheetProps {
  vaihe: LisaaVaihe | null
  onVaihe: (v: LisaaVaihe | null) => void
  suunnitelma: Suunnitelma
  sovitetut: readonly SovitettuAskel[]
  /** Suunnitelman päivä VVVV-KK-PP (valitsematon = tämä päivä). */
  paiva: string
  /** Arkin avaushetki (ms): arkki on auki hetken, joten yksi lukema riittää.
   *  Annetaan ulkoa, koska kello luetaan napin painalluksessa. */
  nyt: number
  /** Oma askel lisätty: näkymä avaa sille kellonaikavalitsimen. */
  onOmaLisatty: (id: string) => void
  /** Listan lopun linkki koko valikoimaan. */
  onSiirryOsioon?: (osio: 'discover' | 'restaurants') => void
  /** Tapahtumalistan "Katso huomisen tapahtumat": vaihtaa suunnitelman päivän. */
  onVaihdaPaiva?: (paiva: string) => void
}

/** Tältä päivältä jäljellä näin vähän tapahtumia → tarjotaan huomista. */
const VAHAN_JALJELLA = 5

const kelloksi = (paiva: string, h: number) => {
  const d = new Date(`${paiva}T12:00:00`)
  d.setHours(Math.floor(h), Math.round((h % 1) * 60), 0, 0)
  return d
}

export function LisaaAskelSheet({ vaihe, onVaihe, suunnitelma, sovitetut, paiva, nyt, onOmaLisatty, onSiirryOsioon, onVaihdaPaiva }: SheetProps) {
  /** Tapahtumalistan valittu laji; null = syötteen oma valikoima. */
  const [laji, setLaji] = useState<string | null>(null)
  /** Ravintolalistan valittu keittiö; null = kaikki. */
  const [keittio, setKeittio] = useState<string | null>(null)
  const { t, lang } = useLanguage()
  const kieli = lang === 'en' ? 'en' : 'fi'
  const tanaan = paiva === helsinkiToday()
  const nytTunti = nyt ? helsinkiMinutesOfDay(new Date(nyt).toISOString()) / 60 : 0

  const tapahtumat = useHaku(vaihe === 'tapahtuma' ? paiva : null, () => haeTapahtumat(paiva))
  const paikkaVaihe = vaihe === 'ravintola' || vaihe === 'kahvila' || vaihe === 'baari'
  const ravintolat = useHaku(paikkaVaihe ? 'ravintolat' : null, haeRavintolat)

  const mukana = useMemo(() => new Set(suunnitelma.askeleet.flatMap((a) => (a.viiteId ? [a.viiteId] : []))), [suunnitelma.askeleet])

  // TAPAHTUMAT: syötteen oma valikoima kellon mukaan, tältä päivältä vain
  // vielä alkamattomat.
  const tapahtumaPohja = useMemo(() => {
    if (tapahtumat.tila !== 'valmis' || !nyt) return []
    const paivan = paivanTapahtumat(tapahtumat.data, paiva)
    return tanaan ? paivan.filter((e) => onTulossa(e, nyt)) : paivan
  }, [tapahtumat, paiva, tanaan, nyt])
  const lajit = useMemo(() => tapahtumaLajit(tapahtumaPohja), [tapahtumaPohja])
  // Valittu laji voi puuttua uudelta päivältä (päivä vaihtui arkin ollessa auki).
  const valittuLaji = laji && lajit.includes(laji) ? laji : null
  const tapahtumaRivit = useMemo(() => {
    if (valittuLaji) return lajinTapahtumat(tapahtumaPohja, valittuLaji)
    return rakennaSeuraavaksi(tapahtumaPohja, null, tanaan ? nyt : 0, { jatka: false, koosteet: false }).tanaan
      .flatMap((k) => (k.tyyppi === 'tapahtuma' ? [k.e] : []))
  }, [tapahtumaPohja, valittuLaji, tanaan, nyt])

  // PAIKAT: mihin kohtaan ja mille kellonajalle ravintola, kahvila tai baari
  // tulisi. `ennen` = askel, jonka eteen paikka menee (ruoka ennen illan
  // tapahtumaa, kahvila ennen päivän ensimmäistä askelta); null = loppuun.
  const paikkaSuunta = useMemo(() => {
    const askeleet = suunnitelma.askeleet
    const viimeinen = sovitetut[sovitetut.length - 1]
    const viimeisenLoppu = viimeinen ? (kloTunneiksi(viimeinen.klo) ?? 18) + askeleenKesto(viimeinen.askel) : null
    const sijainnillinen = [...askeleet].reverse().find((a) => a.lat != null && a.lon != null) ?? null
    const nimi = (a: typeof sijainnillinen) => (a ? (a.paikkaNimi ?? a.nimi) : null)
    const seuraavaTasavartti = Math.ceil((nytTunti + 0.5) * 4) / 4
    const ehtii = (klo: number, aikaisintaan: number) => klo >= aikaisintaan && (!tanaan || klo >= nytTunti + 0.25)
    const loppuun = (oletus: number, kestoH: number) => ({ ennen: null, klo: viimeisenLoppu ?? oletus, lahella: sijainnillinen, nimi: nimi(sijainnillinen), kestoH })

    if (vaihe === 'ravintola') {
      const paa = paaTapahtuma(askeleet)
      const alku = paa ? alkuTunti(paa.askel.ankkuriISO) : null
      if (paa && alku !== null) {
        const klo = aikaEnnen(alku, DUR_H.food, 8)
        const edessaRuoka = askeleet.slice(0, paa.indeksi).some((a) => a.rooli === 'ruoka' && (a.kestoH ?? DUR_H.food) >= DUR_H.food)
        if (ehtii(klo, 11) && !edessaRuoka) return { ennen: { indeksi: paa.indeksi, alku, sijainti: paa.askel }, klo, lahella: paa.askel, nimi: nimi(paa.askel), kestoH: DUR_H.food }
      }
      return loppuun(tanaan ? Math.max(seuraavaTasavartti, 12) : 18, DUR_H.food)
    }
    if (vaihe === 'kahvila') {
      // Kahvit ennen päivän ensimmäistä askelta, jos sinne ehtii.
      const eka = sovitetut[0]
      const alku = eka ? kloTunneiksi(eka.klo) : null
      if (eka && alku !== null) {
        const klo = aikaEnnen(alku, KAHVILAN_KESTO_H, 8)
        if (ehtii(klo, 8)) return { ennen: { indeksi: 0, alku, sijainti: eka.askel }, klo, lahella: eka.askel.lat != null ? eka.askel : sijainnillinen, nimi: nimi(eka.askel.lat != null ? eka.askel : sijainnillinen), kestoH: KAHVILAN_KESTO_H }
      }
      return loppuun(tanaan ? Math.max(seuraavaTasavartti, 10) : 14, KAHVILAN_KESTO_H)
    }
    return loppuun(tanaan ? Math.max(seuraavaTasavartti, 17) : 21, DUR_H.drinks)
  }, [vaihe, suunnitelma.askeleet, sovitetut, tanaan, nytTunti])

  const pooli = useMemo(() => {
    if (!paikkaVaihe || ravintolat.tila !== 'valmis') return []
    return paikkaPooli(ravintolat.data, {
      laji: vaihe === 'baari' ? 'drinkit' : vaihe === 'kahvila' ? 'kahvi' : 'ruoka',
      hetki: kelloksi(paiva, paikkaSuunta.klo),
      lahella: paikkaSuunta.lahella,
      ohita: mukana,
    })
  }, [paikkaVaihe, ravintolat, vaihe, paiva, paikkaSuunta, mukana])
  // Lajirivi ravintoloille (keittiöt) ja baareille (Cocktail, Olut, Pubit ...;
  // 17.12.2026, kun omistaja oli käynyt baarien lajit läpi). Kahviloilla ei
  // ole vielä luotettavia lajeja. Rivi näkyy vasta kun valittavaa on: yksi
  // laji olisi sama lista kuin Kaikki.
  const keittiot = useMemo(() => {
    const k = vaihe === 'ravintola' ? poolinKeittiot(pooli) : vaihe === 'baari' ? poolinBaarilajit(pooli) : []
    return k.length >= 2 ? k : []
  }, [vaihe, pooli])
  const valittuKeittio = keittio && keittiot.includes(keittio) ? keittio : null
  // Yli 15 min kävelyn päässä olevat: lähellä olevien alla otsikolla
  // "Kauempana", jotta mikään paikka ei jää piiloon (omistaja 17.12.2026).
  const [paikkaRivit, kaukaRivit] = useMemo(() => {
    const rajaus = valittuKeittio && vaihe === 'baari' ? baarilajiOsuu(valittuKeittio) : valittuKeittio
    return [ehdotaPoolista(pooli, rajaus), kauempanaPoolista(pooli, rajaus)]
  }, [pooli, valittuKeittio, vaihe])

  const avaa = (v: LisaaVaihe) => { track('category', { surface: PINTA, label: `lisaa:${v}` }); onVaihe(v) }
  const sulje = () => { setLaji(null); setKeittio(null); onVaihe(null) }

  function lisaaTapahtuma(e: Event) {
    lisaaAskelKohtaan(tapahtumaAskel(e), tapahtumanKohta(suunnitelma.askeleet, e.startTime), { paiva, pinta: PINTA })
    sulje()
  }
  function lisaaPaikka(r: Restaurant) {
    const askel = ravintolaAskel(r)
    if (vaihe === 'kahvila') askel.kestoH = KAHVILAN_KESTO_H
    if (paikkaSuunta.ennen) {
      // Paikka seuraavan askeleen eteen: aika lasketaan tämän paikan omasta
      // kävelymatkasta, jotta seuraavaan ehtii.
      const { indeksi, alku, sijainti } = paikkaSuunta.ennen
      askel.oletusKlo = tunnitKloksi(aikaEnnen(alku, paikkaSuunta.kestoH, walkMinutesBetween(r, sijainti)))
      lisaaAskelKohtaan(askel, indeksi, { paiva, pinta: PINTA })
    } else {
      lisaaAskelKohtaan(askel, undefined, { paiva, pinta: PINTA })
    }
    sulje()
  }

  const kloTeksti = (h: number) => { const k = tunnitKloksi(h); return kieli === 'en' ? k : k.replace(':', '.') }
  const otsikko = vaihe === 'tapahtuma' ? `${t('plan.sheet_events')} · ${paivaOtsikkoLyhyt(`${paiva}T12:00:00Z`, kieli)}`
    : vaihe === 'ravintola' ? (paikkaSuunta.nimi ? t('plan.sheet_food_near').replace('{paikka}', paikkaSuunta.nimi) : t('plan.sheet_food'))
    : vaihe === 'kahvila' ? (paikkaSuunta.nimi ? t('plan.sheet_cafes_near').replace('{paikka}', paikkaSuunta.nimi) : t('plan.sheet_cafes'))
    : vaihe === 'baari' ? (paikkaSuunta.nimi ? t('plan.sheet_bars_near').replace('{paikka}', paikkaSuunta.nimi) : t('plan.sheet_bars'))
    : vaihe === 'oma' ? t('plan.pick_own')
    : t('plan.sheet_add_title')
  const alaotsikko = paikkaVaihe ? t('plan.open_at').replace('{klo}', kloTeksti(paikkaSuunta.klo)) : undefined

  const rivi = 'w-full flex items-center gap-3 p-2 rounded-2xl text-left active:scale-[.99] transition-transform'
  const riviTyyli = { background: 'rgba(var(--vasta-rgb),.05)', border: '1px solid rgba(var(--vasta-rgb),.08)' }
  const plus = (
    <span aria-hidden className="shrink-0 w-11 h-11 rounded-full flex items-center justify-center text-[22px] font-black text-white"
      style={{ background: 'var(--kor-nappi)', color: 'var(--kor-nappi-teksti)' }}>+</span>
  )
  const lappu = 'shrink-0 h-11 px-4 rounded-full text-[15px] font-extrabold whitespace-nowrap'
  const lappuTyyli = (on: boolean) => on
    ? { background: 'var(--valittu)', color: 'var(--valittu-teksti)', border: 'var(--valittu-kehys)' }
    : { background: 'rgba(var(--vasta-rgb),.06)', border: '1px solid rgba(var(--vasta-rgb),.1)', color: 'rgba(var(--vasta-rgb),.85)' }
  const lappurivi = 'flex gap-2 overflow-x-auto -mx-4 px-4 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'
  const tila = (teksti: string) => <p className="py-10 text-center text-[16px] font-semibold" style={{ color: 'rgba(var(--vasta-rgb),.62)' }}>{teksti}</p>
  const linkki = (teksti: string, osio: 'discover' | 'restaurants') => onSiirryOsioon && (
    <button type="button" onClick={() => { sulje(); onSiirryOsioon(osio) }}
      className="w-full h-12 mt-1 rounded-2xl text-[15px] font-extrabold" style={{ border: '1px solid rgba(var(--kor-rgb),.4)', color: 'var(--kor-vaalea2)' }}>
      {teksti} →
    </button>
  )

  return (
    <BottomSheet open={vaihe !== null} onClose={sulje} title={otsikko} subtitle={alaotsikko} maxHeight="88vh">
      <div className="px-4 pb-7 pt-1 space-y-2">
        {vaihe === 'valinta' && (
          <div className="grid grid-cols-2 gap-2.5">
            {([['tapahtuma', '🎟', 'plan.pick_event'], ['ravintola', '🍽', 'plan.pick_food'], ['kahvila', '☕', 'plan.pick_cafe'], ['baari', '🍸', 'plan.pick_bar'], ['oma', '✏️', 'plan.pick_own']] as const).map(([v, emoji, avain]) => (
              <button key={v} type="button" onClick={() => avaa(v)}
                className={`flex flex-col items-center justify-center gap-2 min-h-[96px] rounded-[18px] active:scale-95 transition-transform ${v === 'oma' ? 'col-span-2 min-h-[72px] !flex-row' : ''}`}
                style={{ background: 'rgba(var(--vasta-rgb),.06)', border: '1px solid rgba(var(--vasta-rgb),.1)' }}>
                <span aria-hidden className="text-[30px] leading-none">{emoji}</span>
                <span className="text-[16px] font-extrabold text-white">{t(avain)}</span>
              </button>
            ))}
          </div>
        )}

        {vaihe === 'tapahtuma' && (
          tapahtumat.tila === 'haussa' || !nyt ? tila(`${t('discover.fetching_short')}`)
            : tapahtumat.tila === 'virhe' ? tila(t('plan.list_error'))
            : (
              <>
                {/* Lajirivi: vain lajit, joissa on tapahtumia tälle päivälle. */}
                {lajit.length > 0 && (
                  <div className={lappurivi}>
                    {[null, ...lajit].map((id) => {
                      const on = valittuLaji === id
                      const v = VIBES.find((x) => x.id === id)
                      const nimi = id === null ? t('common.all') : id === LAJI_ILMAINEN ? `🎁 ${t('discover.free_events')}` : v ? `${v.emoji} ${t(v.tKey as TranslationKey)}` : id
                      return (
                        <button key={id ?? 'kaikki'} type="button" aria-pressed={on}
                          onClick={() => { setLaji(id); if (id) track('category', { surface: PINTA, label: `laji:${id}` }) }}
                          className={lappu} style={lappuTyyli(on)}>
                          {nimi}
                        </button>
                      )
                    })}
                  </div>
                )}
                {tapahtumaRivit.length === 0 && tila(t('plan.no_events_day'))}
                {tapahtumaRivit.map((e) => {
                  const jo = mukana.has(e.id)
                  const kuva = httpsKuva(e.image)
                  const aika = alkuTunti(e.startTime) !== null && !e.startTimeApprox ? formatTime(e.startTime, lang) : ''
                  return (
                    <button key={e.id} type="button" disabled={jo} onClick={() => lisaaTapahtuma(e)} className={`${rivi} disabled:opacity-55`} style={riviTyyli}>
                      {kuva
                        /* eslint-disable-next-line @next/next/no-img-element */
                        ? <img src={kuva} alt="" loading="lazy" decoding="async" className="w-16 h-16 rounded-xl object-cover shrink-0" />
                        : <span aria-hidden className="w-16 h-16 rounded-xl shrink-0 flex items-center justify-center text-[26px]" style={{ background: 'rgba(var(--kor-rgb),.14)' }}>🎟</span>}
                      <span className="min-w-0 flex-1">
                        {aika && <span className="inline-block px-2 py-0.5 rounded-md text-[14px] font-black" style={{ background: '#fff', color: '#0a0a0f' }}>{aika}</span>}
                        <span className="block text-[16px] font-extrabold text-white leading-tight mt-1 line-clamp-2">{e.title}</span>
                        <span className="block text-[14px] font-medium truncate" style={{ color: 'rgba(var(--vasta-rgb),.6)' }}>📍 {e.location?.name}</span>
                      </span>
                      {jo ? <span className="shrink-0 px-2 text-[14px] font-extrabold" style={{ color: '#7fe8bc' }}>✓ {t('plan.added_short')}</span> : plus}
                    </button>
                  )
                })}
                {/* Illalla tältä päivältä on jäljellä vain muutama tapahtuma:
                    tyhjän suunnitelman voi siirtää suoraan huomiselle. Kun
                    suunnitelmassa on jo askelia, päivä on valittu eikä nappia
                    näytetä. */}
                {tanaan && onVaihdaPaiva && suunnitelma.askeleet.length === 0 && tapahtumaRivit.length < VAHAN_JALJELLA && (
                  <button type="button" onClick={() => onVaihdaPaiva(addDays(paiva, 1))}
                    className="w-full h-12 mt-1 rounded-2xl text-[15px] font-extrabold"
                    style={{ background: 'var(--kor-nappi)', color: 'var(--kor-nappi-teksti)' }}>
                    {t('plan.see_tomorrow')} →
                  </button>
                )}
                {linkki(t('plan.more_events'), 'discover')}
              </>
            )
        )}

        {paikkaVaihe && (
          ravintolat.tila === 'haussa' ? tila(t('discover.fetching_short'))
            : ravintolat.tila === 'virhe' ? tila(t('plan.list_error'))
            : (
              <>
                {/* Keittiörivi: vain keittiöt, joita on juuri silloin auki (tai
                    aukiolot tuntemattomia), lähellä tai kauempana. */}
                {keittiot.length > 0 && (
                  <div className={lappurivi}>
                    {[null, ...keittiot].map((id) => {
                      const on = valittuKeittio === id
                      const k = (vaihe === 'baari' ? BAARILAJIT : KEITTIOLAJIT).find((x) => x.id === id)
                      return (
                        <button key={id ?? 'kaikki'} type="button" aria-pressed={on}
                          onClick={() => { setKeittio(id); if (id) track('category', { surface: PINTA, label: `${vaihe === 'baari' ? 'baarilaji' : 'keittio'}:${id}` }) }}
                          className={lappu} style={lappuTyyli(on)}>
                          {k ? `${k.emoji} ${t(k.tKey)}` : t('common.all')}
                        </button>
                      )
                    })}
                  </div>
                )}
                {paikkaRivit.length === 0 && kaukaRivit.length === 0 && tila(t('plan.no_places'))}
                {[...paikkaRivit.map((e) => ({ ...e, kaukana: false })), ...kaukaRivit.map((e) => ({ ...e, kaukana: true }))].map(({ r, kavelyMin, kaukana }, i) => {
                  const kuva = httpsKuva(r.image)
                  const arvosana = r.googleRating ? `⭐ ${r.googleRating.toFixed(1).replace('.', kieli === 'en' ? '.' : ',')}` : ''
                  // Kauempana olevalle matka kilometreinä (kävelyarviosta 5 km/h):
                  // "78 min kävely" ei ole tieto, jonka perusteella valitaan.
                  const km = kaukana && kavelyMin !== undefined ? ((kavelyMin / 60) * 5).toFixed(1).replace('.', kieli === 'en' ? '.' : ',') : ''
                  const matka = !paikkaSuunta.lahella ? '' : kaukana ? `${km} km` : kavelyMin !== undefined ? t('plan.walk_min').replace('{n}', String(kavelyMin)) : t('plan.walk_next')
                  const otsikkoEnnen = kaukana && i === paikkaRivit.length
                  return (
                    <Fragment key={r.id}>
                    {otsikkoEnnen && (
                      <p className={`px-1 pb-1 text-[13px] font-extrabold uppercase ${paikkaRivit.length > 0 ? 'pt-4' : 'pt-1'}`} style={{ color: 'rgba(var(--vasta-rgb),.5)', letterSpacing: '.08em' }}>
                        {t('plan.farther')}
                      </p>
                    )}
                    <button type="button" onClick={() => lisaaPaikka(r)} className={rivi} style={riviTyyli}>
                      {kuva
                        /* eslint-disable-next-line @next/next/no-img-element */
                        ? <img src={kuva} alt="" loading="lazy" decoding="async" className="w-16 h-16 rounded-xl object-cover shrink-0" />
                        : <span aria-hidden className="w-16 h-16 rounded-xl shrink-0 flex items-center justify-center text-[26px]" style={{ background: 'rgba(var(--kor-rgb),.14)' }}>{vaihe === 'baari' ? '🍸' : vaihe === 'kahvila' ? '☕' : '🍽'}</span>}
                      <span className="min-w-0 flex-1">
                        <span className="block text-[16px] font-extrabold text-white leading-tight line-clamp-2">{r.name}</span>
                        <span className="block text-[14px] font-medium truncate mt-0.5" style={{ color: 'rgba(var(--vasta-rgb),.6)' }}>{[arvosana, matka].filter(Boolean).join(' · ')}</span>
                        {r.address && <span className="block text-[14px] font-medium truncate" style={{ color: 'rgba(var(--vasta-rgb),.45)' }}>📍 {r.address}</span>}
                      </span>
                      {plus}
                    </button>
                    </Fragment>
                  )
                })}
                {linkki(t('plan.more_places'), 'restaurants')}
              </>
            )
        )}

        {vaihe === 'oma' && <OmaLomake onLisaa={(nimi) => {
          const id = lisaaAskelKohtaan(omaAskel(nimi), undefined, { paiva, pinta: PINTA })
          sulje()
          if (id) onOmaLisatty(id)
        }} />}
      </div>
    </BottomSheet>
  )
}

function OmaLomake({ onLisaa }: { onLisaa: (nimi: string) => void }) {
  const { t } = useLanguage()
  const [nimi, setNimi] = useState('')
  const kelpaa = nimi.trim().length > 0
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (kelpaa) onLisaa(nimi) }} className="space-y-3">
      <input value={nimi} onChange={(e) => setNimi(e.target.value)} maxLength={80} autoFocus placeholder={t('plan.own_ph')}
        className="w-full h-14 px-4 rounded-2xl bg-white/6 border border-white/12 text-white text-[17px] font-bold placeholder:text-white/30 focus:outline-none focus:border-[color:var(--kor)]" />
      <button type="submit" disabled={!kelpaa}
        className="w-full h-14 rounded-2xl font-black text-white text-[16px] disabled:opacity-40"
        style={{ background: 'var(--kor-nappi)', color: 'var(--kor-nappi-teksti)' }}>
        {t('plan.own_add')} →
      </button>
    </form>
  )
}
