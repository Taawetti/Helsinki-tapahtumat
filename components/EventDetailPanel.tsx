'use client'

import { useEffect, useRef, useState, useCallback, useSyncExternalStore } from 'react'
import Link from 'next/link'
import { X, MapPin, Clock, ExternalLink, Ticket, Navigation, Share2, MessageCircle, Copy, Check, Heart, Globe, CalendarDays } from 'lucide-react'
import { Event } from '@/lib/types'
import { track } from '@/lib/track'
import { affiliateUrl, formatDate, formatDateRange, formatTime } from '@/lib/utils'
import { canBuyTickets } from '@/lib/tickets'
import { shareUrlFor, externalUrlFor, ctaKohde } from '@/lib/event-links'
import { naytettavaKuvaus } from '@/lib/event-text'
import { classifyEventCategory } from '@/lib/event-category'
import { useFavorites } from '@/contexts/FavoritesContext'
import { useLanguage } from '@/contexts/LanguageContext'
import { VENUE_PAGES } from '@/lib/venue-pages'
import { useDialogiFokus } from '@/hooks/useDialogiFokus'
import { useTaaksepain } from '@/hooks/useTaaksepain'
import { tilaaSuunnitelma, onSuunnitelmassa, poistaViitteella, lisaaTapahtuma } from '@/lib/suunnitelma'
import { naytaToast } from '@/lib/toast'
import IltaEhdotus from '@/components/IltaEhdotus'
import { helsinkiDateOf } from '@/lib/helsinki-time'

interface Props {
  event: Event | null
  onClose: () => void
  /** "Paikan kaikki tapahtumat" paikoille joilla EI ole omaa ohjelmasivua:
   *  kutsuja suodattaa listan paikan nimellä. */
  onShowVenueEvents?: (venueName: string) => void
  /** Etäisyys käyttäjän sijainnista (km), kun kartta on saanut sijaintiluvan
   *  (HANDOFF-kartta-v2 §7): näytetään osoiterivillä "650 m sinusta". */
  etaisyysKm?: number | null
  /** Jaettu linkki (/e/[id]) avaa sovelluksen tämä paneeli VALMIIKSI auki:
   *  ei liukuanimaatiota ensimmäisellä piirrolla, jotta vastaanottaja näkee
   *  kortin heti — myös palvelimen HTML:ssä ennen hydraatiota. */
  avattuHeti?: boolean
  /** Kartan kevyt rivi: kuvaus on vielä matkalla (hooks/useTaydennettyTapahtuma). */
  kuvausLatautuu?: boolean
}

export default function EventDetailPanel({ event, onClose, onShowVenueEvents, avattuHeti = false, etaisyysKm, kuvausLatautuu = false }: Props) {
  const panelRef = useRef<HTMLDivElement>(null)
  // Fokus paneeliin, Tab-loukku, palautus avaajaan (Escape sidottu alla).
  // HUOM: open on !!event eikä true — komponentti on AINA mountattuna
  // (event voi olla null), joten true ajaisi effektin kerran refin ollessa
  // vielä null eikä fokus siirtyisi koskaan.
  useDialogiFokus(!!event, panelRef)
  const innerRef = useRef<HTMLDivElement>(null)
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Stable ref so touch handler never captures a stale onClose
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  const [copied, setCopied] = useState(false)
  // Paikan oma kotisivu: haetaan VAIN kun tapahtumalla ei ole kelvollista
  // ulkoista linkkiä (ainoa tiedossa oleva veisi kilpailevaan
  // tapahtumakalenteriin). Näin kilpailijalinkin tilalle saadaan paikan
  // oikea sivu — mitattu 25.8.2026: 23 % näistä tapahtumista saa osuman.
  const [venueSite, setVenueSite] = useState<string | null>(null)
  const [showShare, setShowShare] = useState(false)
  const [slideIn, setSlideIn] = useState(avattuHeti)
  const { toggle, isFavorite } = useFavorites()
  const { t, lang } = useLanguage()
  const fav = event ? isFavorite(event.id) : false

  function buildShareText(event: Event): string {
    const date = `${formatDate(event.startTime, lang)} ${t('share.at_time')} ${formatTime(event.startTime, lang)}`
    const loc = event.location?.name ? ` @ ${event.location.name}` : ''
    const free = event.isFree ? ` 🎁 ${t('common.free_ticket')}` : ''
    return `${event.title}\n${date}${loc}${free}\n\n${t('share.found_in')}`
  }

  // Slide-in: double-rAF so the panel is painted off-screen before transitioning.
  // Avoids the 1-2 frame flash at wrong position that CSS animation classes cause on iOS.
  useEffect(() => {
    if (!event) return
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setSlideIn(true)))
    return () => cancelAnimationFrame(id)
  }, [event])

  useEffect(() => {
    if (!event) return
    const handleKey = (e: KeyboardEvent) => { if (e.key === 'Escape') handleClose() }
    document.addEventListener('keydown', handleKey)
    return () => document.removeEventListener('keydown', handleKey)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event])

  // Päättynyt tapahtuma (vanha jaettu linkki): kerrotaan että se on ohi.
  // Lasketaan vasta selaimessa timeoutin kautta — palvelimen HTML voi olla
  // välimuistista, ja palvelimen/selaimen eri kello tuottaisi hydraatiovirheen.
  const [paattynyt, setPaattynyt] = useState(false)
  useEffect(() => {
    const t0 = setTimeout(() => {
      if (!event) { setPaattynyt(false); return }
      const loppu = event.endTime ? Date.parse(event.endTime) : Date.parse(event.startTime) + 3 * 3_600_000
      setPaattynyt(!Number.isNaN(loppu) && loppu < Date.now())
    }, 0)
    return () => clearTimeout(t0)
  }, [event])

  // Selaimen paluuele: keskitetty paluupino (hooks/useTaaksepain) työntää
  // historiamerkinnän ja kutsuu handleClosea eleestä — vanha per-paneeli
  // pushState/popstate-lohko poistettu 6.9.2026, jottei kerrosten
  // päällekkäisyys tuota tuplapaluita.
  useTaaksepain(!!event, handleClose)
  // "Lisää suunnitelmaan" -tila: peilaa suunnitelmavarastoa.
  const suunnitelmassa = useSyncExternalStore(tilaaSuunnitelma, () => event?.id ? onSuunnitelmassa(event?.id) : false, () => false)
  const suunnitelmaKlik = () => {
    if (!event) return
    if (suunnitelmassa) poistaViitteella(event.id)
    // Toast (HANDOFF-mobiili §5): "✓ Lisätty suunnitelmaan" + Näytä — piirtyy
    // HomeClientin ToastHostissa, vain mobiilissa.
    else if (lisaaTapahtuma(event)) naytaToast({ teksti: t('plan.toast_added'), toiminto: { label: t('plan.toast_show'), tyyppi: 'nayta-suunnitelma' } })
    else alert(t('plan.full'))
  }


  // Swipe-down-to-close: listen for touch on the outer panel.
  // Uses direct DOM listeners (passive:false) so preventDefault() works on iOS.
  // Only intercepts downward swipes when the inner scroll is at the top.
  useEffect(() => {
    if (!event) return
    const panel = panelRef.current
    if (!panel) return

    let startY = 0, startX = 0, dragging = false, curDelta = 0
    const CLOSE_THRESHOLD = 100
    const SPRING = 'transform 340ms cubic-bezier(0.32,0.72,0,1)'
    const EASE_OUT = 'transform 260ms cubic-bezier(0.4,0,1,1)'

    const onStart = (e: TouchEvent) => {
      startY = e.touches[0].clientY
      startX = e.touches[0].clientX
      dragging = false
      curDelta = 0
      panel.style.transition = 'none'
    }

    const onMove = (e: TouchEvent) => {
      const dy = e.touches[0].clientY - startY
      const dx = e.touches[0].clientX - startX
      const scrollTop = innerRef.current?.scrollTop ?? 0

      if (!dragging) {
        // Only start dragging for a clearly downward gesture at the top of the scroll
        if (dy > 8 && dy > Math.abs(dx) && scrollTop <= 0) {
          dragging = true
        } else {
          panel.style.transition = SPRING
          return
        }
      }

      e.preventDefault() // prevents inner scroll while panel is being dragged
      curDelta = Math.max(0, dy)
      panel.style.transform = `translateY(${curDelta}px)`
    }

    const onEnd = () => {
      if (!dragging) { panel.style.transition = SPRING; return }
      dragging = false

      if (curDelta >= CLOSE_THRESHOLD) {
        // Past threshold — animate off-screen and close
        panel.style.transition = EASE_OUT
        panel.style.transform = 'translateY(110%)'
        if (closeTimer.current) clearTimeout(closeTimer.current)
        closeTimer.current = setTimeout(() => {
          onCloseRef.current() // paluupino kuittaa historiamerkinnän
        }, 260)
      } else {
        // Below threshold — snap back
        panel.style.transition = SPRING
        panel.style.transform = 'translateY(0)'
      }
      curDelta = 0
    }

    panel.addEventListener('touchstart', onStart, { passive: true })
    panel.addEventListener('touchmove', onMove, { passive: false })
    panel.addEventListener('touchend', onEnd, { passive: true })
    panel.addEventListener('touchcancel', onEnd, { passive: true })

    return () => {
      panel.removeEventListener('touchstart', onStart)
      panel.removeEventListener('touchmove', onMove)
      panel.removeEventListener('touchend', onEnd)
      panel.removeEventListener('touchcancel', onEnd)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event?.id])

  // Paikan kotisivun haku (ks. venueSite yllä). Nollataan aina kun tapahtuma
  // vaihtuu, jottei edellisen paikan linkki jää näkyviin.
  const needsVenueSite = !!event && !externalUrlFor(event)
  const venueName = event?.location?.name ?? ''
  useEffect(() => {
    let alive = true
    const t0 = setTimeout(() => {
      setVenueSite(null)
      if (!needsVenueSite || !venueName) return
      fetch(`/api/venue-site?name=${encodeURIComponent(venueName)}`)
        .then((r) => (r.ok ? r.json() : { www: null }))
        .then((d) => { if (alive) setVenueSite(typeof d?.www === 'string' ? d.www : null) })
        .catch(() => { /* paikan sivu on lisä, ei ehto */ })
    }, 0)
    return () => { alive = false; clearTimeout(t0) }
  }, [needsVenueSite, venueName])

  function handleClose() {
    if (closeTimer.current) clearTimeout(closeTimer.current)
    setSlideIn(false)
    closeTimer.current = setTimeout(() => {
      onClose() // paluupino kuittaa historiamerkinnän kun event tyhjenee
    }, 350)
  }

  if (!event) return null

  // Karttahaku: PAIKAN NIMI mukaan. Ilman sitä osoitteeton tapahtuma haki
  // pelkällä "Helsinki"-sanalla ja kartta avautui keskustaan — mitattu
  // 25.8.2026: 271 tapahtumaa 1280:stä oli tässä tilassa.
  const mapsQuery = event.location
    ? [event.location.name, event.location.streetAddress, event.location.city]
        .filter(Boolean).join(', ')
    : ''
  const mapsUrl = mapsQuery ? `https://maps.google.com/?q=${encodeURIComponent(mapsQuery)}` : null

  // Transit directions via Google Maps (shows HSL routes in Helsinki automatically)
  const transitUrl = event.location
    ? event.location.lat && event.location.lon
      ? `https://maps.google.com/maps?daddr=${event.location.lat},${event.location.lon}&travelmode=transit`
      : `https://maps.google.com/maps?daddr=${encodeURIComponent(mapsQuery)}&travelmode=transit`
    : null

  // CTA-KASKADI lasketaan kerran, koska sekä paikkalohkon pikkulinkki että
  // alalaidan päänappi tarvitsevat saman tiedon: sama toiminto ei saa näkyä
  // paneelissa kahdesti.
  const ulkoinenUrl = externalUrlFor(event)
  const paikanNimi = event.location?.name?.trim() ?? ''
  const paikanTapahtumatSaatavilla = !!paikanNimi && !!onShowVenueEvents
  const ctaTyyppi = ctaKohde(ulkoinenUrl, venueSite, paikanTapahtumatSaatavilla)
  // Englanniksi ilmoittajan oma englanninkielinen teksti voittaa konekäännöksen
  // (lib/tapahtumakorjaukset aseta.descriptionEn; omistaja 4.11.2026).
  const naytaKuvaus = lang === 'en' && event.descriptionEn ? event.descriptionEn : naytettavaKuvaus(event)

  // ── Pääpainikkeet (HANDOFF-mobiili §5) ──────────────────────────────────
  // Mobiilissa HETI otsikon alla kaksi rinnakkaista 52 px nappia: vasemmalla
  // lipun/lisätiedon CTA, oikealla "Lisää suunnitelmaan". Työpöydällä samat
  // napit pysyvät paneelin alaosassa entisessä muodossaan. Sama JSX-rakentaja
  // molemmille, jotta mittaus (ticket_click/external_click/venue_events) ja
  // kaskadi (ctaKohde) pysyvät yhdessä paikassa.
  const paaNappi = (mobiili: boolean) => {
    const kuori = mobiili
      ? 'flex items-center justify-center gap-2 h-[52px] rounded-[14px] bg-[color:var(--info-nappi)] hover:bg-[color:var(--info-nappi2)] text-[color:var(--info-teksti)] font-extrabold text-[15px] transition-colors'
      : 'flex items-center justify-center gap-2 bg-[color:var(--info-nappi)] hover:bg-[color:var(--info-nappi2)] text-[color:var(--info-teksti)] font-bold text-sm py-3.5 rounded-xl transition-colors'
    if (ctaTyyppi === 'paikan_tapahtumat') {
      /* Kun tapahtumasta ei tiedetä linkkiä eikä paikan sivua, päänappi on
         SOVELLUKSEN OMA toiminto eikä hakukone (ks. lib/event-links ctaKohde).
         onShowVenueEvents sulkee paneelin itse. */
      return (
        <button
          onClick={() => {
            track('venue_events', { surface: 'detail', eventId: event.id, label: paikanNimi })
            onShowVenueEvents?.(paikanNimi)
          }}
          className={kuori}
        >
          <CalendarDays size={15} />
          <span className="truncate">{t('detail.venue_events')}</span>
        </button>
      )
    }
    if (ctaTyyppi !== 'ulkoinen' && ctaTyyppi !== 'paikan_sivu') return null
    const external = ctaTyyppi === 'ulkoinen' ? ulkoinenUrl : null
    const href = external ?? venueSite!
    const label = external
      ? (canBuyTickets(event) ? t('detail.buy_tickets') : t('detail.read_more'))
      : `${paikanNimi || t('detail.venue_site')} →`
    return (
      /* TÄRKEIN MITATTAVA. Erotellaan oikea lippukauppa (ticket_click)
         muusta uloslinkistä (external_click): vain lippukauppaklikki on
         myyntiargumentti. Erottelun tekee canBuyTickets — sama portti
         joka päättää näkyykö "Osta liput" lainkaan.

         HUOM: linkki vie käyttäjän POIS sivulta, joten tavallinen fetch
         ehdittäisiin perua. lib/track lähettää poistuttaessa
         sendBeaconilla, joka jää selaimen hoidettavaksi. */
      <a
        href={external ? (affiliateUrl(external) || external) : href}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => {
          const kohde = external ? (affiliateUrl(external) || external) : href
          let domain = ''
          try { domain = new URL(kohde).hostname.replace(/^www\./, '') } catch { /* ei osoite */ }
          track(external && canBuyTickets(event) ? 'ticket_click' : 'external_click', {
            surface: 'detail',
            eventId: event.id,
            label: event.title,
            meta: domain,
          })
        }}
        className={kuori}
      >
        {external ? <Ticket size={15} /> : <Globe size={15} />}
        <span className="truncate">{label}</span>
        <ExternalLink size={13} className="opacity-70 shrink-0" />
      </a>
    )
  }
  /** Lisää suunnitelmaan — Suunnitelma-välilehden keräilynappi. Mobiilissa
   *  HANDOFFin tyyli (aksenttireunus 1.5 px, lisättynä ✓ ja vaaleampi teksti);
   *  taysi = ainoa nappi rivillä (ei CTA:ta) → koko leveys. */
  const suunnitelmaNappi = (mobiili: boolean, taysi = false) => mobiili ? (
    <button onClick={suunnitelmaKlik}
      className={`flex items-center justify-center gap-2 h-[52px] px-2 rounded-[14px] font-extrabold text-[15px] leading-tight text-center transition-all active:scale-[.99] ${taysi ? 'col-span-2' : ''}`}
      style={suunnitelmassa
        ? { background: 'rgba(var(--kor-rgb),.14)', border: '1.5px solid rgba(var(--kor-rgb),.7)', color: 'var(--kor-vaalea2)' }
        : { background: 'rgba(var(--kor-rgb),.08)', border: '1.5px solid rgba(var(--kor-rgb),.45)', color: 'var(--kor-vaalea)' }}>
      {suunnitelmassa ? `✓ ${t('plan.added')}` : `🗓 ${t('plan.add')}`}
    </button>
  ) : (
    <button onClick={suunnitelmaKlik}
      className="w-full py-3 rounded-xl font-black text-[13.5px] transition-all active:scale-[.99]"
      style={suunnitelmassa
        ? { background: 'rgba(var(--kor-rgb),.14)', border: '1px solid rgba(var(--kor-rgb),.4)', color: 'var(--kor-vaalea)' }
        : { background: 'rgba(255,255,255,.06)', border: '1px solid rgba(255,255,255,.12)', color: 'rgba(255,255,255,.85)' }}>
      {suunnitelmassa ? `✓ ${t('plan.added')}` : `🗓 ${t('plan.add')}`}
    </button>
  )
  const mobiiliCta = paaNappi(true)

  const shareText = buildShareText(event)
  // Jakolinkki: oma tapahtumasivu kun /e/[id] osaa sen ratkaista, muuten
  // ulkoinen linkki — mutta EI KOSKAAN kilpailevaan tapahtumakalenteriin
  // (lib/event-links). Aiemmin tämä katsoi source-kenttää, ja koska stadissa
  // merkitsee tapahtumansa 'linked-events'-lähteeksi, jokainen jako niistä
  // osoitti 404-sivulle (mitattu 25.8.2026).
  const shareUrl = shareUrlFor(event, 'https://mitatanaan.fi', lang === 'en' ? 'en' : 'fi')

  // Jaon tilannekuva palvelimelle (fire-and-forget, keepalive: pyyntö
  // selviää vaikka WhatsApp avautuisi heti päälle). Selain lähettää VAIN
  // tunnisteen ja päivän; palvelin hakee tapahtuman omasta koosteestaan
  // (app/api/jaa-tapahtuma). Jos tämä ei onnistu, linkki toimii silti
  // koosteen kautta (?d= jakolinkissä).
  function ilmoitaJako() {
    if (!event) return
    try {
      const d = helsinkiDateOf(event.startTime)
      fetch('/api/jaa-tapahtuma', {
        method: 'POST', keepalive: true,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: event.id, d }),
      }).catch(() => {})
    } catch { /* jako ei saa kaatua tähän */ }
  }

  async function handleNativeShare() {
    ilmoitaJako()
    if (navigator.share) {
      try {
        await navigator.share({ title: event!.title, text: shareText, url: shareUrl })
      } catch {}
    } else {
      setShowShare(true)
    }
  }

  function handleWhatsApp() {
    ilmoitaJako()
    const text = encodeURIComponent(`${shareText}\n${shareUrl}`)
    window.open(`https://wa.me/?text=${text}`, '_blank')
  }

  function handleCopy() {
    ilmoitaJako()
    navigator.clipboard.writeText(`${shareText}\n${shareUrl}`)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <>
      {/* Backdrop — no blur (backdrop-filter kills GPU perf on iOS during animation) */}
      <div className="fixed inset-0 z-40 bg-black/60" onClick={handleClose} aria-hidden />

      {/*
        Outer: ONLY transform — no overflow-y, no scroll.
        iOS Safari jank source: transform + overflow-y on the same element.
        Outer clips rounded corners (overflow:hidden), inner handles scroll.
      */}
      <div
        ref={panelRef}
        role="dialog"
        aria-modal
        tabIndex={-1}
        aria-label={event.title}
        className="fixed inset-x-0 bottom-0 z-50 rounded-t-3xl overflow-hidden md:inset-x-auto md:right-0 md:top-0 md:bottom-0 md:rounded-none md:w-full md:max-w-lg"
        style={{
          transform: slideIn ? 'translateY(0)' : 'translateY(100%)',
          transition: 'transform 340ms cubic-bezier(0.32,0.72,0,1)',
          willChange: 'transform',
        }}
      >
      {/* Scrollable inner — no transform here */}
      <div ref={innerRef} className="h-[92dvh] overflow-y-auto bg-[#0e1117] shadow-2xl md:h-full">
        {/* Drag handle — mobile only */}
        <div className="md:hidden flex justify-center pt-3 pb-1 shrink-0">
          <div className="w-10 h-1 rounded-full bg-white/20" />
        </div>
        {/* Hero image */}
        <div className="relative h-60 w-full bg-[#1a1f2e] shrink-0">
          {event.image ? (
            <img src={event.image} alt={event.title} className="absolute inset-0 w-full h-full object-cover" />
          ) : (
            <div className="h-full w-full bg-gradient-to-br from-[color:var(--info)]/40 to-indigo-900/60" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#0e1117] via-black/20 to-transparent" />

          {/* Top buttons */}
          <div className="absolute top-4 right-4 flex gap-2">
            <button
              onClick={handleNativeShare}
              className="p-3.5 md:p-2 bg-black/50 hover:bg-black/80 backdrop-blur-sm rounded-full text-white/70 hover:text-white transition-colors"
              aria-label={t('detail.share_label')}
            >
              <Share2 size={16} />
            </button>
            <button
              onClick={() => event && toggle(event)}
              style={{
                background: fav ? '#ec4899' : 'rgba(0,0,0,0.5)',
                color: fav ? '#fff' : 'rgba(255,255,255,0.7)',
              }}
              className="p-3.5 md:p-2 rounded-full transition-all"
              aria-label={t('detail.save_fav')}
            >
              <Heart size={16} fill={fav ? 'currentColor' : 'none'} />
            </button>
            <button
              onClick={handleClose}
              className="p-3.5 md:p-2 bg-black/50 hover:bg-black/80 rounded-full text-white transition-colors"
              aria-label={t('detail.close')}
            >
              <X size={16} />
            </button>
          </div>

          {event.isFree && (
            <span className="absolute top-4 left-4 bg-emerald-500 text-white text-xs font-bold px-3 py-1 rounded-full">
              🎁 {t('common.free_ticket')}
            </span>
          )}
        </div>

        {/* Content */}
        <div className="p-6 space-y-5">
          <h2 className="text-[22px] md:text-xl font-extrabold md:font-bold text-white leading-[1.25] md:leading-tight" style={{ letterSpacing: '-0.02em' }}>{event.title}</h2>

          {/* MOBIILI: pääpainikkeet heti otsikon alla (HANDOFF-mobiili §5).
              Sama paikka kuin ravintolapaneelissa. */}
          <div className="grid grid-cols-2 gap-2.5 md:hidden">
            {mobiiliCta}
            {suunnitelmaNappi(true, !mobiiliCta)}
          </div>

          {/* Meta card */}
          <div className="space-y-3 bg-white/4 rounded-xl p-4 border border-white/6">
            <div className="flex items-start gap-3 text-sm">
              <Clock size={15} className="text-[color:var(--info)] mt-0.5 shrink-0" />
              <span className="text-white/80">{formatDateRange(event.startTime, event.endTime, lang)}</span>
              {paattynyt && (
                <span className="shrink-0 text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/25">
                  {t('detail.ended')}
                </span>
              )}
              {event.soldOut && (
                <span className="shrink-0 text-[11px] font-bold px-2 py-0.5 rounded-full bg-red-500/15 text-red-300 border border-red-500/25">
                  {t('detail.sold_out')}
                </span>
              )}
            </div>
            {event.location && (
              <div className="flex items-start gap-3 text-sm">
                <MapPin size={15} className="text-[color:var(--info)] mt-0.5 shrink-0" />
                <div className="min-w-0">
                  {event.location.name && <p className="text-white/80 font-medium">{event.location.name}</p>}
                  {event.location.streetAddress && (
                    <p className="text-white/60 text-xs mt-0.5">{event.location.streetAddress}, {event.location.city}</p>
                  )}
                  {typeof etaisyysKm === 'number' && Number.isFinite(etaisyysKm) && (
                    <p className="text-xs mt-0.5 font-semibold" style={{ color: 'var(--kor-vaalea)' }}>
                      📍 {etaisyysKm < 1 ? `${Math.round(etaisyysKm * 1000)} m` : `${etaisyysKm.toFixed(1)} km`} {t('detail.from_you')}
                    </p>
                  )}
                  {/* PAIKAN KAIKKI TAPAHTUMAT — footerin keikkapaikkalinkit
                      siirrettiin tänne, kontekstiin jossa niitä tarvitaan
                      (omistaja: "tuolta alhaalta niitä kukaan ei klikkaile").
                      Oma ohjelmasivu voittaa; muille paikoille haku. */}
                  {(() => {
                    const ln = event.location.name?.trim()
                    if (!ln) return null
                    const lnLower = ln.toLowerCase()
                    const venuePage = VENUE_PAGES.find((v) => {
                      const vn = v.name.toLowerCase()
                      return vn === lnLower || (lnLower.length >= 4 && vn.includes(lnLower)) || (vn.length >= 4 && lnLower.includes(vn))
                    })
                    return venuePage ? (
                      <Link href={`/ohjelma/${venuePage.slug}`}
                        onClick={onClose}
                        className="inline-flex items-center gap-1 text-[color:var(--info-vaalea)] hover:text-[color:var(--info-vaalea2)] text-xs font-semibold mt-1.5 transition-colors">
                        📅 {t('detail.venue_events')} →
                      </Link>
                    ) : onShowVenueEvents && ctaTyyppi !== 'paikan_tapahtumat' ? (
                      /* Piilossa kun ALALAIDAN päänappi tekee jo täsmälleen
                         saman — muuten sama toiminto näkyisi paneelissa
                         kahdesti (pikkulinkki + iso nappi). */
                      <button onClick={() => onShowVenueEvents(ln)}
                        className="inline-flex items-center gap-1 text-[color:var(--info-vaalea)] hover:text-[color:var(--info-vaalea2)] text-xs font-semibold mt-1.5 transition-colors">
                        📅 {t('detail.venue_events')} →
                      </button>
                    ) : null
                  })()}
                </div>
              </div>
            )}
            {!event.isFree && event.price && (
              <div className="flex items-center gap-3 text-sm">
                <Ticket size={15} className="text-[color:var(--info)] shrink-0" />
                <span className="text-white/80">{event.price}</span>
              </div>
            )}
          </div>

          {/* Description */}
          {naytaKuvaus && (
            <p className="text-white/60 text-sm leading-relaxed whitespace-pre-line">
              {naytaKuvaus
                .replace(/<br\s*\/?>/gi, '\n')
                .replace(/<\/p>/gi, '\n')
                .replace(/<[^>]+>/g, '')
                .replace(/&nbsp;/g, ' ')
                .replace(/&amp;/g, '&')
                .replace(/&lt;/g, '<')
                .replace(/&gt;/g, '>')
                .replace(/&quot;/g, '"')
                .replace(/\n{3,}/g, '\n\n')
                .trim()}
            </p>
          )}
          {/* Kartan kevyt rivi: kuvaus täydentyy hetken päästä (ei tyhjää aukkoa). */}
          {!naytaKuvaus && kuvausLatautuu && (
            <p className="text-white/35 text-sm">{t('detail.description_loading')}</p>
          )}

          {/* Tags. Englanniksi lähteen suomenkielisiä tageja ei näytetä raakana
              ('osallistuminen', 'Kivenlahti') vaan yksi johdettu kategoria — sama
              luokittelu kuin julistekortin ylätekstissä. */}
          {event.categories.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {(lang === 'en' ? [t(classifyEventCategory(event.categories).tKey)] : event.categories).map((cat) => (
                <span key={cat} className="bg-white/5 text-white/40 text-xs px-2.5 py-1 rounded-full border border-white/8">
                  {cat}
                </span>
              ))}
            </div>
          )}

          {/* Share section */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-white/25 uppercase tracking-widest">{t('detail.share_with')}</p>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={handleWhatsApp}
                className="flex flex-col items-center gap-1.5 bg-[#25D366]/10 hover:bg-[#25D366]/20 border border-[#25D366]/20 rounded-xl py-3 px-2 transition-colors"
              >
                <MessageCircle size={18} className="text-[#25D366]" />
                <span className="text-[#25D366] text-[11px] font-semibold">WhatsApp</span>
              </button>

              <button
                onClick={handleCopy}
                className={`flex flex-col items-center gap-1.5 border rounded-xl py-3 px-2 transition-all ${copied ? 'bg-emerald-500/10 border-emerald-500/30' : 'bg-white/5 border-white/10 hover:bg-white/8'}`}
              >
                {copied ? <Check size={18} className="text-emerald-400" /> : <Copy size={18} className="text-white/50" />}
                <span className={`text-[11px] font-semibold ${copied ? 'text-emerald-400' : 'text-white/40'}`}>
                  {copied ? t('detail.copied') : t('detail.copy')}
                </span>
              </button>
            </div>
          </div>

          {/* CTA-nappi. KILPAILIJALLE EI OHJATA (omistaja 25.8.2026): jos
              tapahtuman ainoa tiedossa oleva osoite on kilpailevan
              tapahtumakalenterin, näytetään sen sijaan paikan oma sivu — ja
              jos sitäkään ei tunneta, haku tapahtuman nimellä. Näin kortti
              ei jää umpikujaksi (näillä tapahtumilla on mitatusti kuvaus vain
              31 %:lla ja kuva 11 %:lla, joten paneelissa ei ole muuta luettavaa). */}
          <div className="flex flex-col gap-2.5 pt-1">
            {/* TYÖPÖYTÄ: Lisää suunnitelmaan + päänappi paneelin alaosassa kuten
                ennen. Mobiilissa ne ovat otsikon alla (yllä) → tässä piilossa. */}
            <div className="hidden md:contents">
              {suunnitelmaNappi(false)}
              {paaNappi(false)}
            </div>
            {(mapsUrl || transitUrl) && (
              <div className="grid grid-cols-2 gap-2">
                {mapsUrl && (
                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center gap-1.5 bg-white/5 hover:bg-white/8 text-white/60 font-medium text-sm py-3 rounded-xl border border-white/8 transition-colors"
                  >
                    <Navigation size={14} />
                    {t('detail.map')}
                  </a>
                )}
                {transitUrl && (
                  <a
                    href={transitUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center gap-1.5 bg-[color:var(--info)]/10 hover:bg-[color:var(--info)]/20 text-[color:var(--info-vaalea)] font-medium text-sm py-3 rounded-xl border border-[color:var(--info)]/20 transition-colors"
                  >
                    <Navigation size={14} />
                    {t('detail.directions')}
                  </a>
                )}
              </div>
            )}
          </div>

          {/* "Tee tästä ilta": ruoka ennen ja jatkot jälkeen, kortin viimeisenä
              lohkona (omistaja 18.12.2026: "saa lisätä lohkon loppuun").
              Mikään yllä oleva ei muuttunut. */}
          <IltaEhdotus event={event} />
        </div>
      </div>{/* /scrollable inner */}
      </div>{/* /animated outer */}
    </>
  )
}
