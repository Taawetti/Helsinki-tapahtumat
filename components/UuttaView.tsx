'use client'

// Uutta Helsingissä -VÄLILEHTI sovelluksen sisällä. Omistajan linjaus: sama
// sisältö kuin /uutta-helsingissa-sivulla, mutta muut navigointinapit pysyvät
// näkyvissä — ei siirrytä "omalle sivulle". Data haetaan /api/uutta:sta
// (sama kokoaminen, sama välimuisti kuin SEO-sivulla).

import { useEffect, useMemo, useState } from 'react'
import { rajaaRuokapaikkoihin, tamanKuunMaara, RUOKALAJIT, type NewInHelsinki } from '@/lib/new-in-helsinki'
import NewInHelsinkiView, { type FilterKind } from '@/components/NewInHelsinkiView'
import { helsinkiToday } from '@/lib/helsinki-time'
import { useLanguage } from '@/contexts/LanguageContext'

const RUOKA_NAPIT: readonly FilterKind[] = ['all', ...RUOKALAJIT]

export default function UuttaView({ onTakaisin, rajaus }: {
  onTakaisin?: () => void
  /** 'ruoka' = avattu ravintolasivulta: vain ravintolat, kahvilat ja baarit,
   *  ei näyttelyitä, tekemistä, kauppoja eikä uutiskaistaa (omistaja
   *  16.12.2026). Ilman rajausta koko näkymä. */
  rajaus?: 'ruoka'
} = {}) {
  const { t } = useLanguage()
  const [kaikki, setData] = useState<NewInHelsinki | null>(null)
  const [error, setError] = useState(false)
  const data = useMemo(() => (kaikki && rajaus === 'ruoka' ? rajaaRuokapaikkoihin(kaikki) : kaikki), [kaikki, rajaus])
  // Kuluva kuukausi selaimen kellosta: data on jo ladattu, kun tämä näkyy.
  const tassaKuussa = data ? tamanKuunMaara(data, helsinkiToday().slice(0, 7)) : 0

  useEffect(() => {
    fetch('/api/uutta')
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() })
      .then((d) => setData(d.uutta ?? null))
      .catch(() => setError(true))
  }, [])

  return (
    <main className="max-w-6xl mx-auto px-4 pt-4 pb-24 space-y-5">
      {/* Avattu syötteen kortista (puhelin): näkymä ei ole alavalikossa, joten
          takaisin pääsee tästä tai paluueleellä. */}
      {onTakaisin && (
        <button type="button" onClick={onTakaisin}
          className="md:hidden flex items-center gap-1.5 h-11 px-4 rounded-full text-[14px] font-black text-white/85"
          style={{ background: 'rgba(255,255,255,.06)', border: '1px solid rgba(255,255,255,.1)' }}>
          ← {t('common.back')}
        </button>
      )}
      <div className="mobiili-cq">
        <p className="text-white/30 text-[11px] font-black uppercase tracking-[.2em] mb-0.5">HELSINKI</p>
        <h1 className="font-black text-white leading-none text-[clamp(1.8rem,6cqw,3rem)] md:text-[clamp(1.8rem,6vw,3rem)]" style={{ letterSpacing: '-0.03em' }}>
          {rajaus === 'ruoka' ? t('uutta.title_food') : t('uutta.title')}
        </h1>
        {data && (
          <p className="text-white/45 text-[13px] font-bold mt-2">
            {tassaKuussa > 0 ? `${tassaKuussa} ${t('uutta.new_places_month')}` : t('uutta.subtitle_fallback')}
            {data.upcoming.length > 0 ? ` · ${data.upcoming.length} ${t('uutta.count_upcoming')}` : ''}
          </p>
        )}
      </div>

      {/* Latausruutu — sama muoto kuin valmis näkymä, ei hyppäystä */}
      {!data && !error && (
        <div className="space-y-4">
          <div className="rounded-[22px] skeleton-shimmer" style={{ aspectRatio: '16/9' }} />
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="rounded-xl skeleton-shimmer" style={{ height: 96 }} />
          ))}
        </div>
      )}
      {error && (
        <p className="text-white/40 text-sm py-8 text-center">
          {t('uutta.load_error')}
        </p>
      )}

      {data && <NewInHelsinkiView key={rajaus ?? 'kaikki'} data={data} lajit={rajaus === 'ruoka' ? RUOKA_NAPIT : undefined} />}
    </main>
  )
}
