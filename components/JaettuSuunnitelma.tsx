'use client'

// Jaetun suunnitelman klienttiosat: askellista, yksi nappi "Avaa
// sovelluksessa" ja tekijän oma poistolinkki (poistoavain selaimen
// localStoragessa).
//
// SIVU ON YKSI KORTTI JA YKSI NAPPI (omistaja 16.12.2026: "selkeä
// korttimainen ... yksi nappi joka vie sovellukseen"). Ennen sivulla oli
// tunnuslukumerkit, kartta, Reittiohjeet, kaksi nappia, kaksi selitystekstiä
// ja sivuston 25 linkin alatunniste. Kartan ja reittiohjeet kaveri saa
// sovelluksesta, jonne nappi vie hänet tämän saman suunnitelman kanssa.

import { useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { X } from 'lucide-react'
import { tuoSuunnitelma, lueSuunnitelma, lueSuunnitelmat, vaihdaSuunnitelma, tunnitKloksi, KULKUTAPA_META, type SuunnitelmaAskel, type AskelRooli, type Kulkutapa } from '@/lib/suunnitelma'
import { openIntervalsForDate } from '@/lib/opening-hours'
import { formatDateRange } from '@/lib/utils'
import { useLanguage } from '@/contexts/LanguageContext'
import { useDialogiFokus } from '@/hooks/useDialogiFokus'
import { useTaaksepain } from '@/hooks/useTaaksepain'
import { track } from '@/lib/track'
import { AVAA_VALILEHTI_AVAIN } from '@/lib/avaa-valilehti'

export interface JaettuAskelDTO {
  tyyppi: string
  nimi: string
  osoite?: string
  lat?: number
  lon?: number
  kuva?: string | null
  klo?: string
  kavelyMin?: number
  rooli?: string
  kestoH?: number
  kulkutapa?: string
  ankkuriISO?: string
  loppuISO?: string
  kuvaus?: string
  linkki?: string | null
  aukiolot?: string
  paikkaNimi?: string
  hinta?: string
  tyyppiNimike?: string
  puhelin?: string
  arvosana?: number
  arvosteluja?: number
}

const ROOLI_EMOJI: Record<string, string> = {
  tekeminen: '🧭', ruoka: '🍽', drinkit: '🍸', ohjelma: '🎟',
}

/** Aukiolorivi SUUNNITELMAN PÄIVÄLLE (ei "tänään") — vastaanottaja katsoo
 *  korttia usein eri päivänä kuin suunnitelma toteutuu. */
function aukioloRivi(aukiolot: string | undefined, paiva: string | null | undefined): { teksti: string; auki: boolean } | null {
  if (!aukiolot) return null
  const kelpo = paiva && /^\d{4}-\d{2}-\d{2}$/.test(paiva)
  const day = kelpo ? new Date(`${paiva}T12:00:00`) : new Date()
  const valit = openIntervalsForDate(aukiolot, day)
  if (valit === null) return null
  const vk = day.toLocaleDateString('fi-FI', { weekday: 'short' })
  if (valit.length === 0) return { teksti: `${vk} suljettu`, auki: false }
  return {
    teksti: `${vk} ${valit.map((v) => `${tunnitKloksi(v.from)}–${tunnitKloksi(v.to)}`).join(', ')}`,
    auki: true,
  }
}

/** Viikon aukiolorivit suunnitelman viikolta — sama sisältö kuin sovelluksen
 *  ravintolakortin viikkolistassa, johdettu snapshotin opening_hours-stringistä. */
function viikkoAukiolot(aukiolot: string | undefined, paiva: string | null | undefined): { nimi: string; tunnit: string; tanaan: boolean }[] | null {
  if (!aukiolot) return null
  const kelpo = paiva && /^\d{4}-\d{2}-\d{2}$/.test(paiva)
  const ankkuri = kelpo ? new Date(`${paiva}T12:00:00`) : new Date()
  // Maanantai ankkuripäivän viikolta (getDay: su=0).
  const maOffset = (ankkuri.getDay() + 6) % 7
  const rivit: { nimi: string; tunnit: string; tanaan: boolean }[] = []
  let tuntematon = false
  for (let i = 0; i < 7; i++) {
    const d = new Date(ankkuri)
    d.setDate(ankkuri.getDate() - maOffset + i)
    const valit = openIntervalsForDate(aukiolot, d)
    if (valit === null) { tuntematon = true; break }
    rivit.push({
      nimi: d.toLocaleDateString('fi-FI', { weekday: 'short' }),
      tunnit: valit.length === 0 ? 'suljettu' : valit.map((v) => `${tunnitKloksi(v.from)}–${tunnitKloksi(v.to)}`).join(', '),
      tanaan: i === maOffset,
    })
  }
  return tuntematon || rivit.length === 0 ? null : rivit
}

/** Askeleen kunnollinen infopaneeli — sama alhaalta nouseva kortti kuin
 *  sovelluksen paneeleissa (omistaja 6.9.2026: pieni rivilevitys ei riitä,
 *  myös vastaanottajan pitää saada oikea kortti). Rakennetaan jaon
 *  SNAPSHOT-kentistä: kokonaisia lähdeolioita ei tallenneta palvelimelle
 *  (auditoinnin linjaus), joten tämä on tarkoituksella oma komponenttinsa
 *  eikä sovelluksen EventDetailPanel. Paluuele ja Escape sulkevat. */
function JaettuAskelPaneeli({ askel, paiva, onClose }: { askel: JaettuAskelDTO | null; paiva?: string | null; onClose: () => void }) {
  const { t } = useLanguage()
  const panelRef = useRef<HTMLDivElement>(null)
  useDialogiFokus(!!askel, panelRef, onClose)
  useTaaksepain(!!askel, onClose)
  if (!askel) return null
  const aukiolo = aukioloRivi(askel.aukiolot, paiva)
  const viikko = viikkoAukiolot(askel.aukiolot, paiva)
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center" role="dialog" aria-modal="true">
      <div className="absolute inset-0" style={{ background: 'rgba(0,0,0,.62)', backdropFilter: 'blur(4px)' }} onClick={onClose} />
      <div ref={panelRef} tabIndex={-1}
        className="relative w-full sm:max-w-lg max-h-[88vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl outline-none"
        style={{ background: '#111219', border: '1px solid rgba(255,255,255,.1)', boxShadow: '0 -18px 60px rgba(0,0,0,.6)' }}>
        {askel.kuva && (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img src={askel.kuva} alt="" className="w-full object-cover" style={{ aspectRatio: '16 / 10' }} />
        )}
        <button onClick={onClose} aria-label={t('common.close')}
          className="absolute top-3 right-3 p-2 rounded-full text-white"
          style={{ background: 'rgba(0,0,0,.55)', backdropFilter: 'blur(6px)' }}>
          <X size={18} />
        </button>
        <div className="p-5 pb-7 space-y-3">
          {askel.tyyppiNimike && (
            <p className="text-[11px] font-black uppercase tracking-[.12em] text-white/35">{askel.tyyppiNimike}</p>
          )}
          <h2 className="font-black text-white text-[22px] leading-tight" style={{ letterSpacing: '-0.02em' }}>
            {ROOLI_EMOJI[askel.rooli ?? ''] ?? '📍'} {askel.nimi}
          </h2>
          {(aukiolo || askel.arvosana !== undefined) && (
            <div className="flex items-center gap-2 flex-wrap">
              {aukiolo && (
                <span className="px-2.5 py-1 rounded-full text-[12px] font-bold"
                  style={aukiolo.auki
                    ? { background: 'rgba(16,185,129,.13)', color: '#34d399' }
                    : { background: 'rgba(255,159,67,.13)', color: '#ff9f43' }}>
                  {aukiolo.auki ? '● ' : '○ '}{aukiolo.teksti}
                </span>
              )}
              {askel.arvosana !== undefined && (
                <span className="px-2.5 py-1 rounded-full text-[12px] font-bold text-white/80"
                  style={{ background: 'rgba(255,255,255,.08)' }}>
                  ⭐ {askel.arvosana.toFixed(1).replace('.', ',')}{askel.arvosteluja ? ` (${askel.arvosteluja})` : ''}
                </span>
              )}
            </div>
          )}
          {/* Tietolaatikko — sama rakenne kuin sovelluksen korteissa */}
          {(askel.klo || askel.paikkaNimi || askel.osoite || askel.hinta || askel.puhelin) && (
            <div className="rounded-2xl p-3.5 space-y-2" style={{ background: 'rgba(255,255,255,.04)', border: '1px solid rgba(255,255,255,.08)' }}>
              {askel.ankkuriISO ? (
                /* Tapahtuma: sama aikarivi kuin sovelluksen kortissa
                   ("su 6. syyskuuta klo 19.00–20.15"). */
                <p className="text-[13.5px] font-bold text-white/85">🕐 <span style={{ color: 'var(--kor-vaalea)' }}>{formatDateRange(askel.ankkuriISO, askel.loppuISO ?? null, 'fi')}</span></p>
              ) : askel.klo ? (
                <p className="text-[13.5px] font-bold text-white/85">🕐 <span style={{ color: 'var(--kor-vaalea)' }}>klo {askel.klo}</span></p>
              ) : null}
              {(askel.paikkaNimi || askel.osoite) && (
                <p className="text-[13.5px] font-bold text-white/85">
                  📍 {askel.paikkaNimi}{askel.paikkaNimi && askel.osoite ? <span className="text-white/45 font-semibold"> · {askel.osoite}</span> : !askel.paikkaNimi ? askel.osoite : null}
                </p>
              )}
              {askel.hinta && <p className="text-[13.5px] font-bold text-white/85">🎟 {askel.hinta}</p>}
              {askel.puhelin && (
                <p className="text-[13.5px] font-bold">
                  <a href={`tel:${askel.puhelin.replace(/[^+0-9]/g, '')}`} className="text-white/85">📞 {askel.puhelin}</a>
                </p>
              )}
            </div>
          )}
          {viikko && (
            <div className="rounded-2xl p-3.5" style={{ background: 'rgba(255,255,255,.04)', border: '1px solid rgba(255,255,255,.08)' }}>
              {viikko.map((r) => (
                <p key={r.nimi} className="flex justify-between text-[12.5px] py-0.5 font-bold"
                  style={{ color: r.tanaan ? 'var(--kor-vaalea)' : 'rgba(255,255,255,.5)' }}>
                  <span className="capitalize">{r.nimi}</span><span>{r.tunnit}</span>
                </p>
              ))}
            </div>
          )}
          {askel.kuvaus && <p className="text-white/60 text-[14px] leading-relaxed whitespace-pre-line">{askel.kuvaus}</p>}
          {askel.linkki && (
            <a href={askel.linkki} target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl font-black text-white text-[14px] mt-1 transition-all active:scale-95"
              style={{ background: 'var(--kor-nappi)', color: 'var(--kor-nappi-teksti)', boxShadow: '0 8px 20px -6px rgba(var(--kor-hehku-rgb),.6)' }}>
              {t('common.more_info')} →
            </a>
          )}
        </div>
      </div>
    </div>
  )
}

/** Askellista: kellonaika, kuva, nimi ja paikka. Napautus avaa infopaneelin
 *  (JaettuAskelPaneeli): osoite, aukiolo, kuvaus ja lisätietolinkki. Numeroitu
 *  aikajanakisko poistui kartan mukana (numerot viittasivat kartan pinneihin). */
export function JaettuAskeleet({ askeleet, paiva }: { askeleet: JaettuAskelDTO[]; paiva?: string | null }) {
  const { t, lang } = useLanguage()
  const [valittu, setValittu] = useState<JaettuAskelDTO | null>(null)
  const klo = (k?: string) => (k ? (lang === 'en' ? k : k.replace(':', '.')) : '')
  return (
    <div>
      {askeleet.map((a, i) => (
        <div key={i}>
          {a.kavelyMin !== undefined && a.kavelyMin !== null && (
            <p className="pl-[68px] py-1.5 text-[14px] font-semibold" style={{ color: 'rgba(255,255,255,.5)' }}>
              {KULKUTAPA_META[(a.kulkutapa as Kulkutapa) ?? 'kavely']?.emoji ?? '🚶'} {a.kavelyMin} min{' '}
              {t(KULKUTAPA_META[(a.kulkutapa as Kulkutapa) ?? 'kavely']?.riviAvain as Parameters<typeof t>[0] ?? 'plan.walk')}
            </p>
          )}
          <button type="button" onClick={() => setValittu(a)}
            className={`w-full text-left flex items-center gap-3 py-2.5 ${i > 0 && (a.kavelyMin === undefined || a.kavelyMin === null) ? 'mt-1.5' : ''}`}>
            <span className="shrink-0 w-14 text-[18px] font-black" style={{ color: 'var(--kor-vaalea)' }}>{klo(a.klo)}</span>
            {a.kuva ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img src={a.kuva} alt="" loading="lazy" decoding="async" className="w-[68px] h-[68px] rounded-2xl object-cover shrink-0" />
            ) : (
              <span aria-hidden className="w-[68px] h-[68px] rounded-2xl shrink-0 flex items-center justify-center text-[28px]" style={{ background: 'rgba(var(--kor-rgb),.16)' }}>
                {ROOLI_EMOJI[a.rooli ?? ''] ?? '📍'}
              </span>
            )}
            <span className="min-w-0 flex-1">
              <span className="block font-extrabold text-white text-[17px] leading-snug line-clamp-2">{a.nimi}</span>
              {(a.paikkaNimi || a.osoite) && (
                <span className="block text-[14px] font-medium truncate mt-0.5" style={{ color: 'rgba(255,255,255,.55)' }}>{a.paikkaNimi || a.osoite}</span>
              )}
            </span>
            <span aria-hidden className="shrink-0 text-white/25 text-[20px] font-bold">›</span>
          </button>
        </div>
      ))}
      <JaettuAskelPaneeli askel={valittu} paiva={paiva} onClose={() => setValittu(null)} />
    </div>
  )
}

/** Mihin omaan suunnitelmaan jaettu linkki on jo kopioitu tällä laitteella. */
const KOPIOT_AVAIN = 'kopioidut-suunnitelmat'

export function JaettuToiminnot({ token, otsikko, paiva, alkuKlo, askeleet }: {
  token: string
  otsikko: string | null
  paiva: string | null
  alkuKlo: string | null
  askeleet: JaettuAskelDTO[]
}) {
  const { t } = useLanguage()
  const router = useRouter()
  const [avataan, setAvataan] = useState(false)
  const [poistettu, setPoistettu] = useState(false)
  // Poistolinkki näkyy vain tekijälle: avain tallentui jakohetkellä.
  const poistoAvain = useMemo(() => {
    try {
      return (JSON.parse(localStorage.getItem('jaetut-suunnitelmat') ?? '{}') as Record<string, string>)[token] ?? null
    } catch { return null }
  }, [token])

  function kopioi() {
    const roolit: AskelRooli[] = ['tekeminen', 'ruoka', 'drinkit', 'ohjelma']
    // tuoSuunnitelma: oma keskeneräinen suunnitelma jää talteen listaan,
    // kopio avautuu uutena (omat suunnitelmat 2.11.2026).
    tuoSuunnitelma({
      otsikko: otsikko ?? '',
      paiva: paiva ?? '',
      alkuKlo: alkuKlo ?? undefined,
      askeleet: askeleet.map((a): SuunnitelmaAskel => ({
        id: '',
        tyyppi: (['tapahtuma', 'ravintola', 'paikka'].includes(a.tyyppi) ? a.tyyppi : 'oma') as SuunnitelmaAskel['tyyppi'],
        nimi: a.nimi,
        osoite: a.osoite,
        lat: a.lat,
        lon: a.lon,
        kuva: a.kuva ?? null,
        ankkuriISO: a.ankkuriISO,
        // Jaetut ajat säilyvät kopiossa käsin asetettuina — muokattavissa.
        kasinKlo: a.ankkuriISO ? undefined : a.klo,
        rooli: roolit.includes(a.rooli as AskelRooli) ? (a.rooli as AskelRooli) : 'tekeminen',
        kestoH: a.kestoH,
        // Koko tilannekuva mukaan: kopioitu suunnitelma säilyttää infokortit,
        // aukiolovaroitukset ja uudelleenjaossa samat tiedot.
        kulkutapa: ['kavely', 'julkinen', 'pyora'].includes(a.kulkutapa ?? '') ? (a.kulkutapa as Kulkutapa) : undefined,
        siirtymaMin: a.kulkutapa ? a.kavelyMin : undefined,
        aukiolot: a.aukiolot ?? null,
        loppuISO: a.loppuISO,
        kuvaus: a.kuvaus,
        linkki: a.linkki ?? null,
        paikkaNimi: a.paikkaNimi,
        hinta: a.hinta ?? null,
        tyyppiNimike: a.tyyppiNimike,
        puhelin: a.puhelin ?? null,
        arvosana: a.arvosana,
        arvosteluja: a.arvosteluja,
      })),
    })
    track('plan_copy', { label: otsikko || 'nimetön', meta: `${askeleet.length} askelta` })
  }

  /** AINOA NAPPI: avaa sovelluksen Suunnitelma-välilehden tämän suunnitelman
   *  kanssa. Kaveri saa oman muokattavan kopion (alkuperäinen ei muutu), ja
   *  sovelluksessa on kartta ja reittiohjeet.
   *  - Tekijä itse: suunnitelma on jo hänen omansa, ei kopioida toista.
   *  - Sama linkki avattu aiemmin tällä laitteella: avataan se kopio, ei
   *    tehdä uutta joka painalluksella. */
  function avaaSovelluksessa() {
    if (avataan) return
    setAvataan(true)
    try {
      if (!poistoAvain) {
        const kopiot = JSON.parse(localStorage.getItem(KOPIOT_AVAIN) ?? '{}') as Record<string, string>
        const aiempi = kopiot[token]
        if (aiempi && lueSuunnitelmat().some((s) => s.id === aiempi)) {
          vaihdaSuunnitelma(aiempi)
        } else {
          kopioi()
          kopiot[token] = lueSuunnitelma().id
          localStorage.setItem(KOPIOT_AVAIN, JSON.stringify(kopiot))
        }
      }
      sessionStorage.setItem(AVAA_VALILEHTI_AVAIN, 'suunnitelma')
    } catch { /* privaattitila: sovellus aukeaa etusivulle */ }
    router.push('/')
  }

  async function poista() {
    if (!poistoAvain || !confirm(t('plan.clear_confirm'))) return
    const res = await fetch('/api/suunnitelma', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, avain: poistoAvain }),
    })
    if (res.ok) setPoistettu(true)
  }

  if (poistettu) return <p className="text-emerald-400 font-bold text-[15px] text-center">✓ {t('plan.deleted')}</p>

  return (
    <div className="space-y-4">
      <button type="button" onClick={avaaSovelluksessa} disabled={avataan}
        className="w-full h-14 rounded-2xl font-black text-white text-[17px] transition-all active:scale-[.99] disabled:opacity-70"
        style={{ background: 'var(--kor-nappi)', color: 'var(--kor-nappi-teksti)', boxShadow: '0 12px 32px -8px rgba(var(--kor-hehku-rgb),.6)' }}>
        {avataan ? t('plan.opening') : `${t('plan.open_in_app')} →`}
      </button>
      {poistoAvain && (
        <button type="button" onClick={poista} className="block mx-auto text-[14px] font-bold underline decoration-white/20" style={{ color: 'rgba(255,255,255,.5)' }}>
          {t('plan.delete_shared')}
        </button>
      )}
    </div>
  )
}
