'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useDialogiFokus } from '@/hooks/useDialogiFokus'
import { useTaaksepain } from '@/hooks/useTaaksepain'
import { VIBES } from '@/lib/types'
import { useLanguage } from '@/contexts/LanguageContext'
import type { TranslationKey } from '@/lib/i18n'

interface Props {
  open: boolean
  active: string[]
  onToggle: (id: string) => void
  onClear: () => void
  onClose: () => void
  /** "Näytä kaikki tapahtumat" -CTA kun mitään ei ole valittu — avaa koko
   *  listan (aiemmin nappi vain sulki paneelin eikä tehnyt mitään, mitattu
   *  vika 25.8.2026). */
  onShowAll: () => void
  /** Lisäsisältö pääpainikkeen yläpuolelle (syöte-etusivu: Kaupunginosat ja Uutta). */
  alaosa?: ReactNode
  /** Puhelimen syöte-etusivu: yhdeksän laattaa näkyvissä, oppaat samassa
   *  ruudukossa, loput "Näytä kaikki" -napin takana (lib/lajivalikko).
   *  Ilman tätä valikko on ennallaan (työpöytä, hakusivut). */
  puhelin?: {
    karki: PuhelinLaatta[]
    loput: PuhelinLaatta[]
    onOpas: (slug: string) => void
  }
}

export interface PuhelinLaatta {
  /** 'laji:keikka' tai 'opas:pubivisat' */
  avain: string
  emoji: string
  nimi: string
}

export default function VibePanel({ open, active, onToggle, onClear, onClose, onShowAll, alaosa, puhelin }: Props) {
  const { t } = useLanguage()
  // Avattu lista pysyy auki koko käynnin ajan: joka etsi lajin napin takaa,
  // löytää sen seuraavalla kerralla suoraan.
  const [kaikki, setKaikki] = useState(false)
  const panelRef = useRef<HTMLDivElement>(null)
  // Fokus paneeliin + Tab-loukku + palautus (Escape sidottu alla erikseen).
  useDialogiFokus(open, panelRef)
  useTaaksepain(open, onClose)

  useEffect(() => {
    if (open) document.body.style.overflow = 'hidden'
    else document.body.style.overflow = ''
    return () => { document.body.style.overflow = '' }
  }, [open])

  useEffect(() => {
    if (!open) return
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [open, onClose])

  const n = active.length

  return (
    <>
      {/* Backdrop */}
      <div
        onClick={onClose}
        className="fixed inset-0 z-40 transition-opacity duration-300"
        style={{
          background: 'rgba(0,0,0,.72)',
          backdropFilter: 'blur(6px)',
          WebkitBackdropFilter: 'blur(6px)',
          opacity: open ? 1 : 0,
          pointerEvents: open ? 'all' : 'none',
        }}
      />

      {/* Panel. inert suljettuna: paneeli on aina DOM:issa (liukuanimaatio),
          ja ilman inertiä sen ~17 nappia jäivät Tab-järjestykseen näkymättöminä
          — pointerEvents:'none' ei estä näppäimistöfokusta. */}
      <div
        ref={panelRef}
        role="dialog"
        aria-modal={open || undefined}
        aria-label={t('vibes.title')}
        tabIndex={-1}
        inert={!open}
        className="fixed bottom-0 left-0 right-0 z-50 flex flex-col"
        style={{
          background: '#111118',
          borderRadius: '28px 28px 0 0',
          borderTop: '1px solid rgba(255,255,255,.1)',
          maxHeight: '90vh',
          transform: open ? 'translateY(0)' : 'translateY(100%)',
          transition: 'transform .32s cubic-bezier(.32,1,.3,1)',
          paddingBottom: 'env(safe-area-inset-bottom, 0)',
          pointerEvents: open ? 'all' : 'none',
        }}
      >
        {/* Drag handle */}
        <div
          className="absolute top-2.5 left-1/2 -translate-x-1/2 w-9 h-1 rounded-full"
          style={{ background: 'rgba(255,255,255,.18)' }}
        />

        {/* Header */}
        <div className="flex items-start justify-between px-5 pt-6 shrink-0">
          <div>
            <p className="font-black text-white text-xl" style={{ letterSpacing: '-0.03em' }}>
              {t('vibes.title')}
            </p>
            <p className="text-sm font-semibold mt-0.5" style={{ color: 'rgba(255,255,255,.45)' }}>
              {t('vibes.subtitle')}
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-11 h-11 md:w-9 md:h-9 rounded-full flex items-center justify-center text-base transition-all hover:bg-white/14"
            style={{ background: 'rgba(255,255,255,.08)', color: 'rgba(255,255,255,.5)' }}
          >
            ✕
          </button>
        </div>

        {/* PUHELIMEN SYÖTE-ETUSIVU: 9 laattaa, oppaat mukana, loput napista. */}
        {puhelin && (
          <div className="md:hidden overflow-y-auto flex-1 px-5 pt-5 pb-3">
            <div className="grid gap-2.5" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
              {[...puhelin.karki, ...(kaikki ? puhelin.loput : [])].map((l) => {
                const laji = l.avain.startsWith('laji:') ? l.avain.slice(5) : null
                const on = laji !== null && active.includes(laji)
                return (
                  <button key={l.avain} type="button" aria-pressed={laji !== null ? on : undefined}
                    onClick={() => (laji !== null ? onToggle(laji) : puhelin.onOpas(l.avain.slice(5)))}
                    className="flex flex-col items-center justify-center gap-2 min-h-[92px] py-3 rounded-[18px] transition-all active:scale-[.96]"
                    style={on
                      ? { background: 'var(--valittu)', border: 'var(--valittu-kehys)' }
                      : { background: 'rgba(255,255,255,.05)', border: '1.5px solid rgba(255,255,255,.08)' }}>
                    <span aria-hidden className="text-[28px] leading-none">{l.emoji}</span>
                    <span className="text-[14px] font-extrabold text-center leading-tight px-1" style={{ color: on ? '#fff' : 'rgba(255,255,255,.78)' }}>{l.nimi}</span>
                  </button>
                )
              })}
            </div>
            {!kaikki && puhelin.loput.length > 0 && (
              <button type="button" onClick={() => setKaikki(true)} aria-expanded={false}
                className="w-full h-[52px] mt-2.5 rounded-[16px] text-[15px] font-extrabold"
                style={{ border: '1px solid rgba(var(--kor-rgb),.4)', color: 'var(--kor-vaalea2)' }}>
                {t('rfeed.all_cats')} ({puhelin.karki.length + puhelin.loput.length}) <span aria-hidden>▾</span>
              </button>
            )}
          </div>
        )}

        {/* Vibe grid */}
        <div
          className={`${puhelin ? 'hidden md:grid' : 'grid'} gap-2.5 p-5 overflow-y-auto flex-1`}
          style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}
        >
          {/* "Kaikki"-tiili POISTETTU (omistaja 25.8.): alaosan iso
              "Näytä kaikki tapahtumat" hoitaa saman. Tilalla Ilmaiseksi —
              siirretty tänne etusivun leveästä napista. */}
          {(() => {
            const isFree = active.includes('ilmainen')
            return (
              <button
                onClick={() => onToggle('ilmainen')}
                className="flex flex-col items-center gap-2 py-4 rounded-[18px] transition-all active:scale-[.96]"
                style={isFree
                  ? { background: 'rgba(95,217,166,.14)', border: '1.5px solid rgba(95,217,166,.5)' }
                  : { background: 'rgba(255,255,255,.05)', border: '1.5px solid rgba(255,255,255,.08)' }
                }
              >
                <span
                  className="text-[28px] leading-none"
                  style={{
                    transform: isFree ? 'scale(1.18)' : 'scale(1)',
                    transition: 'transform .15s',
                    display: 'block',
                  }}
                >
                  🎁
                </span>
                <span
                  className="text-[12px] md:text-[11px] font-black text-center leading-tight px-1"
                  style={{ color: isFree ? '#7fe8bc' : 'rgba(255,255,255,.45)' }}
                >
                  {t('discover.free_events')}
                </span>
              </button>
            )
          })()}

          {VIBES.map((v) => {
            const isActive = active.includes(v.id)
            return (
              <button
                key={v.id}
                onClick={() => onToggle(v.id)}
                className="flex flex-col items-center gap-2 py-4 rounded-[18px] transition-all active:scale-[.96]"
                style={isActive
                  ? { background: 'rgba(var(--kor-rgb),.13)', border: '1.5px solid rgba(var(--kor-rgb),.45)' }
                  : { background: 'rgba(255,255,255,.05)', border: '1.5px solid rgba(255,255,255,.08)' }
                }
              >
                <span
                  className="text-[28px] leading-none"
                  style={{
                    transform: isActive ? 'scale(1.18)' : 'scale(1)',
                    transition: 'transform .15s',
                    display: 'block',
                  }}
                >
                  {v.emoji}
                </span>
                <span
                  className="text-[12px] md:text-[11px] font-black text-center leading-tight px-1"
                  style={{ color: isActive ? 'var(--kor-vaalea)' : 'rgba(255,255,255,.45)' }}
                >
                  {t(v.tKey as TranslationKey)}
                </span>
              </button>
            )
          })}
        </div>

        {/* Clear */}
        {n > 0 && (
          <div className="text-center py-1 shrink-0">
            <button
              onClick={onClear}
              className="text-sm font-bold px-4 py-2 rounded-xl transition-all hover:text-white/70"
              style={{ color: 'rgba(255,255,255,.35)' }}
            >
              {t('vibes.clear')}
            </button>
          </div>
        )}

        {alaosa && <div className="px-5 pb-3 shrink-0">{alaosa}</div>}

        {/* CTA */}
        <div className="px-5 pt-2 pb-6 shrink-0" style={{ borderTop: '1px solid rgba(255,255,255,.06)' }}>
          <button
            onClick={n === 0 ? onShowAll : onClose}
            className="w-full h-14 md:h-auto md:py-4 rounded-2xl font-black text-base text-white transition-all active:scale-[.98] hover:opacity-90"
            style={{
              background: 'var(--kor-nappi)', color: 'var(--kor-nappi-teksti)',
              boxShadow: '0 12px 32px -8px rgba(var(--kor-hehku-rgb),.55)',
              letterSpacing: '-0.01em',
            }}
          >
            {n === 0 ? t('vibes.show_all') : `${t('vibes.show_events')} · ${n} ${n > 1 ? t('vibes.categories') : t('vibes.category')}`}
          </button>
        </div>
      </div>
    </>
  )
}
