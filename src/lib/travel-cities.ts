// The city list of the /travel search boxes: a plain local list (no external service). Indian cities with their airport code, a few
// well-known holiday destinations, and the towns of Kutch and Gujarat our visitors travel from. A visitor may also type a city that is
// not here: the search box keeps what they typed.
//
// Each row: [name, airport code or "", state / country, railway station code or ""]. Station codes are only given where they are
// well known; the airport name is shown next to the code (e.g. "Ahmedabad · Sardar Vallabhbhai Patel Intl").

export type CityOption = {
  name: string;
  /** IATA airport code, "" when the city has no airport. */
  code: string;
  state: string;
  /** The main railway station code, "" when not listed. */
  station: string;
  /** "city" (a town), "dest" (a holiday destination that is a region or country; only offered for hotels and holidays). */
  kind: "city" | "dest";
};

// [name, airport code, state, station code]
const CITY_ROWS: readonly (readonly [string, string, string, string])[] = [
  // Kutch
  ["Bhuj", "BHJ", "Gujarat", "BHUJ"],
  ["Gandhidham", "", "Gujarat", "GIMB"],
  ["Kandla", "IXY", "Gujarat", ""],
  ["Anjar", "", "Gujarat", "AJR"],
  ["Mandvi", "", "Gujarat", ""],
  ["Mundra", "", "Gujarat", ""],
  ["Bhachau", "", "Gujarat", "BCOB"],
  ["Rapar", "", "Gujarat", ""],
  ["Naliya", "", "Gujarat", ""],
  ["Nakhatrana", "", "Gujarat", ""],
  ["Madhapar", "", "Gujarat", ""],
  ["Dhordo (Rann of Kutch)", "", "Gujarat", ""],
  // Gujarat
  ["Ahmedabad", "AMD", "Gujarat", "ADI"],
  ["Gandhinagar", "", "Gujarat", "GNC"],
  ["Surat", "STV", "Gujarat", "ST"],
  ["Vadodara", "BDQ", "Gujarat", "BRC"],
  ["Rajkot", "RAJ", "Gujarat", "RJT"],
  ["Jamnagar", "JGA", "Gujarat", "JAM"],
  ["Bhavnagar", "BHU", "Gujarat", "BVC"],
  ["Porbandar", "PBD", "Gujarat", "PBR"],
  ["Junagadh", "", "Gujarat", "JND"],
  ["Dwarka", "", "Gujarat", "DWK"],
  ["Somnath", "", "Gujarat", "VRL"],
  ["Diu", "DIU", "Daman & Diu", ""],
  ["Morbi", "", "Gujarat", "MVI"],
  ["Surendranagar", "", "Gujarat", "SUNR"],
  ["Mehsana", "", "Gujarat", "MSH"],
  ["Palanpur", "", "Gujarat", "PNU"],
  ["Patan", "", "Gujarat", "PTN"],
  ["Anand", "", "Gujarat", "ANND"],
  ["Nadiad", "", "Gujarat", "ND"],
  ["Bharuch", "", "Gujarat", "BH"],
  ["Navsari", "", "Gujarat", "NVS"],
  ["Valsad", "", "Gujarat", "BL"],
  ["Vapi", "", "Gujarat", "VAPI"],
  ["Dahegam", "", "Gujarat", ""],
  ["Naroda", "", "Gujarat", ""],
  ["Kapadvanj", "", "Gujarat", ""],
  ["Himmatnagar", "", "Gujarat", "HMT"],
  ["Godhra", "", "Gujarat", "GDA"],
  ["Dahod", "", "Gujarat", "DHD"],
  ["Amreli", "", "Gujarat", ""],
  ["Veraval", "", "Gujarat", "VRL"],
  // Metros and big cities
  ["Mumbai", "BOM", "Maharashtra", "CSMT"],
  ["Delhi", "DEL", "Delhi", "NDLS"],
  ["Bengaluru", "BLR", "Karnataka", "SBC"],
  ["Chennai", "MAA", "Tamil Nadu", "MAS"],
  ["Kolkata", "CCU", "West Bengal", "HWH"],
  ["Hyderabad", "HYD", "Telangana", "SC"],
  ["Pune", "PNQ", "Maharashtra", "PUNE"],
  ["Jaipur", "JAI", "Rajasthan", "JP"],
  ["Udaipur", "UDR", "Rajasthan", "UDZ"],
  ["Jodhpur", "JDH", "Rajasthan", "JU"],
  ["Jaisalmer", "JSA", "Rajasthan", "JSM"],
  ["Ajmer", "", "Rajasthan", "AII"],
  ["Pushkar", "", "Rajasthan", ""],
  ["Mount Abu", "", "Rajasthan", "ABR"],
  ["Kota", "", "Rajasthan", "KOTA"],
  ["Bikaner", "", "Rajasthan", "BKN"],
  ["Goa", "GOI", "Goa", "MAO"],
  ["Goa (Mopa)", "GOX", "Goa", ""],
  ["Lucknow", "LKO", "Uttar Pradesh", "LKO"],
  ["Varanasi", "VNS", "Uttar Pradesh", "BSB"],
  ["Agra", "AGR", "Uttar Pradesh", "AGC"],
  ["Kanpur", "KNU", "Uttar Pradesh", "CNB"],
  ["Prayagraj", "IXD", "Uttar Pradesh", "PRYJ"],
  ["Ayodhya", "AYJ", "Uttar Pradesh", "AY"],
  ["Mathura", "", "Uttar Pradesh", "MTJ"],
  ["Noida", "", "Uttar Pradesh", ""],
  ["Gurugram", "", "Haryana", "GGN"],
  ["Chandigarh", "IXC", "Chandigarh", "CDG"],
  ["Amritsar", "ATQ", "Punjab", "ASR"],
  ["Ludhiana", "LUH", "Punjab", "LDH"],
  ["Jammu", "IXJ", "Jammu & Kashmir", "JAT"],
  ["Srinagar", "SXR", "Jammu & Kashmir", ""],
  ["Leh", "IXL", "Ladakh", ""],
  ["Dehradun", "DED", "Uttarakhand", "DDN"],
  ["Haridwar", "", "Uttarakhand", "HW"],
  ["Rishikesh", "", "Uttarakhand", "RKSH"],
  ["Shimla", "SLV", "Himachal Pradesh", "SML"],
  ["Manali", "KUU", "Himachal Pradesh", ""],
  ["Nagpur", "NAG", "Maharashtra", "NGP"],
  ["Nashik", "ISK", "Maharashtra", "NK"],
  ["Shirdi", "SAG", "Maharashtra", "SNSI"],
  ["Aurangabad", "IXU", "Maharashtra", "AWB"],
  ["Kolhapur", "KLH", "Maharashtra", "KOP"],
  ["Indore", "IDR", "Madhya Pradesh", "INDB"],
  ["Bhopal", "BHO", "Madhya Pradesh", "BPL"],
  ["Ujjain", "", "Madhya Pradesh", "UJN"],
  ["Gwalior", "GWL", "Madhya Pradesh", "GWL"],
  ["Jabalpur", "JLR", "Madhya Pradesh", "JBP"],
  ["Raipur", "RPR", "Chhattisgarh", "R"],
  ["Ranchi", "IXR", "Jharkhand", "RNC"],
  ["Patna", "PAT", "Bihar", "PNBE"],
  ["Gaya", "GAY", "Bihar", "GAYA"],
  ["Bhubaneswar", "BBI", "Odisha", "BBS"],
  ["Puri", "", "Odisha", "PURI"],
  ["Guwahati", "GAU", "Assam", "GHY"],
  ["Visakhapatnam", "VTZ", "Andhra Pradesh", "VSKP"],
  ["Vijayawada", "VGA", "Andhra Pradesh", "BZA"],
  ["Tirupati", "TIR", "Andhra Pradesh", "TPTY"],
  ["Coimbatore", "CJB", "Tamil Nadu", "CBE"],
  ["Madurai", "IXM", "Tamil Nadu", "MDU"],
  ["Mysuru", "MYQ", "Karnataka", "MYS"],
  ["Mangaluru", "IXE", "Karnataka", "MAQ"],
  ["Hubballi", "HBX", "Karnataka", "UBL"],
  ["Kochi", "COK", "Kerala", "ERS"],
  ["Thiruvananthapuram", "TRV", "Kerala", "TVC"],
  ["Kozhikode", "CCJ", "Kerala", "CLT"],
  ["Munnar", "", "Kerala", ""],
  ["Alleppey", "", "Kerala", "ALLP"],
  ["Port Blair", "IXZ", "Andaman & Nicobar", ""],
  // Holiday destinations (regions and countries)
  ["Kashmir", "", "India", ""],
  ["Kerala", "", "India", ""],
  ["Rajasthan", "", "India", ""],
  ["Andaman", "", "India", ""],
  ["Ladakh", "", "India", ""],
  ["Himachal", "", "India", ""],
  ["Uttarakhand", "", "India", ""],
  ["Sikkim & Darjeeling", "", "India", ""],
  ["Dubai", "DXB", "UAE", ""],
  ["Abu Dhabi", "AUH", "UAE", ""],
  ["Singapore", "SIN", "Singapore", ""],
  ["Bangkok", "BKK", "Thailand", ""],
  ["Phuket", "HKT", "Thailand", ""],
  ["Bali", "DPS", "Indonesia", ""],
  ["Maldives", "MLE", "Maldives", ""],
  ["Sri Lanka", "CMB", "Sri Lanka", ""],
  ["Kathmandu", "KTM", "Nepal", ""],
  ["Bhutan", "PBH", "Bhutan", ""],
  ["Kuala Lumpur", "KUL", "Malaysia", ""],
  ["Vietnam", "SGN", "Vietnam", ""],
  ["London", "LHR", "United Kingdom", ""],
  ["Paris", "CDG", "France", ""],
  ["Switzerland", "ZRH", "Switzerland", ""],
  ["Europe", "", "Europe", ""],
  ["Japan", "", "Japan", ""],
  ["Mauritius", "MRU", "Mauritius", ""],
];

const DEST_ONLY = new Set([
  "Kashmir", "Kerala", "Rajasthan", "Andaman", "Ladakh", "Himachal", "Uttarakhand", "Sikkim & Darjeeling", "Europe", "Japan", "Switzerland", "Vietnam", "Bhutan", "Sri Lanka",
]);

export const CITIES: readonly CityOption[] = CITY_ROWS.map(([name, code, state, station]) => ({
  name,
  code,
  state,
  station,
  kind: DEST_ONLY.has(name) ? "dest" : "city",
}));

/** What a city box is for: flights need an airport, trains a station, bus / hotels / holidays take any place. */
export type CityMode = "flight" | "train" | "bus" | "hotel" | "holiday";

const AIRPORT_NAMES: Record<string, string> = {
  AMD: "Sardar Vallabhbhai Patel Intl",
  BHJ: "Bhuj Airport",
  BOM: "Chhatrapati Shivaji Maharaj Intl",
  DEL: "Indira Gandhi Intl",
  BLR: "Kempegowda Intl",
  MAA: "Chennai Intl",
  CCU: "Netaji Subhas Chandra Bose Intl",
  HYD: "Rajiv Gandhi Intl",
  PNQ: "Pune Airport",
  GOI: "Dabolim Airport",
  GOX: "Manohar Intl (Mopa)",
  JAI: "Jaipur Intl",
  UDR: "Maharana Pratap (Dabok)",
  STV: "Surat Airport",
  BDQ: "Vadodara Airport",
  RAJ: "Rajkot (Hirasar) Airport",
  JGA: "Jamnagar Airport",
  IXY: "Kandla Airport",
  DXB: "Dubai Intl",
  SIN: "Changi Airport",
};

/** The grey sub-text under a city value ("Sardar Vallabhbhai Patel Intl", "Station: ADI", "Gujarat"). */
export function citySubText(c: Pick<CityOption, "code" | "state" | "station">, mode: CityMode): string {
  if (mode === "flight" && c.code) return AIRPORT_NAMES[c.code] ?? `${c.code} Airport`;
  if (mode === "train" && c.station) return `Station: ${c.station}`;
  return c.state;
}

/** The short code shown big next to a city in the summary (airport code for flights, station code for trains). */
export function cityCode(c: Pick<CityOption, "code" | "station"> | null | undefined, mode: CityMode): string {
  if (!c) return "";
  if (mode === "flight") return c.code;
  if (mode === "train") return c.station;
  return "";
}

const fold = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9 ]/g, "").trim();

/** An exact match of what was typed (name, case-insensitive), or null. */
export function findCity(text: string): CityOption | null {
  const q = fold(text);
  if (!q) return null;
  return CITIES.find((c) => fold(c.name) === q) ?? null;
}

/**
 * The suggestions for what the visitor typed: names that start with it first, then names with a word that starts with it, then
 * codes. With nothing typed it shows the popular places. At most `limit` rows.
 */
export function searchCities(text: string, mode: CityMode, limit = 8): CityOption[] {
  const pool = CITIES.filter((c) => {
    if (c.kind === "dest") return mode === "hotel" || mode === "holiday";
    if (mode === "flight") return c.code !== "";
    if (mode === "train") return c.station !== "";
    return true;
  });
  const q = fold(text);
  if (!q) {
    const popular = ["Ahmedabad", "Mumbai", "Delhi", "Bhuj", "Goa", "Bengaluru", "Udaipur", "Jaipur"];
    if (mode === "holiday") popular.splice(4, 0, "Dubai", "Kashmir");
    return popular.map((n) => pool.find((c) => c.name === n)).filter((c): c is CityOption => !!c).slice(0, limit);
  }
  const scored: { c: CityOption; s: number }[] = [];
  for (const c of pool) {
    const n = fold(c.name);
    let s = -1;
    if (n.startsWith(q)) s = 0;
    else if (n.split(" ").some((w) => w.startsWith(q))) s = 1;
    else if (c.code && c.code.toLowerCase() === q) s = 0;
    else if (c.code && c.code.toLowerCase().startsWith(q)) s = 2;
    else if (c.station && c.station.toLowerCase() === q) s = 2;
    else if (fold(c.state).startsWith(q)) s = 3;
    else if (n.includes(q)) s = 4;
    if (s >= 0) scored.push({ c, s });
  }
  scored.sort((a, b) => a.s - b.s || a.c.name.localeCompare(b.c.name));
  return scored.slice(0, limit).map((x) => x.c);
}

/** A city by its airport code ("AMD") or railway station code ("BCT"), whichever the mode asks for first. null when no listed place has it. */
export function findCityByCode(text: string, mode: CityMode): CityOption | null {
  const q = text.trim().toLowerCase();
  if (!/^[a-z0-9]{2,6}$/.test(q)) return null;
  const byAirport = () => CITIES.find((c) => c.code !== "" && c.code.toLowerCase() === q) ?? null;
  const byStation = () => CITIES.find((c) => c.station !== "" && c.station.toLowerCase() === q) ?? null;
  return mode === "train" ? (byStation() ?? byAirport()) : (byAirport() ?? byStation());
}
