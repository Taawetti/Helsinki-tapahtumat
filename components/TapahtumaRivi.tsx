'use client'

// Tiivis tapahtumarivi puhelimen lajinäkymään ja hakutuloksiin.
//
// MIKSI. Syöte-etusivulta lajin valinnut päätyi vanhaan kahden sarakkeen
// ruudukkoon: otsikot katkesivat ("Leavings-Orkesteri: Varasteleva…") ja
// kortit olivat eri tyyliä kuin syöte (omistaja 16.12.2026: "menee siihen
// vanhaan näkymään"). Syötekorttia ei käytetä tässä, koska lajin valinnut
// tietää mitä hakee ja haluaa nähdä vaihtoehdot nopeasti: 22 keikkaa olisi
// syötteenä noin 20 ruudullista, riveinä noin 4, eli sama kuin ruudukko,
// mutta otsikko mahtuu kahdelle riville kokonaan.
//
// Rivi käyttää samoja osia kuin syötekortti: valkoinen kellonaikalappu,
// vihreä Ilmainen, punainen sydän. Koko rivi avaa infokortin.

import { useState } from 'react'
import { Heart } from 'lucide-react'
import type { Event } from '@/lib/types'
import { VIBES } from '@/lib/types'
import type { Sarjaryhma } from '@/lib/tapahtumaperhe'
import { httpsKuva, formatTime } from '@/lib/utils'
import { recordClick } from '@/lib/preferences'
import { useFavorites } from '@/contexts/FavoritesContext'
import { useLanguage } from '@/contexts/LanguageContext'
import { syotteenLaji, kortinAika } from '@/lib/syote'

const RIVI = 'flex items-center gap-3.5 py-3 border-b border-white/10'
const KUVA = 'w-[92px] h-[92px] rounded-[14px] shrink-0 overflow-hidden flex items-center justify-center'
const KUVATON = { background: 'linear-gradient(135deg,var(--kor-tumma1),var(--kor-tumma2))' }

interface Props {
  event: Event
  onOpen: (e: Event) => void
  /** Näkymä kattaa useita päiviä (haku, viikko): päivä näkyy kellonajan edessä. */
  naytaPaiva?: boolean
}

export default function TapahtumaRivi({ event: e, onOpen, naytaPaiva }: Props) {
  const { t, lang } = useLanguage()
  const { toggle, isFavorite } = useFavorites()
  const fav = isFavorite(e.id)
  // Tapahtuman oma kuva, muuten paikan kuva (lib/paikkakuvat), muuten lajin merkki.
  const src = httpsKuva(e.image) ?? httpsKuva(e.paikanKuva)
  const [rikki, setRikki] = useState<string | null>(null)
  const laji = VIBES.find((v) => v.id === syotteenLaji(e))
  const paikka = e.location?.name || e.location?.streetAddress || ''
  const aika = kortinAika(e, lang === 'en' ? 'en' : 'fi', t('feed.time_prefix'), !!naytaPaiva)
  const avaa = () => { recordClick(e); onOpen(e) }
  // Loppuunmyyty, ilmainen tai hinta: yksi lyhyt tieto paikan perään.
  const lisa = e.soldOut ? { teksti: t('detail.sold_out'), vari: '#f87171' }
    : e.isFree ? { teksti: t('common.free'), vari: '#34d399' }
    : e.price ? { teksti: e.price, vari: 'rgba(255,255,255,.62)' } : null

  return (
    <article className={RIVI}>
      <button type="button" onClick={avaa} className="flex items-center gap-3.5 min-w-0 flex-1 text-left">
        <span className={KUVA} style={src && rikki !== src ? { background: '#16161d' } : KUVATON}>
          {src && rikki !== src
            /* eslint-disable-next-line @next/next/no-img-element */
            ? <img src={src} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover" onError={() => setRikki(src)} />
            : <span aria-hidden className="text-[32px] leading-none">{laji?.emoji ?? '✦'}</span>}
        </span>
        <span className="min-w-0 flex-1">
          {aika && <span className="inline-block px-[9px] py-[2px] rounded-lg text-[16px] font-black whitespace-nowrap" style={{ background: '#fff', color: '#0a0a0f' }}>{aika}</span>}
          {/* line-clamp asettaa itse näyttötavan: block-luokka sen rinnalla
              kumosi katkaisun ja pitkä otsikko vei neljä riviä. */}
          <span className="text-[18px] font-black text-white mt-1.5 line-clamp-2" style={{ lineHeight: 1.2, letterSpacing: '-0.01em' }}>{e.title}</span>
          {/* Paikka ja hinta samalla rivillä: kellonajan vieressä hinta ei
              mahtunut, kun lapussa on myös päivä ("ke 16.12. klo 19.00").
              Paikka katkeaa ensin, hinta pysyy näkyvissä. */}
          <span className="flex items-baseline gap-1.5 min-w-0 mt-0.5 text-[15px]">
            {paikka && <span className="truncate min-w-0 font-medium" style={{ color: 'rgba(255,255,255,.62)' }}>{paikka}</span>}
            {paikka && lisa && <span aria-hidden style={{ color: 'rgba(255,255,255,.35)' }}>·</span>}
            {lisa && <span className="shrink-0 max-w-[55%] truncate font-bold" style={{ color: lisa.vari }}>{lisa.teksti}</span>}
          </span>
        </span>
      </button>
      <button type="button" onClick={() => toggle(e)} aria-label={t('detail.save_fav')} aria-pressed={fav}
        className="shrink-0 w-11 h-11 -mr-2 flex items-center justify-center rounded-[14px] transition-transform active:scale-90"
        style={{ color: fav ? '#ff5a7a' : 'rgba(255,255,255,.8)' }}>
        <Heart size={24} fill={fav ? 'currentColor' : 'none'} />
      </button>
    </article>
  )
}

/** Festivaalisarja, jonka näytökset ovat eri paikoissa, yhtenä rivinä
 *  (ks. components/SarjaKortti): napautus avaa näytösten listan. */
export function SarjaRivi({ ryhma, onOpen }: { ryhma: Sarjaryhma; onOpen: (r: Sarjaryhma) => void }) {
  const { t, lang } = useLanguage()
  const rivit = [...ryhma.tapahtumat].sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())
  const kuva = httpsKuva(rivit.find((e) => e.image)?.image)
  const alku = formatTime(rivit[0].startTime, lang)
  const loppu = formatTime(rivit[rivit.length - 1].startTime, lang)
  const paikat = [...new Set(rivit.map((e) => e.location?.name?.split(/[,/]/)[0].trim()).filter(Boolean))] as string[]
  return (
    <article className={RIVI}>
      <button type="button" onClick={() => onOpen(ryhma)} className="flex items-center gap-3.5 min-w-0 flex-1 text-left"
        aria-label={`${ryhma.nimi}: ${rivit.length} ${t('series.shows')}`}>
        <span className={KUVA} style={kuva ? { background: '#16161d' } : KUVATON}>
          {kuva
            /* eslint-disable-next-line @next/next/no-img-element */
            ? <img src={kuva} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover" />
            : <span aria-hidden className="text-[32px] leading-none">🎪</span>}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-extrabold truncate" style={{ color: '#fbbf24' }}>
            🎪 {rivit.length} {t('series.shows_today')} · {alku === loppu ? alku : `${alku}–${loppu}`}
          </span>
          <span className="text-[18px] font-black text-white mt-1.5 line-clamp-2" style={{ lineHeight: 1.2, letterSpacing: '-0.01em' }}>{ryhma.nimi}</span>
          <span className="block text-[15px] font-medium truncate mt-0.5" style={{ color: 'rgba(255,255,255,.62)' }}>
            {paikat.slice(0, 2).join(', ')}{paikat.length > 2 ? ` +${paikat.length - 2}` : ''}
          </span>
        </span>
      </button>
      <span aria-hidden className="shrink-0 w-11 text-center text-[20px]" style={{ color: 'rgba(255,255,255,.5)' }}>›</span>
    </article>
  )
}

/** Latauksen aikaiset tyhjät rivit: sama korkeus kuin oikeilla, ettei lista hypi. */
export function RiviSkeletonit({ n }: { n: number }) {
  return (
    <>
      {Array.from({ length: n }).map((_, i) => (
        <div key={i} className={RIVI} aria-hidden>
          <span className={`${KUVA} skeleton-shimmer`} />
          <span className="flex-1 space-y-2">
            <span className="block h-5 w-24 rounded-lg skeleton-shimmer" />
            <span className="block h-5 w-4/5 rounded-lg skeleton-shimmer" />
            <span className="block h-4 w-2/5 rounded-lg skeleton-shimmer" />
          </span>
        </div>
      ))}
    </>
  )
}
