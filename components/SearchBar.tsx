'use client'

import { useRef, useEffect, useState } from 'react'
import { Search, X } from 'lucide-react'
import { SEARCH_SUGGESTIONS } from '@/lib/types'
import { useLanguage } from '@/contexts/LanguageContext'

export interface SearchHit {
  id: string
  name: string
  sub: string
}

interface Props {
  value: string
  onChange: (v: string) => void
  /** Tapahtumapaikat joilla on menoja — valinta avaa paikan koko listan. */
  venueHits?: SearchHit[]
  activityHits?: SearchHit[]
  restaurantHits?: SearchHit[]
  onSelectVenue?: (name: string) => void
  onSelectActivity?: (id: string) => void
  onSelectRestaurant?: (id: string) => void
  /** 'lg' = mobiilin yläpalkin kenttä (HANDOFF-mobiili §1): 48 px korkea,
   *  14 px kulmat, isompi hakuikoni. Oletus 'md' = työpöydän kenttä. */
  size?: 'md' | 'lg'
}

export default function SearchBar({
  value, onChange,
  venueHits = [], activityHits = [], restaurantHits = [],
  onSelectVenue, onSelectActivity, onSelectRestaurant,
  size = 'md',
}: Props) {
  const lg = size === 'lg'
  const inputRef = useRef<HTMLInputElement>(null)
  const [focused, setFocused] = useState(false)
  const { t } = useLanguage()

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault()
        inputRef.current?.focus()
      }
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [])

  const hasLocalHits = venueHits.length > 0 || activityHits.length > 0 || restaurantHits.length > 0

  return (
    <div className="relative w-full max-w-md">
      <Search size={lg ? 18 : 15} className={`absolute ${lg ? 'left-4 text-white/35' : 'left-3.5 text-white/30'} top-1/2 -translate-y-1/2 pointer-events-none`} />
      <input
        ref={inputRef}
        type="text"
        inputMode="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setTimeout(() => setFocused(false), 150)}
        placeholder={t('search.placeholder')}
        aria-label={t('search.placeholder')}
        className={`w-full border border-white/10 placeholder:text-white/30 focus:outline-none focus:border-[color:var(--kor)]/60 transition-all ${
          lg ? 'rounded-[14px] h-12 pl-11 pr-11 text-[15px]' : 'rounded-xl pl-9 pr-9 py-2.5 text-sm'
        }`}
        style={{
          color: '#fff',
          WebkitTextFillColor: '#fff',
          colorScheme: 'dark',
          background: 'rgba(255,255,255,0.07)',
        }}
      />
      {value && (
        <button
          onClick={() => onChange('')}
          className={`absolute ${lg ? 'right-1 w-11 h-11 flex items-center justify-center' : 'right-3'} top-1/2 -translate-y-1/2 text-white/30 hover:text-white/60 transition-colors`}
          aria-label={t('common.clear')}
        >
          <X size={14} />
        </button>
      )}

      {/* Local hits dropdown — activities & restaurants */}
      {focused && value && hasLocalHits && (
        <div className="absolute top-full left-0 right-0 md:right-auto md:w-[380px] mt-2 bg-[#131820] border border-white/10 rounded-xl shadow-2xl shadow-black/60 z-50 overflow-hidden">
          {/* TAPAHTUMAPAIKAT ENSIN — paikan nimen kirjoittanut haluaa
              todennäköisimmin paikan ohjelman, ei ravintolakorttia. */}
          {venueHits.length > 0 && (
            <>
              <p className="text-white/30 text-[11px] font-semibold uppercase tracking-widest px-4 pt-3 pb-1">
                {t('search.venues')}
              </p>
              {venueHits.map((h) => (
                <button
                  key={h.id}
                  onClick={() => onSelectVenue?.(h.name)}
                  className="w-full text-left px-4 py-2.5 text-sm text-white/70 hover:bg-white/5 hover:text-white transition-colors flex items-center justify-between gap-3"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Search size={12} className="text-white/20 shrink-0" />
                    <span className="truncate">{h.name}</span>
                  </span>
                  <span className="text-[10px] shrink-0" style={{ color: 'var(--kor-vaalea)' }}>{h.sub}</span>
                </button>
              ))}
            </>
          )}
          {activityHits.length > 0 && (
            <>
              <p className="text-white/30 text-[11px] font-semibold uppercase tracking-widest px-4 pt-3 pb-1">
                {t('nav.activities')}
              </p>
              {activityHits.map((h) => (
                <button
                  key={h.id}
                  onClick={() => onSelectActivity?.(h.id)}
                  className="w-full text-left px-4 py-2.5 text-sm text-white/70 hover:bg-white/5 hover:text-white transition-colors flex items-center justify-between gap-3"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Search size={12} className="text-white/20 shrink-0" />
                    <span className="truncate">{h.name}</span>
                  </span>
                  <span className="text-[10px] text-white/25 shrink-0">{h.sub}</span>
                </button>
              ))}
            </>
          )}
          {restaurantHits.length > 0 && (
            <>
              <p className="text-white/30 text-[11px] font-semibold uppercase tracking-widest px-4 pt-3 pb-1">
                {t('nav.restaurants')}
              </p>
              {restaurantHits.map((h) => (
                <button
                  key={h.id}
                  onClick={() => onSelectRestaurant?.(h.id)}
                  className="w-full text-left px-4 py-2.5 text-sm text-white/70 hover:bg-white/5 hover:text-white transition-colors flex items-center justify-between gap-3"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Search size={12} className="text-white/20 shrink-0" />
                    <span className="truncate">{h.name}</span>
                  </span>
                  <span className="text-[10px] text-white/25 shrink-0">{h.sub}</span>
                </button>
              ))}
            </>
          )}
        </div>
      )}

      {/* Suggestions dropdown — shown when input is empty */}
      {focused && !value && (
        <div className="absolute top-full left-0 right-0 md:right-auto md:w-[380px] mt-2 bg-[#131820] border border-white/10 rounded-xl shadow-2xl shadow-black/60 z-50 overflow-hidden">
          <p className="text-white/30 text-[11px] font-semibold uppercase tracking-widest px-4 pt-3 pb-1">
            {t('search.popular')}
          </p>
          {/* Näytetään käännettynä, mutta HAETAAN aina suomenkielisellä q:lla —
              tapahtumadata on suomeksi. */}
          {SEARCH_SUGGESTIONS.map((s) => (
            <button
              key={s.q}
              onClick={() => onChange(s.q)}
              className="w-full text-left px-4 py-2.5 text-sm text-white/60 hover:bg-white/5 hover:text-white transition-colors flex items-center gap-2"
            >
              <Search size={12} className="text-white/20 shrink-0" />
              {t(s.tKey)}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
