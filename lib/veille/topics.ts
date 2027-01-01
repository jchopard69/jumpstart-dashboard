export const topics=[
  ['football','handball','rugby','basketball'],
  ['volleyball','volley'],
  ['roadcycling','cyclisme'],
  ['trailrunning','marathon'],
  ['padel'],
  ['apprentissage','artisanat'],
  ['chantier','paysagiste'],
  ['immobilier','housetour','renovationmaison','primoaccedant'],
  ['recuperationmusculaire'],
  ['filmmaking','sportsphotography']
]
export const plain=(s:string)=>s.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
export function relevant(index:number,title:string){
  const s=plain(title)
  if(/onlyfans|\bnsfw\b|casino|crypto|betting|paris sportifs|porn|escort|forex|free money|whatsapp|telegram|dm for promo|follow4follow|soldes|code promo|adult content/.test(s))return false
  if(index!==7)return true
  const sport=/football|soccer|stadium|stade\b|sport|athlet|marathon|cycling|cyclis|basket|handball|padel|tennis|matchday|rugby|running|trailrun|olympi|volley|fitness|goalkeeper|ligue|clubhouse|golf|rowing|gymn|championsleague|premierleague|match de|piscine olympique|formula 1|formule 1|basketball|paddock|moto gp|🏟|⚽|🏀|🏉|🏐|🚴|🏃|🏈/
  const housing=/immobil|maison|logement|appart|habitat|acheter|locataire|loyer|emprunt|credit immobilier|financemen|primoacced|renovation|residen|home\b|\bhouse\b|housing|housetour|houserenovation|interior|realestate|real estate|apartment|dwelling|mortgage|villa\b|kitchen|bedroom|homebuy|homedesign|hometour/
  return housing.test(s)&&!sport.test(s)
}
export const isTag=(h:string)=>h.startsWith('topic.')
