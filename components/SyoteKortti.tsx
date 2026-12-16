'use client'

// Syötteen kortti (puhelimen etusivu). Sama rakenne jokaisella tapahtumalla:
// paikka → kuva-alue → sydän ja pääpainike → kellonaika, otsikko,
// kuvaus. Vain kuva-alue vaihtelee (lib/syote SyoteKuva):
//   iso   = kuva täyttää alueen (4:3)
//   pieni = kuva omassa koossaan matalammalla alueella (2:1) sumennetun
//           kopionsa päällä — 222 px:n lippukuva pysyy tarkkana
//   ei    = lajin merkki väripohjalla (2:1)
// Omistajan päätökset mallikierroksilta 15.–16.12.2026: kuvattoman tai
// pienikuvaisen tapahtuman kortti on yhtä iso kuin muiden ("se pysyisi
// systemaattisempana"), kellonaika isona (videon 46 px:n aikalappu jäi
// kokonaan huomaamatta), ja kortin napautus avaa infokortin.

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Heart, Send } from 'lucide-react'
import type { Event } from '@/lib/types'
import { VIBES } from '@/lib/types'
import type { TranslationKey } from '@/lib/i18n'
import { hasOwnEventPage } from '@/lib/event-links'
import { lyhytkuvaus } from '@/lib/event-text'
import { formatTime, tuntematonAika, httpsKuva, affiliateUrl } from '@/lib/utils'
import { formatEventDateNumeric } from '@/lib/helsinki-time'
import { canBuyTickets } from '@/lib/tickets'
import { track } from '@/lib/track'
import { jaaTapahtuma } from '@/lib/jaa-tapahtuma'
import { recordClick } from '@/lib/preferences'
import { useFavorites } from '@/contexts/FavoritesContext'
import { useLanguage } from '@/contexts/LanguageContext'
import { syotteenLaji, ISON_KUVAN_MINIMI, type SyoteKuva } from '@/lib/syote'

/** Kuva haetaan, kun kortti on näin lähellä ruutua. Selaimen oma laiska
 *  lataus (loading="lazy") hakee hitaalla yhteydellä kuvat jopa 2 500 px:n
 *  päästä: mitattu 16.12.2026 hidastetulla 4G:llä etusivu haki heti neljän
 *  kortin kuvat, joista yksi oli 740 kt:n alkuperäiskuva (1 038 kt kuvia,
 *  vanha etusivu 423 kt). Omalla rajalla ensimmäinen käynti hakee vain
 *  ruudulla ja heti sen alla olevat. */
const KUVAN_ENNAKKO = '500px 0px'

/** Yhden ja kahden napautuksen ero: kuvan napautus odottaa tämän verran
 *  ennen infokortin avaamista. Otsikko ja teksti avaavat heti. */
const TUPLA_MS = 230

interface Props {
  event: Event
  kuva: SyoteKuva
  onOpen: (e: Event) => void
  /** Ensimmäinen kortti: kuva ladataan heti ja etusijalla (sivun suurin elementti). */
  ensimmainen?: boolean
  /** Näkymä kattaa useita päiviä (viikonloppu, viikko, väli): päivä näkyy kellonajan edessä. */
  naytaPaiva?: boolean
  /** Infokortti peittää syötteen: kuvia ei haeta ennen kuin se suljetaan.
   *  Jaetun linkin sivulla syötteen kuvat (mitattu 300 kt) kilpailivat muuten
   *  kaistasta juuri sen tapahtuman kanssa, jota kävijä tuli katsomaan. */
  kuvatOdottavat?: boolean
}

export default function SyoteKortti({ event: e, kuva: annettuKuva, onOpen, ensimmainen, naytaPaiva, kuvatOdottavat }: Props) {
  const { t, lang } = useLanguage()
  const { toggle, isFavorite } = useFavorites()
  const fav = isFavorite(e.id)
  // Tapahtuman oma kuva, muuten paikan kuva (lib/paikkakuvat). Paikan kuva
  // näytetään aina pienessä kehyksessä: se toistuu saman paikan jokaisessa
  // kuvattomassa tapahtumassa, ja bändin oma kuva erottuu siitä isona.
  const omaKuva = httpsKuva(e.image)
  const paikanKuva = omaKuva ? null : httpsKuva(e.paikanKuva)
  const src = omaKuva ?? paikanKuva
  const alkuKuva: SyoteKuva = paikanKuva ? 'pieni' : annettuKuva
  // Kuvan koko selviää osasta lähteitä vasta ladatessa: kapea kuva vaihtuu
  // matalaan alueeseen, rikkinäinen lajin merkkiin. Tila on sidottu kuvan
  // osoitteeseen: kun sama tapahtuma saa koko datan mukana toisen kuvan
  // (lippukaupan pikkukuvan tilalle paikan oma kuva), alue lasketaan uudelleen
  // eikä jää ensimmäisen kuvan mukaiseksi (todettu 16.12.2026: iso kuva
  // näkyi pienen kuvan kehyksessä).
  const [kuvaTila, setKuvaTila] = useState<{ src: string | null; kuva: SyoteKuva }>({ src, kuva: alkuKuva })
  if (kuvaTila.src !== src) setKuvaTila({ src, kuva: alkuKuva })
  const kuva = kuvaTila.src === src ? kuvaTila.kuva : alkuKuva
  const setKuva = (k: SyoteKuva) => setKuvaTila({ src, kuva: k })
  const [sykays, setSykays] = useState(0)
  // Ensimmäisen kortin kuva on palvelimen HTML:ssä (sivun suurin elementti);
  // muiden kuva lisätään vasta, kun kortti lähestyy ruutua.
  const [lahella, setLahella] = useState(!!ensimmainen && !kuvatOdottavat)
  const kuvaAlue = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    const el = kuvaAlue.current
    if (lahella || !el || kuvatOdottavat) return
    const io = new IntersectionObserver((osumat) => {
      if (osumat.some((o) => o.isIntersecting)) setLahella(true)
    }, { rootMargin: KUVAN_ENNAKKO })
    io.observe(el)
    return () => io.disconnect()
  }, [lahella, kuvatOdottavat])
  const ajastin = useRef<ReturnType<typeof setTimeout> | null>(null)

  const laji = VIBES.find((v) => v.id === syotteenLaji(e))
  const paikka = e.location?.name || e.location?.streetAddress || ''
  // Lähteen täyteteksti "Tavastia — Helsinki" toistaa vain paikan nimen.
  const raakaKuvaus = lyhytkuvaus(e)
  const kuvaus = raakaKuvaus && paikka && raakaKuvaus.toLowerCase().startsWith(paikka.toLowerCase()) && raakaKuvaus.length <= paikka.length + 14 ? null : raakaKuvaus
  const aikaTiedossa = !e.startTimeApprox && !tuntematonAika(e.startTime)
  const etuliite = t('feed.time_prefix')
  // Usean päivän näkymässä "la 19.12. klo 20.00"; ilman tiedettyä kellonaikaa
  // pelkkä päivä. Yhden päivän näkymässä pelkkä kellonaika.
  const paivaJaAika = formatEventDateNumeric(e.startTime, lang === 'en' ? 'en' : 'fi')
  const aika = naytaPaiva
    ? (aikaTiedossa ? paivaJaAika : paivaJaAika.replace(/,?\s+(?:klo|at)\s.*$/, ''))
    : aikaTiedossa ? `${etuliite ? `${etuliite} ` : ''}${formatTime(e.startTime, lang)}` : ''

  const omaSivu = hasOwnEventPage(e)
  const avaa = () => { recordClick(e); onOpen(e) }

  const kuvanNapautus = () => {
    if (ajastin.current) {
      // Toinen nopea napautus: suosikiksi (ei poista), sydän välähtää.
      clearTimeout(ajastin.current); ajastin.current = null
      if (!fav) toggle(e)
      setSykays((n) => n + 1)
      return
    }
    ajastin.current = setTimeout(() => { ajastin.current = null; avaa() }, TUPLA_MS)
  }

  const liput = canBuyTickets(e) && e.ticketUrl ? (affiliateUrl(e.ticketUrl) || e.ticketUrl) : null

  return (
    <article className="syote-kortti">
      {/* Paikka ja laji */}
      <div onClick={avaa} className="flex items-center gap-2.5 py-2.5 cursor-pointer">
        <div aria-hidden className="w-10 h-10 rounded-full shrink-0 flex items-center justify-center text-[17px] font-black tarinarengas">
          {(paikka.trim()[0] || '✦').toUpperCase()}
        </div>
        <div className="min-w-0">
          <p className="text-[16px] font-extrabold text-white leading-tight truncate">{paikka || ' '}</p>
          {laji && <p className="text-[15px] font-medium leading-tight mt-0.5" style={{ color: 'rgba(255,255,255,.62)' }}>{t(laji.tKey as TranslationKey)}</p>}
        </div>
      </div>

      {/* Kuva-alue, reunasta reunaan */}
      <div ref={kuvaAlue} onClick={kuvanNapautus}
        className={`relative -mx-4 overflow-hidden cursor-pointer select-none ${kuva === 'iso' ? 'aspect-[4/3]' : 'aspect-[2/1] flex items-center justify-center'}`}
        style={{ background: kuva === 'ei' ? 'linear-gradient(135deg,var(--kor-tumma1),var(--kor-tumma2))' : '#16161d', touchAction: 'manipulation' }}>
        {src && lahella && kuva === 'iso' && (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img src={src} alt="" className="absolute inset-0 w-full h-full object-cover"
            loading="eager" fetchPriority={ensimmainen ? 'high' : undefined} decoding="async"
            onLoad={(ev) => { if (ev.currentTarget.naturalWidth > 0 && ev.currentTarget.naturalWidth < ISON_KUVAN_MINIMI) setKuva('pieni') }}
            onError={() => setKuva('ei')} />
        )}
        {src && lahella && kuva === 'pieni' && (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt="" aria-hidden loading="lazy" decoding="async"
              className="absolute -inset-6 w-[calc(100%+48px)] h-[calc(100%+48px)] max-w-none object-cover"
              style={{ filter: 'blur(22px) brightness(.5) saturate(1.2)' }} />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt="" loading="lazy" decoding="async"
              className="relative h-[86%] w-auto max-w-[86%] object-contain rounded-xl"
              style={{ boxShadow: '0 8px 30px rgba(0,0,0,.5)' }}
              onError={() => setKuva('ei')} />
          </>
        )}
        {kuva === 'ei' && <span aria-hidden className="text-[84px] leading-none" style={{ filter: 'drop-shadow(0 6px 18px rgba(0,0,0,.45))' }}>{laji?.emoji ?? '✦'}</span>}
        {e.isFree && (
          <span className="absolute left-3 top-3 px-3 py-1.5 rounded-xl text-[15px] font-extrabold" style={{ background: '#34d399', color: '#062b1f' }}>{t('common.free')}</span>
        )}
        {e.soldOut && (
          <span className="absolute left-3 top-3 px-3 py-1.5 rounded-xl text-[15px] font-extrabold text-white" style={{ background: 'rgba(239,68,68,.92)' }}>{t('detail.sold_out')}</span>
        )}
        {sykays > 0 && (
          <span key={sykays} aria-hidden className="syote-sykays absolute left-1/2 top-1/2 text-white pointer-events-none">
            <Heart size={110} fill="currentColor" strokeWidth={0} />
          </span>
        )}
      </div>

      {/* Sydän, jako ja pääpainike: sydän ja jakonuoli vasemmalla kuvan alla
          kuten Instagramissa (omistaja 16.12.2026), pääpainike oikealla. */}
      <div className="flex items-center pt-1.5">
        <button type="button" onClick={() => toggle(e)} aria-label={t('detail.save_fav')} aria-pressed={fav}
          className="w-12 h-12 -ml-2.5 flex items-center justify-center rounded-[14px] transition-transform active:scale-90"
          style={{ color: fav ? '#ff5a7a' : '#fff' }}>
          <Heart size={27} fill={fav ? 'currentColor' : 'none'} />
        </button>
        <button type="button" onClick={() => { void jaaTapahtuma(e, lang === 'en' ? 'en' : 'fi', t, 'feed') }} aria-label={t('share.aria_label')}
          className="w-12 h-12 mr-auto flex items-center justify-center rounded-[14px] text-white transition-transform active:scale-90">
          <Send size={25} />
        </button>
        {liput ? (
          <a href={liput} target="_blank" rel="noopener noreferrer"
            onClick={() => {
              let domain = ''
              try { domain = new URL(liput).hostname.replace(/^www\./, '') } catch { /* ei osoite */ }
              track('ticket_click', { surface: 'feed', eventId: e.id, label: e.title, meta: domain })
            }}
            className="h-[46px] px-5 rounded-full flex items-center text-[16px] font-extrabold text-white"
            style={{ background: 'var(--kor-nappi)', color: 'var(--kor-nappi-teksti)' }}>
            {t('detail.buy_tickets')} →
          </a>
        ) : (
          <button type="button" onClick={avaa}
            className="h-[46px] px-5 rounded-full flex items-center text-[16px] font-extrabold"
            style={{ background: 'rgba(var(--kor-rgb),.1)', border: '1.5px solid rgba(var(--kor-rgb),.5)', color: 'var(--kor-vaalea2)' }}>
            {t('detail.read_more')} →
          </button>
        )}
      </div>

      {/* Tiedot */}
      <div onClick={avaa} className="pt-1 cursor-pointer">
        <div className="flex items-center gap-2 min-w-0">
          {aika && <span className="shrink-0 px-[11px] py-[3px] rounded-[9px] text-[19px] font-black" style={{ background: '#fff', color: '#0a0a0f' }}>{aika}</span>}
          {e.isFree
            ? <span className="text-[17px] font-extrabold" style={{ color: '#34d399' }}>{t('common.free')}</span>
            : e.price ? <span className="text-[17px] font-extrabold truncate min-w-0" style={{ color: 'rgba(255,255,255,.62)' }}>{e.price}</span> : null}
        </div>
        <h2 className="text-[23px] font-black text-white mt-2.5 mb-1" style={{ lineHeight: 1.18, letterSpacing: '-0.01em' }}>
          {/* Indeksoitava linkki tapahtuman omalle sivulle (sama kuvio kuin
              EventCardissa): napautus avaa infokortin, osoite on hakukoneelle
              ja uuteen välilehteen avaamiseen. */}
          <Link href={omaSivu ? `${lang === 'en' ? '/en' : ''}/e/${encodeURIComponent(e.id)}` : '#'}
            onClick={(ev) => {
              if (omaSivu && (ev.metaKey || ev.ctrlKey || ev.shiftKey)) { ev.stopPropagation(); return }
              ev.preventDefault()
            }}>
            {e.title}
          </Link>
        </h2>
        {/* Paikan nimi EI toistu otsikon alla: se on jo kortin yläreunassa
            renkaan vieressä. Toisto pidensi tekstiosaa, ja käyttäjän mukaan
            oli sekavaa, mitä tapahtumaa katsoo (omistaja 16.12.2026). Kuvaus
            on himmeämpi kuin otsikko, jotta otsikko on kortin pääasia. */}
        {kuvaus && <p className="text-[16px] mt-1.5 line-clamp-2" style={{ color: 'rgba(255,255,255,.6)', lineHeight: 1.4 }}>{kuvaus}</p>}
      </div>
    </article>
  )
}
