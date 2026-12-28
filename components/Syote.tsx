'use client'

// Puhelimen etusivun syöte: päivän tapahtumat isoina kortteina parhaasta
// alkaen (lib/syote), massalajit koostekortteina, lopussa koko lista.
// Kun päivänapin valikosta on valittu kellonaika, samat kortit näytetään
// kellon mukaan siitä hetkestä alkaen ("Seuraavaksi"), ja lista jatkuu
// huomiseen. Säännöt ja niiden perustelut: lib/syote.ts.

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Event } from '@/lib/types'
import { rakennaSyote, type Seuraavaksi, type SyoteKohde, type SyoteKooste, type KoosteId } from '@/lib/syote'
import { formatTime, tuntematonAika, httpsKuva } from '@/lib/utils'
import { formatEventDateNumeric, paivaOtsikkoLyhyt } from '@/lib/helsinki-time'
import { useLanguage } from '@/contexts/LanguageContext'
import type { TranslationKey } from '@/lib/i18n'
import { ListSheet } from '@/components/BottomSheet'
import SyoteKortti from '@/components/SyoteKortti'

const KOOSTEEN_OTSIKKO: Record<KoosteId, TranslationKey> = {
  visat: 'feed.quizzes', ilmaiset: 'feed.free', nayttelyt: 'feed.exhibitions',
}

interface Props {
  /** Näkymän tapahtumat aikajärjestyksessä (HomeClient baseEvents). */
  events: readonly Event[]
  /** Data on vielä osittaista (SSR-siemen tai pikatulos): koosteet ja
   *  lukumäärät odottavat koko dataa, kortit ovat jo lopulliset. */
  osittainen: boolean
  onOpen: (e: Event) => void
  onNaytaKaikki: () => void
  /** Näkymä kattaa useita päiviä: korteissa näkyy päivä. */
  naytaPaiva: boolean
  /** Sisältö, joka näytetään syötteen sisällä muutaman kortin jälkeen (✦ Tulossa -nosto). */
  valiin?: ReactNode
  /** Infokortti on auki syötteen päällä: korttien kuvia ei haeta sillä välin. */
  kuvatOdottavat?: boolean
  /** Järjestys "Seuraavaksi" (lib/syote rakennaSeuraavaksi): annettuna syöte
   *  näyttää nämä kortit alkamisjärjestyksessä eikä parhaasta alkaen. */
  seuraavaksi?: Seuraavaksi | null
  /** Huomisen tapahtumia haetaan vielä (Seuraavaksi jatkuu huomiseen). */
  huominenHaussa?: boolean
  /** Teksti, kun valitun hetken jälkeen ei ala mitään. */
  tyhjaTeksti?: string
  /** Tänään-näkymän päivä: kärkikortit saavat syyrivin (lib/syote karjenSyyt). */
  tanaan?: string
}

/** Syötteen rivi: kortti, kooste tai Seuraavaksi-listan "Huomenna"-väliotsikko. */
type Rivi = SyoteKohde | { tyyppi: 'huomenna'; paiva: string }

/** Monennenko kortin jälkeen `valiin` näytetään. */
const VALIIN_JALKEEN = 2
/** Kortteja piirretään aluksi näin monta ja lisää sitä mukaa kuin kävijä
 *  selaa. Kaikki 45 korttia kerralla tekivät etusivun HTML:stä ja
 *  DOM:sta turhan raskaan: useimmat näkevät vain ensimmäiset. Palvelimen
 *  HTML:ssä on sama määrä kuin selaimen ensimmäisessä piirrossa. */
const NAYTA_ALUKSI = 8
const NAYTA_LISAA = 10

export default function Syote({ events, osittainen, onOpen, onNaytaKaikki, naytaPaiva, valiin, kuvatOdottavat, seuraavaksi, huominenHaussa, tyhjaTeksti, tanaan }: Props) {
  const { t, lang } = useLanguage()
  const kohteet = useMemo((): Rivi[] => {
    if (!seuraavaksi) return rakennaSyote(events, { koosteet: !osittainen, tanaan })
    const eka = seuraavaksi.huomenna[0]
    return [
      ...seuraavaksi.tanaan,
      ...(eka ? [{ tyyppi: 'huomenna' as const, paiva: eka.e.startTime }, ...seuraavaksi.huomenna] : []),
    ]
  }, [events, osittainen, seuraavaksi, tanaan])
  const [avoin, setAvoin] = useState<KoosteId | null>(null)
  const avoinKooste = kohteet.find((k): k is SyoteKooste => k.tyyppi === 'kooste' && k.id === avoin) ?? null

  const rivinAika = (e: Event) => {
    const tiedossa = !e.startTimeApprox && !tuntematonAika(e.startTime)
    if (naytaPaiva) {
      const s = formatEventDateNumeric(e.startTime, lang === 'en' ? 'en' : 'fi')
      return tiedossa ? s : s.replace(/,?\s+(?:klo|at)\s.*$/, '')
    }
    const etu = t('feed.time_prefix')
    return tiedossa ? `${etu ? `${etu} ` : ''}${formatTime(e.startTime, lang)}` : ''
  }

  // Vaiheittainen piirto: lisää kortteja, kun loppu lähestyy ruutua.
  const [raja, setRaja] = useState(NAYTA_ALUKSI)
  const loppuRef = useRef<HTMLDivElement | null>(null)
  const korttejaYhteensa = useMemo(() => kohteet.filter((k) => k.tyyppi === 'tapahtuma').length, [kohteet])
  const kaikkiNakyvissa = raja >= korttejaYhteensa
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
    const out: typeof kohteet = []
    let n = 0
    for (const k of kohteet) {
      if (n >= raja) break
      out.push(k)
      if (k.tyyppi === 'tapahtuma') n++
    }
    return out
  }, [kohteet, raja])

  let kortteja = 0
  // Seuraavaksi-listan huomisen korteissa näkyy päivä ("to 17.12. klo 19.00"):
  // pelkkä kellonaika luettaisiin syvällä listassa tämän illan ajaksi.
  let huomisenPuolella = false
  const tyhjaSeuraavaksi = !!seuraavaksi && kohteet.length === 0
  return (
    <div>
      {tyhjaSeuraavaksi && (
        <p className="py-10 text-center text-[15px] font-medium" style={{ color: 'rgba(255,255,255,.62)' }}>
          {huominenHaussa ? t('feed.next_loading') : (tyhjaTeksti ?? t('feed.next_empty'))}
        </p>
      )}
      {nakyvat.map((k) => {
        if (k.tyyppi === 'huomenna') {
          huomisenPuolella = true
          return (
            <div key="huomenna" className="pt-1 pb-5">
              {seuraavaksi?.tanaan.length === 0 && <p className="text-[15px] font-medium pb-4" style={{ color: 'rgba(255,255,255,.62)' }}>{tyhjaTeksti ?? t('feed.next_empty')}</p>}
              <h2 className="text-[16px] font-bold text-white">
                <span aria-hidden style={{ color: 'var(--kor)' }}>✦ </span>{t('date.tomorrow')}
              </h2>
              <p className="text-[13px] font-medium mt-0.5" style={{ color: 'rgba(255,255,255,.62)' }}>{paivaOtsikkoLyhyt(k.paiva, lang === 'en' ? 'en' : 'fi')}</p>
            </div>
          )
        }
        if (k.tyyppi === 'kooste') return <KoosteKortti key={`kooste-${k.id}`} kooste={k} onAvaa={() => setAvoin(k.id)} naytaPaiva={naytaPaiva} />
        const i = kortteja++
        return (
          <div key={k.e.id}>
            <SyoteKortti event={k.e} kuva={k.kuva} syy={k.syy} onOpen={onOpen} ensimmainen={i === 0} naytaPaiva={naytaPaiva || huomisenPuolella} kuvatOdottavat={kuvatOdottavat} />
            {valiin && i === VALIIN_JALKEEN - 1 && <div className="syote-kortti">{valiin}</div>}
          </div>
        )
      })}

      {!kaikkiNakyvissa && <div ref={loppuRef} aria-hidden className="h-px" />}

      {huominenHaussa && !tyhjaSeuraavaksi && kaikkiNakyvissa && (
        <p className="pb-6 text-center text-[14px] font-medium" style={{ color: 'rgba(255,255,255,.62)' }}>{t('feed.next_loading')}</p>
      )}

      {/* Koko lista: syötteessä ei ole kaikkea, ja sen pitää näkyä */}
      {!osittainen && kaikkiNakyvissa && events.length > 0 && (
        <button type="button" onClick={onNaytaKaikki}
          className="w-full h-12 rounded-[16px] text-[15px] font-bold mb-2"
          style={{ background: 'rgba(var(--kor-rgb),.1)', border: '1px solid rgba(var(--kor-rgb),.55)', color: 'var(--kor-vaalea2)' }}>
          {t('feed.show_all').replace('{n}', String(events.length))} →
        </button>
      )}

      {/* Koosteen tapahtumat listana. Rivin napautus avaa infokortin listan
          PÄÄLLE: suljettaessa palataan listaan eikä syötteen alkuun. */}
      <ListSheet open={!!avoinKooste} onClose={() => setAvoin(null)}
        title={avoinKooste ? t(KOOSTEEN_OTSIKKO[avoinKooste.id]).replace('{n}', String(avoinKooste.tapahtumat.length)) : ''}
        rivit={(avoinKooste?.tapahtumat ?? []).map((e) => ({
          id: e.id,
          title: e.title,
          sub: [rivinAika(e), e.location?.name].filter(Boolean).join(' · '),
          onClick: () => onOpen(e),
        }))} />
    </div>
  )
}

function KoosteKortti({ kooste, onAvaa, naytaPaiva }: { kooste: SyoteKooste; onAvaa: () => void; naytaPaiva: boolean }) {
  const { t, lang } = useLanguage()
  const n = kooste.tapahtumat.length
  const otsikko = t(KOOSTEEN_OTSIKKO[kooste.id]).replace('{n}', String(n))
  // Neljä ERI kuvaa: sama kuva monella tapahtumalla (esim. monipäiväinen
  // tapahtuma päivittäin) piirtyi ruudukkoon neljästi ja rikkoi Reactin
  // avaimet (kuukausinäkymässä 28.12.2026). Alle neljällä kuvalla näytetään merkki.
  const kuvat = [...new Set(kooste.tapahtumat.map((e) => httpsKuva(e.image)).filter((u): u is string => !!u))].slice(0, 4)
  const paikat = [...new Set(kooste.tapahtumat.map((e) => e.location?.name).filter((p): p is string => !!p))]
  const ajat = kooste.tapahtumat.filter((e) => !e.startTimeApprox && !tuntematonAika(e.startTime)).map((e) => e.startTime).sort()
  const etu = t('feed.time_prefix')
  const aikavali = !naytaPaiva && ajat.length > 1
    ? `${etu ? `${etu} ` : ''}${formatTime(ajat[0], lang)}–${formatTime(ajat[ajat.length - 1], lang)}`
    : ''

  return (
    <article className="syote-kortti">
      <div className="flex items-center gap-2.5 py-2.5">
        <div aria-hidden className="w-9 h-9 rounded-full shrink-0 flex items-center justify-center text-[16px] tarinarengas">{kooste.emoji}</div>
        <div className="min-w-0">
          <p className="text-[14px] font-bold text-white leading-tight">{t('feed.collection')}</p>
          <p className="text-[13px] font-medium leading-tight mt-0.5" style={{ color: 'rgba(255,255,255,.62)' }}>{t('feed.events_n').replace('{n}', String(n))}</p>
        </div>
      </div>

      <button type="button" onClick={onAvaa} aria-label={otsikko}
        className={`relative block w-[calc(100%+2rem)] -mx-4 overflow-hidden ${kuvat.length >= 4 ? 'aspect-[4/3] grid grid-cols-2 grid-rows-2 gap-[3px]' : 'aspect-[2/1] flex items-center justify-center'}`}
        style={{ background: kuvat.length >= 4 ? '#0a0a0c' : 'linear-gradient(135deg,var(--kor-tumma1),var(--kor-tumma2))' }}>
        {kuvat.length >= 4
          ? kuvat.map((u) => (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img key={u} src={u} alt="" loading="lazy" decoding="async" className="w-full h-full min-h-0 object-cover" />
          ))
          : <span aria-hidden className="text-[84px] leading-none" style={{ filter: 'drop-shadow(0 6px 18px rgba(0,0,0,.45))' }}>{kooste.emoji}</span>}
        <span aria-hidden className="absolute right-3 bottom-3 min-w-10 h-10 px-3 rounded-full flex items-center justify-center text-[16px] font-bold text-white"
          style={{ background: 'var(--kor-nappi)', color: 'var(--kor-nappi-teksti)', boxShadow: '0 6px 20px rgba(0,0,0,.5)' }}>{n}</span>
      </button>

      {/* Kooste avautuu listaksi, ei infokortiksi: linkki kertoo sen. Sama
          hillitty tekstilinkki ja paikka kuin tapahtumakortin Liput-linkillä. */}
      <div className="flex justify-end">
        <button type="button" onClick={onAvaa}
          className="h-11 pl-3 text-[14px] font-semibold text-white">
          {t('feed.show_group').replace('{n}', String(n))} →
        </button>
      </div>

      <div className="pt-0.5 cursor-pointer" onClick={onAvaa}>
        {aikavali && <p className="text-[14px] font-semibold text-white leading-snug">{aikavali}</p>}
        <h2 className="text-[16px] font-bold text-white mt-1" style={{ lineHeight: 1.3 }}>{otsikko}</h2>
        {paikat.length > 0 && (
          <p className="text-[14px] font-medium mt-1" style={{ color: 'rgba(255,255,255,.62)' }}>
            📍 {paikat.slice(0, 3).join(', ')}{paikat.length > 3 ? ` ${t('feed.and_more').replace('{n}', String(paikat.length - 3))}` : ''}
          </p>
        )}
      </div>
    </article>
  )
}
