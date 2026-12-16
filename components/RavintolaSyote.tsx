'use client'

// Puhelimen ravintolasyöte: kellonaikaan sopivat paikat isoina kortteina,
// keittiöt koostekortteina. Sama korttirakenne kuin tapahtumasyötteessä
// (components/SyoteKortti): ylärivi, kuva reunasta reunaan, yksi pääpainike,
// iso tilamerkki, nimi, osoite, esittely. Säännöt: lib/ravintolasyote.ts.
// Napautus avaa SAMAN paikan infokortin kuin ennen (RestaurantDetailPanel).

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Restaurant } from '@/lib/types'
import { ravintolanKuva, kortinEsittely, type RavintolaKohde, type RavintolaKuva } from '@/lib/ravintolasyote'
import { aukioloTieto } from '@/lib/poyta-poiminnat'
import { primaryReason, reasonLabel } from '@/lib/restaurant-reasons'
import { REASON_STYLE } from '@/components/ReasonBadge'
import { httpsKuva } from '@/lib/utils'
import { ISON_KUVAN_MINIMI } from '@/lib/syote'
import { useLanguage } from '@/contexts/LanguageContext'

/** Sama ennakko kuin tapahtumakorteissa: kuva haetaan vasta ruudun lähellä. */
const KUVAN_ENNAKKO = '500px 0px'
const NAYTA_ALUKSI = 6
const NAYTA_LISAA = 8
const HINTA = ['', '€', '€€', '€€€', '€€€€']

export interface RavintolaSyoteProps {
  kohteet: readonly RavintolaKohde[]
  /** Helsingin kello (lib/opening-hours helsinkiNow), sama kuin poiminnoissa. */
  nyt: Date
  onOpen: (r: Restaurant) => void
  onKooste: (id: string) => void
  /** Kortin ylärivi: keittiön tai paikkatyypin nimi ja merkki. */
  laji: (r: Restaurant) => { emoji: string; nimi: string }
  /** Koostekortin kategoria. */
  kategoria: (id: string) => { emoji: string; nimi: string }
  etaisyys?: (r: Restaurant) => string | null
  /** Otsikko kuratoidun kärjen eteen ("Suosituimmat ruokapaikat"). */
  suosituimmatOtsikko: string
  /** Syötteen loppu: kategoriat ja koko lista. Näkyy, kun kaikki kortit on piirretty. */
  loppu?: ReactNode
}

export default function RavintolaSyote({ kohteet, nyt, onOpen, onKooste, laji, kategoria, etaisyys, suosituimmatOtsikko, loppu }: RavintolaSyoteProps) {
  // Vaiheittainen piirto kuten tapahtumasyötteessä: lisää kortteja, kun loppu lähestyy.
  const [raja, setRaja] = useState(NAYTA_ALUKSI)
  const loppuRef = useRef<HTMLDivElement | null>(null)
  const kortteja = useMemo(() => kohteet.filter((k) => k.tyyppi === 'paikka').length, [kohteet])
  const kaikkiNakyvissa = raja >= kortteja
  useEffect(() => {
    const el = loppuRef.current
    if (!el || kaikkiNakyvissa) return
    const io = new IntersectionObserver((osumat) => {
      if (osumat.some((o) => o.isIntersecting)) setRaja((r) => r + NAYTA_LISAA)
    }, { rootMargin: '1600px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [kaikkiNakyvissa, raja])
  const nakyvat = useMemo(() => {
    const out: RavintolaKohde[] = []
    let n = 0
    for (const k of kohteet) {
      if (n >= raja) break
      out.push(k)
      if (k.tyyppi === 'paikka') n++
    }
    return out
  }, [kohteet, raja])

  let i = 0
  return (
    <div>
      {nakyvat.map((k) => {
        if (k.tyyppi === 'valiotsikko') {
          return <h2 key="valiotsikko" className="text-[22px] font-black text-white pt-1 pb-3" style={{ letterSpacing: '-0.02em' }}>⭐ {suosituimmatOtsikko}</h2>
        }
        if (k.tyyppi === 'kooste') {
          return <RavintolaKooste key={`kooste-${k.id}`} kooste={k} tieto={kategoria(k.id)} onAvaa={() => onKooste(k.id)} />
        }
        const ensimmainen = i++ === 0
        return <RavintolaKortti key={k.r.id} r={k.r} nyt={nyt} onOpen={onOpen} laji={laji(k.r)} etaisyys={etaisyys?.(k.r) ?? null} ensimmainen={ensimmainen} />
      })}
      {!kaikkiNakyvissa && <div ref={loppuRef} aria-hidden className="h-px" />}
      {kaikkiNakyvissa && loppu}
    </div>
  )
}

function RavintolaKortti({ r, nyt, onOpen, laji, etaisyys, ensimmainen }: {
  r: Restaurant; nyt: Date; onOpen: (r: Restaurant) => void
  laji: { emoji: string; nimi: string }; etaisyys: string | null; ensimmainen: boolean
}) {
  const { t, lang } = useLanguage()
  const src = httpsKuva(r.image)
  const [kuva, setKuva] = useState<RavintolaKuva>(src ? ravintolanKuva(src) : 'ei')
  const [lahella, setLahella] = useState(ensimmainen)
  const kuvaAlue = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    const el = kuvaAlue.current
    if (lahella || !el) return
    const io = new IntersectionObserver((osumat) => {
      if (osumat.some((o) => o.isIntersecting)) setLahella(true)
    }, { rootMargin: KUVAN_ENNAKKO })
    io.observe(el)
    return () => io.disconnect()
  }, [lahella])

  const avaa = () => onOpen(r)
  const tieto = aukioloTieto(r.openingHours, nyt)
  const syy = primaryReason(r.reasons, nyt)
  const syyTyyli = syy ? (REASON_STYLE[syy.kind] ?? REASON_STYLE.timeout) : null
  const esittely = kortinEsittely(r, lang)
  const piste = (klo: string) => (lang === 'en' ? klo : klo.replace(':', '.'))

  // Tilamerkki: sama paikka ja koko kuin tapahtumakortin kellonaika.
  const tila = tieto.tila === 'auki'
    ? (tieto.pian
      ? { teksti: t('hours.closing_soon'), bg: '#fbbf24', fg: '#2b1d02' }
      : { teksti: tieto.klo ? t('rfeed.open_until').replace('{klo}', piste(tieto.klo)) : t('common.open'), bg: '#34d399', fg: '#062b1f' })
    : tieto.tila === 'kiinni'
      ? { teksti: tieto.klo ? `${t('hours.opens')} ${piste(tieto.klo)}` : t('common.closed'), bg: 'rgba(255,255,255,.14)', fg: '#fff' }
      : null

  const arvostelut = r.reviewCount
    ? (r.reviewCount > 999 ? `${(r.reviewCount / 1000).toFixed(1).replace('.', lang === 'en' ? '.' : ',')} ${t('restaurants.thousand_suffix')}` : String(r.reviewCount))
    : ''
  const osoite = [r.address, etaisyys].filter(Boolean).join(' · ')

  return (
    <article className="pb-7">
      {/* Laji ja alue */}
      <div onClick={avaa} className="flex items-center gap-2.5 py-2.5 cursor-pointer">
        <div aria-hidden className="w-10 h-10 rounded-full shrink-0 flex items-center justify-center text-[19px]"
          style={{ background: 'linear-gradient(150deg,#6b76ff,#5059e6)' }}>{laji.emoji}</div>
        <div className="min-w-0">
          <p className="text-[16px] font-extrabold text-white leading-tight truncate">{laji.nimi}</p>
          {(r.priceRange || r.googleRating) && (
            <p className="text-[15px] font-medium leading-tight mt-0.5" style={{ color: 'rgba(255,255,255,.62)' }}>
              {[r.googleRating ? `⭐ ${r.googleRating.toFixed(1).replace('.', lang === 'en' ? '.' : ',')}${arvostelut ? ` (${arvostelut})` : ''}` : '', r.priceRange ? HINTA[r.priceRange] : ''].filter(Boolean).join(' · ')}
            </p>
          )}
        </div>
      </div>

      {/* Kuva-alue, reunasta reunaan */}
      <div ref={kuvaAlue} onClick={avaa}
        className={`relative -mx-4 overflow-hidden cursor-pointer select-none ${kuva === 'iso' ? 'aspect-[4/3]' : 'aspect-[2/1] flex items-center justify-center'}`}
        style={{ background: kuva === 'ei' ? 'linear-gradient(135deg,#2a2f6b,#141633)' : '#16161d' }}>
        {src && lahella && kuva === 'iso' && (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img src={src} alt="" className="absolute inset-0 w-full h-full object-cover"
            loading="eager" fetchPriority={ensimmainen ? 'high' : undefined} decoding="async" referrerPolicy="no-referrer"
            onLoad={(ev) => { if (ev.currentTarget.naturalWidth > 0 && ev.currentTarget.naturalWidth < ISON_KUVAN_MINIMI) setKuva('pieni') }}
            onError={() => setKuva('ei')} />
        )}
        {src && lahella && kuva === 'pieni' && (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt="" aria-hidden loading="lazy" decoding="async" referrerPolicy="no-referrer"
              className="absolute -inset-6 w-[calc(100%+48px)] h-[calc(100%+48px)] max-w-none object-cover"
              style={{ filter: 'blur(22px) brightness(.5) saturate(1.2)' }} />
            {/* Kiinteä 4:3-kehys ja rajaus: pystykuvakin täyttää kehyksen, ja
                jokainen kortti on saman muotoinen. Kehys on noin 224 pistettä
                leveä, jolloin 408 px:n kuva pysyy terävänä. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer"
              className="relative h-[86%] aspect-[4/3] object-cover rounded-xl"
              style={{ boxShadow: '0 8px 30px rgba(0,0,0,.5)' }}
              onError={() => setKuva('ei')} />
          </>
        )}
        {kuva === 'ei' && <span aria-hidden className="text-[84px] leading-none" style={{ filter: 'drop-shadow(0 6px 18px rgba(0,0,0,.45))' }}>{laji.emoji}</span>}
        {syy && syyTyyli && (
          <span className="absolute left-3 top-3 max-w-[78%] truncate px-3 py-1.5 rounded-xl text-[15px] font-extrabold"
            style={{ background: 'rgba(10,10,14,.82)', color: syyTyyli.fg, border: `1px solid ${syyTyyli.bd}` }}>
            {reasonLabel(syy, t, lang)}
          </span>
        )}
      </div>

      {/* Tilamerkki ja pääpainike samalla rivillä */}
      <div className="flex items-center justify-between gap-3 pt-2.5">
        <div onClick={avaa} className="min-w-0 flex-1 cursor-pointer min-h-[46px] flex items-center">
          {tila && <span className="whitespace-nowrap px-[11px] py-[3px] rounded-[9px] text-[19px] font-black" style={{ background: tila.bg, color: tila.fg }}>{tila.teksti}</span>}
        </div>
        <button type="button" onClick={avaa}
          className="shrink-0 h-[46px] px-[18px] rounded-full flex items-center text-[16px] font-extrabold"
          style={{ background: 'rgba(107,118,255,.1)', border: '1.5px solid rgba(107,118,255,.5)', color: '#c9cdff' }}>
          {t('rfeed.view_place')} →
        </button>
      </div>

      {/* Tiedot */}
      <div onClick={avaa} className="pt-1 cursor-pointer">
        <h2 className="text-[23px] font-black text-white mt-1.5 mb-1" style={{ lineHeight: 1.18, letterSpacing: '-0.01em' }}>{r.name}</h2>
        {osoite && <p className="text-[17px] font-semibold truncate" style={{ color: 'rgba(255,255,255,.62)' }}>📍 {osoite}</p>}
        {esittely && <p className="text-[16px] mt-2 line-clamp-2" style={{ color: 'rgba(255,255,255,.78)', lineHeight: 1.4 }}>{esittely}</p>}
      </div>
    </article>
  )
}

function RavintolaKooste({ kooste, tieto, onAvaa }: {
  kooste: Extract<RavintolaKohde, { tyyppi: 'kooste' }>
  tieto: { emoji: string; nimi: string }
  onAvaa: () => void
}) {
  const { t } = useLanguage()
  const kuvat = kooste.kuvat.map((u) => httpsKuva(u)).filter((u): u is string => !!u)
  return (
    <article className="pb-7">
      <div className="flex items-center gap-2.5 py-2.5">
        <div aria-hidden className="w-10 h-10 rounded-full shrink-0 flex items-center justify-center text-[19px]"
          style={{ background: 'linear-gradient(150deg,#6b76ff,#5059e6)' }}>{tieto.emoji}</div>
        <div className="min-w-0">
          <p className="text-[16px] font-extrabold text-white leading-tight">{t('feed.collection')}</p>
          <p className="text-[15px] font-medium leading-tight mt-0.5" style={{ color: 'rgba(255,255,255,.62)' }}>{t('rfeed.places_n').replace('{n}', String(kooste.lkm))}</p>
        </div>
      </div>

      <button type="button" onClick={onAvaa} aria-label={tieto.nimi}
        className="relative block w-[calc(100%+2rem)] -mx-4 overflow-hidden aspect-[4/3] grid grid-cols-2 grid-rows-2 gap-[3px]"
        style={{ background: '#0a0a0c' }}>
        {kuvat.map((u) => (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img key={u} src={u} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" className="w-full h-full min-h-0 object-cover" />
        ))}
        <span aria-hidden className="absolute right-3 bottom-3 min-w-14 h-14 px-3.5 rounded-full flex items-center justify-center text-[26px] font-black text-white"
          style={{ background: 'linear-gradient(150deg,#6b76ff,#5059e6)', boxShadow: '0 6px 20px rgba(0,0,0,.5)' }}>{kooste.lkm}</span>
      </button>

      <button type="button" onClick={onAvaa}
        className="mt-2.5 w-full h-[52px] rounded-2xl text-[17px] font-extrabold text-white"
        style={{ background: 'linear-gradient(150deg,#6b76ff,#5059e6)' }}>
        {t('feed.show_group').replace('{n}', String(kooste.lkm))} →
      </button>

      <div className="pt-2.5">
        {kooste.auki !== null && kooste.auki > 0 && (
          <span className="inline-block px-[11px] py-[3px] rounded-[9px] text-[19px] font-black" style={{ background: '#34d399', color: '#062b1f' }}>
            {t('rfeed.open_n').replace('{n}', String(kooste.auki))}
          </span>
        )}
        <h2 className="text-[23px] font-black text-white mt-2.5 mb-1" style={{ lineHeight: 1.18, letterSpacing: '-0.01em' }}>{tieto.emoji} {tieto.nimi}</h2>
      </div>
    </article>
  )
}
