'use client'

// Tiivis ravintolarivi puhelimen lajinäkymään (esim. Pizza, Kaikki ravintolat).
//
// MIKSI. Vanha kahden sarakkeen kortti näytti kaiken kerralla: aukiolo,
// hintataso, tähdet, Time Out, nettisivu, kartta, puhelin ja reittiohjeet.
// Omistaja 16.12.2026: "tuntuu taas siltä että ei kuulu puhelinsovellukseen".
// Rivillä on vain se, minkä perusteella paikka valitaan: kuva, nimi, onko
// auki, tähdet ja hintataso, osoite ja matka. Kaikki muu on infokortissa,
// jonka rivin napautus avaa.

import { useState } from 'react'
import type { Restaurant } from '@/lib/types'
import { aukioloTieto } from '@/lib/poyta-poiminnat'
import { httpsKuva } from '@/lib/utils'
import { useLanguage } from '@/contexts/LanguageContext'

const PRICE_LABELS = ['', '€', '€€', '€€€', '€€€€']

interface Props {
  r: Restaurant
  /** Helsinki-kello (sama kuin syötteessä): aukiolo lasketaan tästä. */
  nyt: Date
  /** Lajin merkki kuvattomalle paikalle. */
  emoji: string
  /** Matka käyttäjästä valmiina tekstinä ("350 m"), jos sijainti on annettu. */
  etaisyys?: string | null
  /** Ketju: toimipisteiden määrä, näytetään osoitteen tilalla. */
  toimipisteita?: number
  /** Kiinni olevat rivit himmennetään "Kiinni nyt" -väliotsikon alla. */
  himmea?: boolean
  onOpen: () => void
}

export default function RavintolaRivi({ r, nyt, emoji, etaisyys, toimipisteita, himmea, onOpen }: Props) {
  const { t, lang } = useLanguage()
  const src = httpsKuva(r.image)
  const [rikki, setRikki] = useState<string | null>(null)
  const piste = (klo: string) => (lang === 'en' ? klo : klo.replace(':', '.'))
  const tieto = aukioloTieto(r.openingHours, nyt)
  // Sama sanamuoto ja värit kuin syötekortin tilamerkissä.
  const tila = tieto.tila === 'auki'
    ? (tieto.pian
      ? { teksti: t('hours.closing_soon'), vari: '#fbbf24' }
      : { teksti: tieto.klo ? t('rfeed.open_until').replace('{klo}', piste(tieto.klo)) : t('common.open'), vari: '#34d399' })
    : tieto.tila === 'kiinni'
      ? { teksti: tieto.klo ? `${t('hours.opens')} ${piste(tieto.klo)}` : t('common.closed'), vari: 'rgba(255,255,255,.6)' }
      : null
  // Arvostelujen määrä on infokortissa: rivillä se työnsi hintatason
  // ruudun ulkopuolelle ("Sulkeutuu pian · ⭐ 4,9 (542) ·…").
  const tahdet = r.googleRating ? `⭐ ${r.googleRating.toFixed(1).replace('.', lang === 'en' ? '.' : ',')}` : ''
  const hinta = r.priceRange ? PRICE_LABELS[r.priceRange] ?? '' : ''
  const lisat = [tahdet, hinta].filter(Boolean).join(' · ')
  const alarivi = toimipisteita && toimipisteita > 1
    ? `${toimipisteita} ${t('restaurants.locations')}`
    : [r.address, etaisyys].filter(Boolean).join(' · ')

  return (
    <article className="border-b border-white/10" style={himmea ? { opacity: 0.6 } : undefined}>
      <button type="button" onClick={onOpen} className="w-full flex items-center gap-3.5 py-3 text-left">
        <span className="w-[92px] h-[92px] rounded-[14px] shrink-0 overflow-hidden flex items-center justify-center"
          style={src && rikki !== src ? { background: '#16161d' } : { background: 'linear-gradient(135deg,var(--kor-tumma1),var(--kor-tumma2))' }}>
          {src && rikki !== src
            /* eslint-disable-next-line @next/next/no-img-element */
            ? <img src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" className="w-full h-full object-cover" onError={() => setRikki(src)} />
            : <span aria-hidden className="text-[32px] leading-none">{emoji}</span>}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[18px] font-black text-white truncate" style={{ lineHeight: 1.2, letterSpacing: '-0.01em' }}>{r.name}</span>
          {(tila || lisat) && (
            <span className="block text-[15px] font-semibold truncate mt-1">
              {tila && <span style={{ color: tila.vari }}>{tila.teksti}</span>}
              {lisat && <span style={{ color: 'rgba(255,255,255,.62)' }}>{tila ? ' · ' : ''}{lisat}</span>}
            </span>
          )}
          {alarivi && <span className="block text-[15px] font-medium truncate mt-0.5" style={{ color: 'rgba(255,255,255,.5)' }}>{alarivi}</span>}
        </span>
        <span aria-hidden className="shrink-0 text-[20px] pl-1" style={{ color: 'rgba(255,255,255,.35)' }}>›</span>
      </button>
    </article>
  )
}
