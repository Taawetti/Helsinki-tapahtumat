'use client'

// "Tee tästä ilta": tapahtuman infokortin viimeinen lohko. Ruokapaikka ennen
// tapahtumaa ja baari sen jälkeen kellonaikoineen, yksi nappi lisää koko illan
// suunnitelmaan. Säännöt ja perustelut: lib/ilta-ehdotus.
//
// Lohko hakee ehdotuksen vasta, kun se lähestyy ruutua: infokortin alku
// (kuva, otsikko, liput) ei odota sitä, eikä kävijä, joka sulkee kortin heti,
// maksa hausta mitään. Jos lähellä ei ole ehdot täyttävää paikkaa, lohkoa ei
// näytetä lainkaan.

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { Event } from '@/lib/types'
import { sopiiIllaksi, illanKohderyhmaa, type IltaEhdotus as Ehdotus } from '@/lib/ilta-ehdotus'
import { alkuTunti, aikaEnnen } from '@/lib/suunnitelma-rakennin'
import {
  sovitaAjat, tapahtumaAskel, ravintolaAskel, tunnitKloksi, lisaaAskelKohtaan, lueSuunnitelma, uusiSuunnitelma,
  onSuunnitelmassa, tilaaSuunnitelma, type SuunnitelmaAskel,
} from '@/lib/suunnitelma'
import { DUR_H } from '@/lib/group-scheduler'
import { helsinkiDateOf } from '@/lib/helsinki-time'
import { naytaToast } from '@/lib/toast'
import { track } from '@/lib/track'
import { useLanguage } from '@/contexts/LanguageContext'

const PINTA = 'ilta'

const haut = new Map<string, Promise<Ehdotus>>()
function hae(e: Event): Promise<Ehdotus> {
  const q = new URLSearchParams({ lat: String(e.location!.lat), lon: String(e.location!.lon), alku: e.startTime })
  if (e.endTime) q.set('loppu', e.endTime)
  const avain = q.toString()
  let h = haut.get(avain)
  if (!h) {
    h = fetch(`/api/ilta?${avain}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .catch((err) => { haut.delete(avain); throw err })
    haut.set(avain, h)
  }
  return h
}

export default function IltaEhdotus({ event: e }: { event: Event }) {
  const { t, lang } = useLanguage()
  const kieli = lang === 'en' ? 'en' : 'fi'
  // Kello luetaan kerran, kun lohko luodaan (renderöinti pysyy puhtaana).
  const [nyt] = useState(() => Date.now())
  const sopii = useMemo(() => sopiiIllaksi(e, nyt) && illanKohderyhmaa(e), [e, nyt])
  const [tulos, setTulos] = useState<{ id: string; data: Ehdotus } | null>(null)
  const [i, setI] = useState(0)
  const [lahella, setLahella] = useState(false)
  const ankkuri = useRef<HTMLDivElement | null>(null)
  const mukana = useSyncExternalStore(tilaaSuunnitelma, () => onSuunnitelmassa(e.id), () => false)
  const [lisatty, setLisatty] = useState<string | null>(null)

  useEffect(() => {
    const el = ankkuri.current
    if (!sopii || lahella || !el) return
    const io = new IntersectionObserver((o) => { if (o.some((x) => x.isIntersecting)) setLahella(true) }, { rootMargin: '400px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [sopii, lahella])

  useEffect(() => {
    if (!sopii || !lahella) return
    let peruttu = false
    hae(e).then((data) => {
      if (peruttu) return
      setTulos({ id: e.id, data }); setI(0)
      if (data.ruoka.length + data.juoma.length > 0) track('idea_interest', { surface: PINTA, eventId: e.id, label: 'nakyi' })
    }).catch(() => { /* ei ehdotusta: lohko jää pois */ })
    return () => { peruttu = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- haku on tapahtuman tunnisteen funktio
  }, [sopii, lahella, e.id])

  const raaka = tulos && tulos.id === e.id ? tulos.data : null
  const paiva = helsinkiDateOf(e.startTime)
  // Viimeinen tarkistus suunnitelman omalla sovittimella: ehdotus, jonka
  // suunnitelma merkitsisi kiinni olevaksi, ei kuulu lohkoon. Palvelin
  // tarkistaa aukiolot samoin perustein, mutta sovitin on se, jonka tuloksen
  // käyttäjä näkee suunnitelmassaan.
  const data = useMemo(() => {
    if (!raaka) return null
    const kiinni = (askeleet: Omit<SuunnitelmaAskel, 'id'>[], viite: string) =>
      sovitaAjat({ otsikko: '', paiva, askeleet: askeleet.map((a, j) => ({ ...a, id: `k${j}` })) }, new Date())
        .some((s) => s.askel.viiteId === viite && s.varoitus === 'kiinni')
    const alku = alkuTunti(e.startTime)
    return {
      ruoka: raaka.ruoka.filter((x) => alku !== null && !kiinni([{ ...ravintolaAskel(x.r), oletusKlo: tunnitKloksi(aikaEnnen(alku, DUR_H.food, x.kavelyMin)) }, tapahtumaAskel(e)], x.r.id)),
      juoma: raaka.juoma.filter((x) => !kiinni([tapahtumaAskel(e), ravintolaAskel(x.r)], x.r.id)),
    }
  }, [raaka, e, paiva])
  const ruoka = data && data.ruoka.length > 0 ? data.ruoka[i % data.ruoka.length] : null
  const juoma = data && data.juoma.length > 0 ? data.juoma[i % data.juoma.length] : null

  // Askeleet täsmälleen sellaisina kuin ne lisätään, ja kellonajat samalla
  // sovittimella kuin suunnitelmasivulla: lohkon ajat ovat suunnitelman ajat.
  const askeleet = useMemo(() => {
    const alku = alkuTunti(e.startTime)
    const lista: Omit<SuunnitelmaAskel, 'id'>[] = []
    if (ruoka && alku !== null) lista.push({ ...ravintolaAskel(ruoka.r), oletusKlo: tunnitKloksi(aikaEnnen(alku, DUR_H.food, ruoka.kavelyMin)) })
    lista.push(tapahtumaAskel(e))
    if (juoma) lista.push(ravintolaAskel(juoma.r))
    return lista
  }, [e, ruoka, juoma])
  const sovitetut = useMemo(
    () => sovitaAjat({ otsikko: '', paiva, askeleet: askeleet.map((a, j) => ({ ...a, id: `i${j}` })) }, new Date()),
    [askeleet, paiva],
  )

  if (!sopii) return null
  if (!data) return <div ref={ankkuri} aria-hidden className="h-px" />
  if (!ruoka && !juoma) return null

  const klo = (k: string) => (kieli === 'en' ? k : k.replace(':', '.'))
  const vaihtoehtoja = Math.max(data.ruoka.length, data.juoma.length)
  const valmis = lisatty === `${e.id}:${i}`

  function otaIlta() {
    // Tapahtuma on jo suunnitelmassa → ruoka sen eteen ja baari loppuun.
    // Suunnitelmassa on muuta → tälle illalle oma suunnitelma, ettei toisen
    // päivän askelia sotketa. Tyhjä suunnitelma → kaikki siihen.
    const nykyinen = lueSuunnitelma()
    const kohta = nykyinen.askeleet.findIndex((a) => a.viiteId === e.id)
    if (kohta < 0 && nykyinen.askeleet.length > 0) uusiSuunnitelma()
    const o = { paiva, pinta: PINTA }
    for (const a of askeleet) {
      if (a.viiteId && onSuunnitelmassa(a.viiteId)) continue
      lisaaAskelKohtaan(a, kohta >= 0 && a.rooli === 'ruoka' ? kohta : undefined, o)
    }
    setLisatty(`${e.id}:${i}`)
    naytaToast({ teksti: t('ilta.toast'), toiminto: { label: t('plan.toast_show'), tyyppi: 'nayta-suunnitelma' } })
  }

  return (
    <section className="rounded-xl p-4 space-y-3" style={{ background: 'var(--askel-pohja, rgba(255,255,255,.04))', border: '1px solid var(--askel-reuna, rgba(255,255,255,.08))' }}>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-[15px] font-bold text-white"><span aria-hidden style={{ color: 'var(--kor)' }}>✦ </span>{t('ilta.title')}</h3>
        {vaihtoehtoja > 1 && (
          <button type="button" onClick={() => { setI((n) => (n + 1) % vaihtoehtoja); track('idea_interest', { surface: PINTA, eventId: e.id, label: 'toinen' }) }}
            className="shrink-0 -my-2 py-2 text-[13px] font-semibold" style={{ color: 'var(--info-vaalea, var(--kor-vaalea))' }}>
            {t('ilta.other')}
          </button>
        )}
      </div>
      <ol className="space-y-2.5">
        {sovitetut.map((s) => {
          const a = s.askel
          const tapahtuma = a.tyyppi === 'tapahtuma'
          const ehdotus = a.rooli === 'ruoka' ? ruoka : a.rooli === 'drinkit' ? juoma : null
          const arvosana = a.arvosana ? `⭐ ${a.arvosana.toFixed(1).replace('.', kieli === 'en' ? '.' : ',')}` : ''
          const matka = ehdotus ? (ehdotus.kavelyMin !== undefined ? t('plan.walk_min').replace('{n}', String(ehdotus.kavelyMin)) : t('plan.walk_next')) : ''
          return (
            <li key={a.viiteId ?? a.nimi} className="flex gap-3 items-baseline">
              <span className="shrink-0 w-[44px] text-[14px] font-semibold tabular-nums" style={{ color: tapahtuma ? 'rgba(255,255,255,.5)' : '#fff' }}>{klo(s.klo)}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-[12px] font-medium" style={{ color: 'rgba(255,255,255,.5)' }}>
                  {tapahtuma ? t('ilta.this') : a.rooli === 'ruoka' ? t('ilta.before') : t('ilta.after')}
                </span>
                <span className={`block text-[15px] leading-snug ${tapahtuma ? 'font-medium truncate' : 'font-semibold'}`} style={{ color: tapahtuma ? 'rgba(255,255,255,.6)' : '#fff' }}>
                  {tapahtuma ? '' : a.rooli === 'ruoka' ? '🍽 ' : '🍸 '}{a.nimi}
                </span>
                {!tapahtuma && (
                  <span className="block text-[13px] font-medium truncate" style={{ color: 'rgba(255,255,255,.6)' }}>{[arvosana, matka].filter(Boolean).join(' · ')}</span>
                )}
              </span>
            </li>
          )
        })}
      </ol>
      <button type="button" onClick={otaIlta} disabled={valmis}
        // Reunaviivanappi, ei täytetty: kortin päänappi on ylhäällä (Osta
        // liput), eikä tämä kilpaile sen kanssa.
        className="w-full h-12 rounded-xl text-[15px] font-bold transition-transform active:scale-[.99] disabled:opacity-70"
        style={{ background: 'transparent', border: '1.5px solid var(--info, var(--kor))', color: 'var(--info-vaalea2, var(--kor-vaalea2))' }}>
        {valmis ? `✓ ${t('ilta.added')}` : mukana ? t('ilta.add_rest') : t('ilta.add')}
      </button>
    </section>
  )
}
