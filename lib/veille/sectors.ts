export const sectors:Record<string,string[]> = {
  "Handball · ligues": [
    "lnh",
    "ehfeuro ehfcl nba euroleague top14rugby ligue1 bundesliga",
    "Ouvrir sur le score et le temps restant, puis remontrer le geste décisif sous un second angle."
  ],
  "Volley · ligues": [
    "lnv",
    "volleyballworld cevvolleyball legavolley euroleague nba",
    "Faire durer le suspense sur un échange, puis isoler le placement qui fait basculer le point."
  ],
  "Cyclisme": [
    "haute-route",
    "letourdefrance letapedutour maratonadolomites giroditalia lavuelta globalcyclingnetwork",
    "Décliner un col de la Haute Route en trois repères pour le participant, avec pente, braquet et point de vue."
  ],
  "Trail & running": [
    "grand-raid trace-maquisards ultra-01",
    "utmbworldseries utmbmontblanc goldentrailseries westernstates nycmarathon marathondeparis",
    "Suivre un coureur du dernier ravitaillement à la ligne, avec son temps de passage et sa réaction."
  ],
  "Padel": [
    "remontada-padel",
    "premierpadel padelfip worldpadeltour",
    "Arrêter le point avant la frappe et demander aux joueurs quel coup ils tenteraient."
  ],
  "Métiers & formation": [
    "worldskills-france cfa-ecclor",
    "worldskills worldskillseurope onisep lescompagnonsdudevoir",
    "Montrer une épreuve en temps limité puis faire expliquer le geste par un jeune en formation."
  ],
  "Construction & aménagement": [
    "waltefaugle western-azur parcs-sports terres-fertiles",
    "theb1m caterpillarinc archdaily husqvarna",
    "Comparer deux étapes depuis le même angle avec une contrainte concrète racontée par le chef de chantier."
  ],
  "Immobilier": [
    "api",
    "thelocalproject archdaily architecturaldigest",
    "Construire une visite autour d’une contrainte du bien et de sa solution."
  ],
  "Sport & récupération": [
    "baume-tigre",
    "decathlon kiprun runningterritory worldathletics",
    "Suivre la routine de fin de course d’un sportif, sans promesse médicale."
  ],
  "Création & sport": [
    "jumpstart-studio",
    "redbull gopro adobe olympics",
    "Montrer le plan final avant de révéler le dispositif utilisé sur le terrain."
  ]
}
export const handles=Array.from(new Set(Object.values(sectors).flatMap(s=>s[1].split(' '))))
