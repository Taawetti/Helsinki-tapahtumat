'use client'

// Päivän valinta yhdestä napista (puhelimen syöte-etusivu, 16.12.2026).
// Korvaa etusivun viiden päivänapin rivin: omistajan mukaan ylätaso oli
// puhelimella liian sekava ja rivit häiritsivät syötteen selaamista.
// Pikavalinnat ovat ENNEN kalenteria, koska pelkällä kalenterilla
// "Viikonloppu" ja "Illalla" olisi pitänyt valita päivä kerrallaan.
//
// KELLONAIKA (omistaja 16.12.2026). Yhden päivän näkymässä valikosta voi
// valita myös hetken, josta alkaen tapahtumat näytetään kellon mukaan: "Nyt"
// tai tasatunti. Valinta on täällä eikä etusivulla, jotta etusivu pysyy
// siistinä ("se joka haluaa tällä tavalla etsiä löytää sen"); etusivun oma
// kytkin hylättiin. Tunnit ovat yhden rivin takana (ks. Kellonaika alla).
// Säännöt: lib/syote rakennaSeuraavaksi.
//
// KOKO KUUKAUSI (omistaja 28.12.2026: "en saa valittua ... esim tammikuuta
// kokonaan ... vain yksi päivä kerrallaan"). Pikavalinnoissa on tämä ja
// seuraava kuukausi, ja kalenterin alla nappi, joka valitsee sen kuukauden,
// jota kalenteri näyttää. Säännöt: lib/kuukausivalinta.

import { useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import BottomSheet from '@/components/BottomSheet'
import { useLanguage } from '@/contexts/LanguageContext'
import type { DateFilter } from '@/lib/types'
import type { AlkaenKlo } from '@/lib/syote'
import { helsinkiToday } from '@/lib/helsinki-time'
import { KUUKAUDET, kuukausiVali, pikaKuukaudet, valittuKuukausi } from '@/lib/kuukausivalinta'

const PAIVAT = { fi: ['Ma', 'Ti', 'Ke', 'To', 'Pe', 'La', 'Su'], en: ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'] }

interface Props {
  open: boolean
  onClose: () => void
  dateFilter: DateFilter
  customDate: string
  /** Aikavälin loppu, kun valittuna on kokonainen kuukausi. */
  customDateEnd?: string
  onPika: (d: DateFilter) => void
  onPaiva: (iso: string) => void
  /** Kokonainen kuukausi (tai käynnissä olevan loppuosa) aikavälinä. */
  onKuukausi?: (alku: string, loppu: string) => void
  /** Valittu kellonaika; null = koko päivä. */
  alkaen: AlkaenKlo | null
  /** Valittavat tasatunnit; null = näkymässä on monta päivää, kellonaikaa ei kysytä. */
  tunnit: readonly number[] | null
  /** "Nyt" on valittavissa vain tämän päivän näkymässä. */
  naytaNyt: boolean
  onAlkaen: (klo: AlkaenKlo | null) => void
}

export default function PaivaSheet({ open, onClose, dateFilter, customDate, customDateEnd = '', onPika, onPaiva, onKuukausi, alkaen, tunnit, naytaNyt, onAlkaen }: Props) {
  const { t, lang } = useLanguage()
  const kieli = lang === 'en' ? 'en' : 'fi'
  const valinta = (on: boolean) => on
    ? { background: 'var(--valittu)', color: 'var(--valittu-teksti)', border: 'var(--valittu-kehys)' }
    : { background: 'rgba(255,255,255,.06)', border: '1px solid rgba(255,255,255,.1)' }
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
                  ? { background: 'var(--valittu)', color: 'var(--valittu-teksti)', border: 'var(--valittu-kehys)' }
                  : { background: 'rgba(255,255,255,.06)', border: '1px solid rgba(255,255,255,.1)' }}>
                {label}
              </button>
            )
          })}
        </div>
        {/* Kuukaudet lasketaan tämän päivän mukaan: piirretään vasta avattaessa. */}
        {open && onKuukausi && (() => {
          const tanaan = helsinkiToday()
          const valittu = valittuKuukausi(customDate, customDateEnd, tanaan)
          const kuut = pikaKuukaudet(tanaan)
          return (
            <div className={`grid gap-2.5 mt-2.5 ${kuut.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
              {kuut.map(({ y, m }) => {
                const vali = kuukausiVali(y, m, tanaan)
                if (!vali) return null
                const on = !!valittu && valittu.y === y && valittu.m === m
                return (
                  <button key={`${y}-${m}`} type="button" onClick={() => onKuukausi(vali.alku, vali.loppu)} aria-pressed={on}
                    className="h-[54px] rounded-2xl text-[17px] font-extrabold text-white" style={valinta(on)}>
                    🗓️ {KUUKAUDET[kieli][m]}
                  </button>
                )
              })}
            </div>
          )
        })()}
        {/* Tunnit lasketaan selaimen kellosta: piirretään vasta avattaessa.
            Oma komponentti, jotta rivi on joka avauksella kiinni. */}
        {open && tunnit && <Kellonaika alkaen={alkaen} tunnit={tunnit} naytaNyt={naytaNyt} onAlkaen={onAlkaen} />}
        <p className="mt-5 mb-2 text-[15px] font-bold" style={{ color: 'rgba(255,255,255,.62)' }}>{t('feed.pick_date')}</p>
        {/* Kalenteri piirretään vasta avattaessa: se lukee tämän päivän
            selaimen kellosta, eikä sen kuulu olla palvelimen HTML:ssä. */}
        {open && <Kalenteri lang={kieli} valittu={customDateEnd && customDateEnd !== customDate ? '' : customDate} onValitse={onPaiva}
          onKuukausi={onKuukausi} kuukausiTeksti={t('feed.whole_month')} />}
      </div>
    </BottomSheet>
  )
}

/** Kellonajan valinta yhden rivin takana. Ensimmäisessä mallissa kaikki
 *  tuntinapit olivat valikossa heti näkyvissä: keskipäivällä 13 nappia
 *  viiden päivänapin ja kalenterin välissä, ja omistaja piti sitä sekavana
 *  (16.12.2026). Useimmat avaavat valikon vain vaihtaakseen päivää, joten
 *  tunnit aukeavat vasta riviä napauttamalla. Kellotaulua ei tehty: tunti
 *  yhdellä napautuksella on nopeampi kuin viisarin veto, eikä minuutin
 *  tarkkuudesta ole hyötyä, kun tapahtumat alkavat tasalta tai puolelta. */
function Kellonaika({ alkaen, tunnit, naytaNyt, onAlkaen }: Pick<Props, 'alkaen' | 'tunnit' | 'naytaNyt' | 'onAlkaen'>) {
  const { t, lang } = useLanguage()
  const [auki, setAuki] = useState(false)
  const klo = (h: number) => `${h}${lang === 'en' ? ':' : '.'}00`
  const valinta = (on: boolean) => on
    ? { background: 'var(--valittu)', color: 'var(--valittu-teksti)', border: 'var(--valittu-kehys)' }
    : { background: 'rgba(255,255,255,.06)', border: '1px solid rgba(255,255,255,.1)' }
  const kloLuokka = 'h-12 rounded-2xl text-[17px] font-extrabold text-white'
  const arvo = alkaen === null ? t('feed.time_all') : alkaen === 'nyt' ? t('feed.time_now') : t('feed.time_from').replace('{klo}', klo(alkaen))
  return (
    <>
      <button type="button" onClick={() => setAuki((a) => !a)} aria-expanded={auki}
        className="mt-2.5 w-full h-[54px] px-4 rounded-2xl flex items-center gap-2 text-[17px] font-extrabold text-white"
        style={valinta(alkaen !== null)}>
        <span className="shrink-0">⏰ {t('feed.time_row')}</span>
        <span className="ml-auto min-w-0 truncate font-bold" style={{ color: alkaen !== null ? '#fff' : 'rgba(255,255,255,.62)' }}>{arvo}</span>
        <ChevronDown size={20} className={`shrink-0 opacity-70 transition-transform ${auki ? 'rotate-180' : ''}`} aria-hidden />
      </button>
      {auki && (
        <div role="group" aria-label={t('feed.time_title')} className="grid grid-cols-4 gap-2 mt-2">
          <button type="button" onClick={() => onAlkaen(null)} aria-pressed={alkaen === null}
            className={`${kloLuokka} ${naytaNyt ? 'col-span-2' : 'col-span-4'}`} style={valinta(alkaen === null)}>
            {t('feed.time_all')}
          </button>
          {naytaNyt && (
            <button type="button" onClick={() => onAlkaen('nyt')} aria-pressed={alkaen === 'nyt'}
              className={`${kloLuokka} col-span-2`} style={valinta(alkaen === 'nyt')}>
              {t('feed.time_now')}
            </button>
          )}
          {(tunnit ?? []).map((h) => (
            <button key={h} type="button" onClick={() => onAlkaen(h)} aria-pressed={alkaen === h}
              className={kloLuokka} style={valinta(alkaen === h)}>
              {klo(h)}
            </button>
          ))}
        </div>
      )}
    </>
  )
}

const iso = (y: number, m: number, d: number) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`

export function Kalenteri({ lang, valittu, onValitse, onKuukausi, kuukausiTeksti }: {
  lang: 'fi' | 'en'; valittu: string; onValitse: (iso: string) => void
  /** Annettuna kalenterin alle tulee nappi, joka valitsee näkyvän kuukauden kokonaan. */
  onKuukausi?: (alku: string, loppu: string) => void
  /** Napin teksti, {kk} = kuukauden nimi pienellä. */
  kuukausiTeksti?: string
}) {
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
  const kokoKuu = onKuukausi ? kuukausiVali(y, m, tanaan) : null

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
                ? { background: 'var(--valittu)', color: 'var(--valittu-teksti)', border: 'var(--valittu-kehys)' }
                : { color: '#fff', boxShadow: paiva === tanaan ? 'inset 0 0 0 1.5px rgba(var(--kor-rgb),.7)' : undefined }}>
              {d}
            </button>
          )
        })}
      </div>
      {onKuukausi && kokoKuu && (
        <button type="button" onClick={() => onKuukausi(kokoKuu.alku, kokoKuu.loppu)}
          className="mt-2 w-full h-12 rounded-2xl text-[16px] font-extrabold text-white"
          style={{ background: 'rgba(255,255,255,.06)', border: '1px solid rgba(255,255,255,.1)' }}>
          {(kuukausiTeksti ?? '{kk}').replace('{kk}', KUUKAUDET[lang][m].toLowerCase())} →
        </button>
      )}
    </div>
  )
}
