import type { ReactNode } from 'react'

/** Avattava osio laskeutumissivun omassa sisällössä sovellusnäkymän alla.
 *
 *  MIKSI (omistaja 11.12.2026: "laskeutumissivujen pitäisi näyttää samalta
 *  kuin oikea sovellus"). Sovellusnäkymän alla oli sama ohjelma toiseen
 *  kertaan pitkänä listana ja kymmenien linkkisirujen pilvi, eri tyylillä
 *  kuin sovellus. Nyt sivun loppuun jää näkyviin vain otsikko ja lyhyt
 *  kuvaus; listat ovat tämän takana.
 *
 *  HAKUKONE. Sisältö on HTML:ssä koko ajan, myös suljettuna: <details> ei
 *  poista mitään DOMista, joten Google lukee jokaisen tapahtuman ja linkin.
 *  Tämä EI ole piilotekstiä: kävijä näkee saman sisällön yhdellä
 *  napautuksella. Sisältöä ei saa siirtää JavaScriptillä ladattavaksi eikä
 *  näyttää vain hakukoneelle.
 *
 *  Otsikko on <h2> summaryn sisällä (HTML sallii yhden otsikon summaryssa),
 *  joten sivun otsikkorakenne säilyy. Ei JavaScriptiä: toimii palvelimen
 *  HTML:nä ja ilman hydraatiota. */
export default function Listaosio({ otsikko, lisa, children }: { otsikko: ReactNode; lisa?: ReactNode; children: ReactNode }) {
  return (
    <details className="group mt-4 rounded-2xl" style={{ background: 'rgba(255,255,255,.03)', border: '1px solid rgba(255,255,255,.07)' }}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <h2 className="text-[13px] font-bold text-white/60">
          {otsikko}
          {lisa != null && <span className="font-medium text-white/30"> · {lisa}</span>}
        </h2>
        <span aria-hidden className="text-white/35 transition-transform group-open:rotate-180">▾</span>
      </summary>
      <div className="px-3 pb-4 pt-1">{children}</div>
    </details>
  )
}
