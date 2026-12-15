'use client'

// Päivän valinta yhdestä napista (puhelimen syöte-etusivu, 16.12.2026).
// Korvaa etusivun viiden päivänapin rivin: omistajan mukaan ylätaso oli
// puhelimella liian sekava ja rivit häiritsivät syötteen selaamista.
// Pikavalinnat ovat ENNEN kalenteria, koska pelkällä kalenterilla
// "Viikonloppu" ja "Illalla" olisi pitänyt valita päivä kerrallaan.

import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import BottomSheet from '@/components/BottomSheet'
import { useLanguage } from '@/contexts/LanguageContext'
import type { DateFilter } from '@/lib/types'
import { helsinkiToday } from '@/lib/helsinki-time'

const KUUKAUDET = {
  fi: ['Tammikuu', 'Helmikuu', 'Maaliskuu', 'Huhtikuu', 'Toukokuu', 'Kesäkuu', 'Heinäkuu', 'Elokuu', 'Syyskuu', 'Lokakuu', 'Marraskuu', 'Joulukuu'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
}
const PAIVAT = { fi: ['Ma', 'Ti', 'Ke', 'To', 'Pe', 'La', 'Su'], en: ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'] }

interface Props {
  open: boolean
  onClose: () => void
  dateFilter: DateFilter
  customDate: string
  onPika: (d: DateFilter) => void
  onPaiva: (iso: string) => void
}

export default function PaivaSheet({ open, onClose, dateFilter, customDate, onPika, onPaiva }: Props) {
  const { t, lang } = useLanguage()
  const pikat: { d: DateFilter; label: string }[] = [
    { d: 'today', label: t('date.today') },
    { d: 'tonight', label: '🌙 ' + t('date.tonight_short') },
    { d: 'tomorrow', label: t('date.tomorrow') },
    { d: 'weekend', label: '🎉 ' + t('date.weekend') },
    { d: 'week', label: t('date.week_short') },
  ]
  return (
    <BottomSheet open={open} onClose={onClose} title={t('feed.date_title')} maxHeight="90vh">
      <div className="px-4 pb-7 pt-1">
        <div className="grid grid-cols-2 gap-2.5">
          {pikat.map(({ d, label }, i) => {
            const on = dateFilter === d && !customDate
            return (
              <button key={d} type="button" onClick={() => onPika(d)} aria-pressed={on}
                className={`h-[54px] rounded-2xl text-[17px] font-extrabold text-white ${i === 0 ? 'col-span-2' : ''}`}
                style={on
                  ? { background: 'linear-gradient(150deg,#6b76ff,#5059e6)' }
                  : { background: 'rgba(255,255,255,.06)', border: '1px solid rgba(255,255,255,.1)' }}>
                {label}
              </button>
            )
          })}
        </div>
        <p className="mt-5 mb-2 text-[15px] font-bold" style={{ color: 'rgba(255,255,255,.62)' }}>{t('feed.pick_date')}</p>
        {/* Kalenteri piirretään vasta avattaessa: se lukee tämän päivän
            selaimen kellosta, eikä sen kuulu olla palvelimen HTML:ssä. */}
        {open && <Kalenteri lang={lang === 'en' ? 'en' : 'fi'} valittu={customDate} onValitse={onPaiva} />}
      </div>
    </BottomSheet>
  )
}

const iso = (y: number, m: number, d: number) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`

function Kalenteri({ lang, valittu, onValitse }: { lang: 'fi' | 'en'; valittu: string; onValitse: (iso: string) => void }) {
  const tanaan = helsinkiToday()
  const [nakyma, setNakyma] = useState(() => {
    const [y, m] = (valittu || tanaan).split('-').map(Number)
    return { y, m: m - 1 }
  })
  const { y, m } = nakyma
  // Kalenterilaskenta UTC:ssä: pelkkiä päivämääriä, ei kellonaikoja, joten
  // selaimen aikavyöhyke ei voi siirtää viikonpäivää.
  const alkuVp = (new Date(Date.UTC(y, m, 1)).getUTCDay() + 6) % 7
  const paivia = new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
  const solut: (number | null)[] = [...Array(alkuVp).fill(null), ...Array.from({ length: paivia }, (_, i) => i + 1)]
  const [ty, tm] = tanaan.split('-').map(Number)
  const voiTaakse = y > ty || (y === ty && m > tm - 1)
  const siirra = (d: number) => setNakyma(({ y, m }) => { const k = m + d; return { y: y + Math.floor(k / 12), m: ((k % 12) + 12) % 12 } })

  return (
    <div className="rounded-2xl p-3" style={{ background: 'rgba(255,255,255,.04)', border: '1px solid rgba(255,255,255,.08)' }}>
      <div className="flex items-center justify-between mb-1">
        <button type="button" onClick={() => siirra(-1)} disabled={!voiTaakse} aria-label={lang === 'fi' ? 'Edellinen kuukausi' : 'Previous month'}
          className="w-11 h-11 flex items-center justify-center rounded-xl text-white disabled:opacity-25"><ChevronLeft size={22} /></button>
        <p className="text-[17px] font-extrabold text-white">{KUUKAUDET[lang][m]} {y}</p>
        <button type="button" onClick={() => siirra(1)} aria-label={lang === 'fi' ? 'Seuraava kuukausi' : 'Next month'}
          className="w-11 h-11 flex items-center justify-center rounded-xl text-white"><ChevronRight size={22} /></button>
      </div>
      <div className="grid grid-cols-7 text-center">
        {PAIVAT[lang].map((p) => <span key={p} className="py-1.5 text-[14px] font-bold" style={{ color: 'rgba(255,255,255,.5)' }}>{p}</span>)}
        {solut.map((d, i) => {
          if (d === null) return <span key={`t${i}`} />
          const paiva = iso(y, m, d)
          const mennyt = paiva < tanaan
          const on = paiva === valittu
          return (
            <button key={paiva} type="button" disabled={mennyt} onClick={() => onValitse(paiva)} aria-pressed={on}
              className="h-11 rounded-xl text-[17px] font-bold disabled:opacity-25"
              style={on
                ? { background: 'linear-gradient(150deg,#6b76ff,#5059e6)', color: '#fff' }
                : { color: '#fff', boxShadow: paiva === tanaan ? 'inset 0 0 0 1.5px rgba(107,118,255,.7)' : undefined }}>
              {d}
            </button>
          )
        })}
      </div>
    </div>
  )
}
