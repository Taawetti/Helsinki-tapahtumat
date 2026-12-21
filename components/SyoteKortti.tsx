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
// systemaattisempana"), ja kortin napautus avaa infokortin.
//
// TEKSTIT PIENIKSI JA OHUIKSI (omistaja 18.12.2026, julkaisun jälkeen):
// "kellonaika on täysin liian korostettu ... tekstit ovat liian isoja, niiden
// pitää olla tyylikkäitä, fontti on myös paksu ... Lue lisää -nappi on turha,
// jos käyttäjä haluaa lisäinfoa niin hän osaa painaa tapahtuman kuvaa".
// Kortin asteikko on nyt Instagramin: 14 px perusteksti, otsikko 16 px,
// paino enintään 600. Kellonaika on tavallinen tekstirivi hinnan kanssa
// (valkoinen lappu 19 px:n lihavalla poistui), mutta PYSYY kortissa: se
// ratkaisee, ehtiikö tapahtumaan tänään, eikä sitä pidä hakea jokaisen
// kortin takaa. Lue lisää -nappi poistui; lippulinkki jäi pienenä
// tekstinä ("Liput →"), koska se vie eri paikkaan kuin kuvan napautus.
// Linkki on valkoinen: sininen on kortissa vain renkaassa ja korttien
// välisessä viivassa (globals.css .syote-kortti), ettei sitä tule liikaa.
// Loppuunmyyty-lappu on tumma läpikuultava, väri tekstissä.

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Heart, Send } from 'lucide-react'
import type { Event } from '@/lib/types'
import { VIBES } from '@/lib/types'
import type { TranslationKey } from '@/lib/i18n'
import { hasOwnEventPage } from '@/lib/event-links'
import { lyhytkuvaus } from '@/lib/event-text'
import { httpsKuva, affiliateUrl } from '@/lib/utils'
import { canBuyTickets } from '@/lib/tickets'
import { track } from '@/lib/track'
import { jaaTapahtuma } from '@/lib/jaa-tapahtuma'
import { recordClick } from '@/lib/preferences'
import { useFavorites } from '@/contexts/FavoritesContext'
import { useLanguage } from '@/contexts/LanguageContext'
import { syotteenLaji, kortinAika, ISON_KUVAN_MINIMI, type SyoteKuva } from '@/lib/syote'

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
  /** Kärkikortin syy ("Illan isoin keikka"), käännösavain (lib/syote karjenSyyt). */
  syy?: TranslationKey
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

export default function SyoteKortti({ event: e, kuva: annettuKuva, syy, onOpen, ensimmainen, naytaPaiva, kuvatOdottavat }: Props) {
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
  // Kellonaikalapun teksti: sama sääntö kuin lajinäkymän rivillä (lib/syote).
  const aika = kortinAika(e, lang === 'en' ? 'en' : 'fi', t('feed.time_prefix'), !!naytaPaiva)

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
        <div aria-hidden className="w-9 h-9 rounded-full shrink-0 flex items-center justify-center text-[14px] font-bold tarinarengas">
          {(paikka.trim()[0] || '✦').toUpperCase()}
        </div>
        <div className="min-w-0">
          <p className="text-[14px] font-bold text-white leading-tight truncate">{paikka || ' '}</p>
          {laji && <p className="text-[13px] font-medium leading-tight mt-0.5" style={{ color: 'rgba(255,255,255,.62)' }}>{t(laji.tKey as TranslationKey)}</p>}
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
        {/* Ilmainen-lappu kuvan päältä poistettu (omistaja 18.12.2026): sama
            tieto on tekstirivillä kellonajan vieressä, ja kuva jää puhtaaksi. */}
        {e.soldOut && (
          <span className="absolute left-3 top-3 px-2.5 py-1 rounded-lg text-[13px] font-semibold" style={{ background: 'rgba(10,10,14,.72)', color: '#ff9a9a', border: '1px solid rgba(239,68,68,.45)', backdropFilter: 'blur(6px)' }}>{t('detail.sold_out')}</span>
        )}
        {sykays > 0 && (
          <span key={sykays} aria-hidden className="syote-sykays absolute left-1/2 top-1/2 text-white pointer-events-none">
            <Heart size={110} fill="currentColor" strokeWidth={0} />
          </span>
        )}
      </div>

      {/* Sydän, jako ja pääpainike: sydän ja jakonuoli vasemmalla kuvan alla
          kuten Instagramissa (omistaja 16.12.2026), pääpainike oikealla. */}
      <div className="flex items-center pt-1">
        <button type="button" onClick={() => toggle(e)} aria-label={t('detail.save_fav')} aria-pressed={fav}
          className="w-11 h-11 -ml-2.5 flex items-center justify-center rounded-[14px] transition-transform active:scale-90"
          style={{ color: fav ? '#ff5a7a' : '#fff' }}>
          <Heart size={24} strokeWidth={1.75} fill={fav ? 'currentColor' : 'none'} />
        </button>
        <button type="button" onClick={() => { void jaaTapahtuma(e, lang === 'en' ? 'en' : 'fi', t, 'feed') }} aria-label={t('share.aria_label')}
          className="w-11 h-11 mr-auto flex items-center justify-center rounded-[14px] text-white transition-transform active:scale-90">
          <Send size={22} strokeWidth={1.75} />
        </button>
        {liput && (
          <a href={liput} target="_blank" rel="noopener noreferrer"
            onClick={() => {
              let domain = ''
              try { domain = new URL(liput).hostname.replace(/^www\./, '') } catch { /* ei osoite */ }
              track('ticket_click', { surface: 'feed', eventId: e.id, label: e.title, meta: domain })
            }}
            // Hillitty tekstilinkki, ei täytetty nappi (omistaja 18.12.2026:
            // "ihmisiä kiinnostaa tapahtumat eikä yritetä ylimyydä"). Iso
            // Osta liput -nappi on infokortissa; tämä on oikotie sille, joka
            // jo tietää haluavansa liput. Korkeus 44 px pitää osuma-alueen.
            className="h-11 pl-3 flex items-center text-[14px] font-semibold text-white">
            {t('discover.tickets')} →
          </a>
        )}
      </div>

      {/* Tiedot */}
      <div onClick={avaa} className="pt-0.5 cursor-pointer">
        {/* Syy, miksi tämä on kärjessä: tekee listasta suosituksen. */}
        {syy && (
          <p className="text-[13px] font-semibold text-white leading-snug mb-0.5">
            <span aria-hidden style={{ color: 'var(--kor)' }}>✦ </span>{t(syy)}
          </p>
        )}
        {/* Kellonaika ja hinta yhtenä tekstirivinä: "klo 19.00 · 29,90 €". */}
        {(aika || e.isFree || e.price) && (
          <p className="flex items-baseline gap-1.5 min-w-0 text-[14px] leading-snug">
            {aika && <span className="shrink-0 font-semibold text-white">{aika}</span>}
            {aika && (e.isFree || e.price) && <span aria-hidden style={{ color: 'rgba(255,255,255,.4)' }}>·</span>}
            {e.isFree
              ? <span className="font-semibold" style={{ color: '#34d399' }}>{t('common.free')}</span>
              : e.price ? <span className="font-medium truncate min-w-0" style={{ color: 'rgba(255,255,255,.62)' }}>{e.price}</span> : null}
          </p>
        )}
        <h2 className="text-[16px] font-bold text-white mt-1" style={{ lineHeight: 1.3 }}>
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
        {kuvaus && <p className="text-[14px] mt-1 line-clamp-2" style={{ color: 'rgba(255,255,255,.6)', lineHeight: 1.4 }}>{kuvaus}</p>}
      </div>
    </article>
  )
}
