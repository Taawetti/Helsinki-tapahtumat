import type { ReactNode } from 'react'

/** Laskeutumissivun näkyvä pääotsikko (H1) sovellusnäkymän alla.
 *
 *  Aiemmin jokaisen laskeutumissivun H1 oli piilotettu (sr-only), koska
 *  sovellusnäkymällä on oma otsikkorivinsä. Sivulla ei silloin ollut yhtään
 *  näkyvää pääotsikkoa, ja hakukone antaa piilotetulle tekstille vähemmän
 *  painoa (lib/seo-otsikot, 11.12.2026). Otsikko on sivun oman sisällön
 *  alussa, joten sovellusnäkymä pysyy ennallaan.
 *
 *  lisa = otsikon täsmennys omalla rivillään ("94 tietovisaa viikossa").
 *  Se on H1:n sisällä, joten hakukone lukee sen osana otsikkoa, mutta
 *  ruudulla se on pienempi eikä otsikkoon tarvita ajatusviivaa. */
export default function SivunOtsikko({ children, lisa }: { children: ReactNode; lisa?: ReactNode }) {
  return (
    <h1 className="font-black text-white/90 leading-tight mb-3" style={{ fontSize: 'clamp(1.35rem,5vw,1.75rem)', letterSpacing: '-0.02em' }}>
      {children}
      {lisa != null && <>{' '}<span className="block mt-1 text-[13px] font-bold tracking-normal text-white/40">{lisa}</span></>}
    </h1>
  )
}
