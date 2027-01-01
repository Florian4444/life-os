import { norm } from './text';

// Pays et territoires de la rubrique Voyages, par code ISO à deux lettres (Kosovo : XK).

export type ContinentId = 'europe' | 'africa' | 'asia' | 'north' | 'south' | 'oceania';

export const CONTINENTS: { id: ContinentId; label: string }[] = [
  { id: 'europe', label: 'Europe' }, { id: 'africa', label: 'Afrique' }, { id: 'asia', label: 'Asie' },
  { id: 'north', label: 'Amérique du Nord' }, { id: 'south', label: 'Amérique du Sud' }, { id: 'oceania', label: 'Océanie' },
];

export interface Country {
  code: string;
  name: string;
  continent: ContinentId;
  /** Territoire rattaché à un pays : il se coche, mais n'entre pas dans le total. */
  territory: boolean;
}

/** Les 193 membres de l'ONU, plus le Vatican, la Palestine, le Kosovo et Taïwan : 197 pays. */
const STATES: Record<ContinentId, string> = {
  europe: 'AL Albanie|DE Allemagne|AD Andorre|AT Autriche|BE Belgique|BY Biélorussie|BA Bosnie-Herzégovine|BG Bulgarie|CY Chypre|HR Croatie|DK Danemark|ES Espagne|EE Estonie|FI Finlande|FR France|GR Grèce|HU Hongrie|IE Irlande|IS Islande|IT Italie|XK Kosovo|LV Lettonie|LI Liechtenstein|LT Lituanie|LU Luxembourg|MK Macédoine du Nord|MT Malte|MD Moldavie|MC Monaco|ME Monténégro|NO Norvège|NL Pays-Bas|PL Pologne|PT Portugal|RO Roumanie|GB Royaume-Uni|RU Russie|SM Saint-Marin|RS Serbie|SK Slovaquie|SI Slovénie|SE Suède|CH Suisse|CZ Tchéquie|UA Ukraine|VA Vatican',
  africa: 'ZA Afrique du Sud|DZ Algérie|AO Angola|BJ Bénin|BW Botswana|BF Burkina Faso|BI Burundi|CM Cameroun|CV Cap-Vert|KM Comores|CG Congo|CI Côte d\'Ivoire|DJ Djibouti|EG Égypte|ER Érythrée|SZ Eswatini|ET Éthiopie|GA Gabon|GM Gambie|GH Ghana|GN Guinée|GQ Guinée équatoriale|GW Guinée-Bissau|KE Kenya|LS Lesotho|LR Liberia|LY Libye|MG Madagascar|MW Malawi|ML Mali|MA Maroc|MU Maurice|MR Mauritanie|MZ Mozambique|NA Namibie|NE Niger|NG Nigeria|UG Ouganda|CF République centrafricaine|CD République démocratique du Congo|RW Rwanda|ST Sao Tomé-et-Principe|SN Sénégal|SC Seychelles|SL Sierra Leone|SO Somalie|SD Soudan|SS Soudan du Sud|TZ Tanzanie|TD Tchad|TG Togo|TN Tunisie|ZM Zambie|ZW Zimbabwe',
  asia: 'AF Afghanistan|SA Arabie saoudite|AM Arménie|AZ Azerbaïdjan|BH Bahreïn|BD Bangladesh|BT Bhoutan|MM Birmanie|BN Brunei|KH Cambodge|CN Chine|KP Corée du Nord|KR Corée du Sud|AE Émirats arabes unis|GE Géorgie|IN Inde|ID Indonésie|IQ Irak|IR Iran|IL Israël|JP Japon|JO Jordanie|KZ Kazakhstan|KG Kirghizistan|KW Koweït|LA Laos|LB Liban|MY Malaisie|MV Maldives|MN Mongolie|NP Népal|OM Oman|UZ Ouzbékistan|PK Pakistan|PS Palestine|PH Philippines|QA Qatar|SG Singapour|LK Sri Lanka|SY Syrie|TJ Tadjikistan|TW Taïwan|TH Thaïlande|TL Timor oriental|TM Turkménistan|TR Turquie|VN Viêt Nam|YE Yémen',
  north: 'AG Antigua-et-Barbuda|BS Bahamas|BB Barbade|BZ Belize|CA Canada|CR Costa Rica|CU Cuba|DM Dominique|US États-Unis|GD Grenade|GT Guatemala|HT Haïti|HN Honduras|JM Jamaïque|MX Mexique|NI Nicaragua|PA Panama|DO République dominicaine|KN Saint-Christophe-et-Niévès|LC Sainte-Lucie|VC Saint-Vincent-et-les-Grenadines|SV Salvador|TT Trinité-et-Tobago',
  south: 'AR Argentine|BO Bolivie|BR Brésil|CL Chili|CO Colombie|EC Équateur|GY Guyana|PY Paraguay|PE Pérou|SR Suriname|UY Uruguay|VE Venezuela',
  oceania: 'AU Australie|FJ Fidji|MH Îles Marshall|SB Îles Salomon|KI Kiribati|FM Micronésie|NR Nauru|NZ Nouvelle-Zélande|PW Palaos|PG Papouasie-Nouvelle-Guinée|WS Samoa|TO Tonga|TV Tuvalu|VU Vanuatu',
};

const TERRITORIES: Record<ContinentId, string> = {
  europe: 'AX Åland|GI Gibraltar|GG Guernesey|IM Île de Man|FO Îles Féroé|JE Jersey',
  africa: 'YT Mayotte|RE La Réunion|EH Sahara occidental|SH Sainte-Hélène',
  asia: 'HK Hong Kong|MO Macao',
  north: 'AI Anguilla|AW Aruba|BM Bermudes|CW Curaçao|GL Groenland|GP Guadeloupe|KY Îles Caïmans|TC Îles Turques-et-Caïques|VI Îles Vierges américaines|VG Îles Vierges britanniques|MQ Martinique|MS Montserrat|PR Porto Rico|BL Saint-Barthélemy|MF Saint-Martin (France)|SX Saint-Martin (Pays-Bas)|PM Saint-Pierre-et-Miquelon',
  south: 'GF Guyane|FK Îles Malouines',
  oceania: 'GU Guam|CK Îles Cook|MP Îles Mariannes du Nord|NU Niue|NC Nouvelle-Calédonie|PF Polynésie française|AS Samoa américaines|WF Wallis-et-Futuna',
};

const read = (src: Record<ContinentId, string>, territory: boolean): Country[] => CONTINENTS.flatMap(({ id }) =>
  src[id].split('|').map((x) => ({ code: x.slice(0, 2), name: x.slice(3), continent: id, territory })));

const byName = (a: Country, b: Country) => a.name.localeCompare(b.name, 'fr');

/** Tous les pays, puis tous les territoires, chacun par ordre alphabétique. */
export const COUNTRIES: Country[] = [...read(STATES, false).sort(byName), ...read(TERRITORIES, true).sort(byName)];
export const COUNTRY = new Map(COUNTRIES.map((c) => [c.code, c]));
export const TOTAL = COUNTRIES.filter((c) => !c.territory).length;

export interface TravelStats {
  countries: number;
  territories: number;
  /** Continents où au moins un pays ou territoire est coché. */
  continents: number;
  byContinent: Record<ContinentId, { done: number; total: number }>;
}

export function travelStats(visited: ReadonlySet<string>): TravelStats {
  const byContinent = Object.fromEntries(CONTINENTS.map((c) => [c.id, { done: 0, total: 0 }])) as TravelStats['byContinent'];
  const seen = new Set<ContinentId>();
  let countries = 0;
  let territories = 0;
  for (const c of COUNTRIES) {
    const on = visited.has(c.code);
    if (on) seen.add(c.continent);
    if (c.territory) { if (on) territories++; continue; }
    byContinent[c.continent].total++;
    if (on) { countries++; byContinent[c.continent].done++; }
  }
  return { countries, territories, continents: seen.size, byContinent };
}

/** Recherche sans accents ni tirets : « cote d ivoire » trouve « Côte d'Ivoire ». */
export const plain = (s: string) => norm(s).replace(/[^a-z0-9]+/g, ' ').trim();
export const searchCountries = (q: string, list: Country[] = COUNTRIES): Country[] => {
  const k = plain(q);
  return k ? list.filter((c) => plain(c.name).includes(k)) : list;
};
