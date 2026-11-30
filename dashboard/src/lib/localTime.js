// A contact's local time from their phone number's country code (user 2026-11-30: "when they open the contact, show the
// time in their timezone"). Shared by the sales Tasks portal (the server sends only the country, never the number) and
// the chat header.

// Calling code -> [country, [[place, IANA zone], ...]]. Countries with several zones list the main ones.
const CODES = {
  1: ['USA / Canada', [['New York', 'America/New_York'], ['Chicago', 'America/Chicago'], ['Los Angeles', 'America/Los_Angeles']]],
  7: ['Russia', [['Moscow', 'Europe/Moscow']]],
  20: ['Egypt', [['Cairo', 'Africa/Cairo']]], 27: ['South Africa', [['Johannesburg', 'Africa/Johannesburg']]],
  30: ['Greece', [['Athens', 'Europe/Athens']]], 31: ['Netherlands', [['Amsterdam', 'Europe/Amsterdam']]], 32: ['Belgium', [['Brussels', 'Europe/Brussels']]],
  33: ['France', [['Paris', 'Europe/Paris']]], 34: ['Spain', [['Madrid', 'Europe/Madrid']]], 36: ['Hungary', [['Budapest', 'Europe/Budapest']]],
  39: ['Italy', [['Rome', 'Europe/Rome']]], 40: ['Romania', [['Bucharest', 'Europe/Bucharest']]], 41: ['Switzerland', [['Zurich', 'Europe/Zurich']]],
  43: ['Austria', [['Vienna', 'Europe/Vienna']]], 44: ['United Kingdom', [['London', 'Europe/London']]], 45: ['Denmark', [['Copenhagen', 'Europe/Copenhagen']]],
  46: ['Sweden', [['Stockholm', 'Europe/Stockholm']]], 47: ['Norway', [['Oslo', 'Europe/Oslo']]], 48: ['Poland', [['Warsaw', 'Europe/Warsaw']]],
  49: ['Germany', [['Berlin', 'Europe/Berlin']]], 51: ['Peru', [['Lima', 'America/Lima']]], 52: ['Mexico', [['Mexico City', 'America/Mexico_City']]],
  54: ['Argentina', [['Buenos Aires', 'America/Argentina/Buenos_Aires']]], 55: ['Brazil', [['São Paulo', 'America/Sao_Paulo']]],
  56: ['Chile', [['Santiago', 'America/Santiago']]], 57: ['Colombia', [['Bogotá', 'America/Bogota']]], 58: ['Venezuela', [['Caracas', 'America/Caracas']]],
  60: ['Malaysia', [['Kuala Lumpur', 'Asia/Kuala_Lumpur']]], 61: ['Australia', [['Sydney', 'Australia/Sydney']]],
  62: ['Indonesia', [['Jakarta', 'Asia/Jakarta']]], 63: ['Philippines', [['Manila', 'Asia/Manila']]], 64: ['New Zealand', [['Auckland', 'Pacific/Auckland']]],
  65: ['Singapore', [['Singapore', 'Asia/Singapore']]], 66: ['Thailand', [['Bangkok', 'Asia/Bangkok']]], 81: ['Japan', [['Tokyo', 'Asia/Tokyo']]],
  82: ['South Korea', [['Seoul', 'Asia/Seoul']]], 84: ['Vietnam', [['Hanoi', 'Asia/Ho_Chi_Minh']]], 86: ['China', [['Beijing', 'Asia/Shanghai']]],
  90: ['Turkey', [['Istanbul', 'Europe/Istanbul']]], 91: ['India', [['India', 'Asia/Kolkata']]], 92: ['Pakistan', [['Karachi', 'Asia/Karachi']]],
  93: ['Afghanistan', [['Kabul', 'Asia/Kabul']]], 94: ['Sri Lanka', [['Colombo', 'Asia/Colombo']]], 95: ['Myanmar', [['Yangon', 'Asia/Yangon']]],
  98: ['Iran', [['Tehran', 'Asia/Tehran']]],
  211: ['South Sudan', [['Juba', 'Africa/Juba']]], 212: ['Morocco', [['Casablanca', 'Africa/Casablanca']]], 213: ['Algeria', [['Algiers', 'Africa/Algiers']]],
  216: ['Tunisia', [['Tunis', 'Africa/Tunis']]], 218: ['Libya', [['Tripoli', 'Africa/Tripoli']]], 220: ['Gambia', [['Banjul', 'Africa/Banjul']]],
  221: ['Senegal', [['Dakar', 'Africa/Dakar']]], 223: ['Mali', [['Bamako', 'Africa/Bamako']]], 224: ['Guinea', [['Conakry', 'Africa/Conakry']]],
  225: ["Côte d'Ivoire", [['Abidjan', 'Africa/Abidjan']]], 226: ['Burkina Faso', [['Ouagadougou', 'Africa/Ouagadougou']]],
  228: ['Togo', [['Lomé', 'Africa/Lome']]], 229: ['Benin', [['Porto-Novo', 'Africa/Porto-Novo']]], 231: ['Liberia', [['Monrovia', 'Africa/Monrovia']]],
  232: ['Sierra Leone', [['Freetown', 'Africa/Freetown']]], 233: ['Ghana', [['Accra', 'Africa/Accra']]], 234: ['Nigeria', [['Lagos', 'Africa/Lagos']]],
  235: ['Chad', [["N'Djamena", 'Africa/Ndjamena']]], 237: ['Cameroon', [['Douala', 'Africa/Douala']]], 243: ['DR Congo', [['Kinshasa', 'Africa/Kinshasa']]],
  244: ['Angola', [['Luanda', 'Africa/Luanda']]], 249: ['Sudan', [['Khartoum', 'Africa/Khartoum']]], 250: ['Rwanda', [['Kigali', 'Africa/Kigali']]],
  251: ['Ethiopia', [['Addis Ababa', 'Africa/Addis_Ababa']]], 252: ['Somalia', [['Mogadishu', 'Africa/Mogadishu']]],
  254: ['Kenya', [['Nairobi', 'Africa/Nairobi']]], 255: ['Tanzania', [['Dar es Salaam', 'Africa/Dar_es_Salaam']]], 256: ['Uganda', [['Kampala', 'Africa/Kampala']]],
  260: ['Zambia', [['Lusaka', 'Africa/Lusaka']]], 263: ['Zimbabwe', [['Harare', 'Africa/Harare']]], 264: ['Namibia', [['Windhoek', 'Africa/Windhoek']]],
  265: ['Malawi', [['Lilongwe', 'Africa/Blantyre']]], 267: ['Botswana', [['Gaborone', 'Africa/Gaborone']]], 230: ['Mauritius', [['Port Louis', 'Indian/Mauritius']]],
  351: ['Portugal', [['Lisbon', 'Europe/Lisbon']]], 353: ['Ireland', [['Dublin', 'Europe/Dublin']]], 355: ['Albania', [['Tirana', 'Europe/Tirane']]],
  358: ['Finland', [['Helsinki', 'Europe/Helsinki']]], 359: ['Bulgaria', [['Sofia', 'Europe/Sofia']]], 370: ['Lithuania', [['Vilnius', 'Europe/Vilnius']]],
  380: ['Ukraine', [['Kyiv', 'Europe/Kyiv']]], 381: ['Serbia', [['Belgrade', 'Europe/Belgrade']]], 385: ['Croatia', [['Zagreb', 'Europe/Zagreb']]],
  420: ['Czechia', [['Prague', 'Europe/Prague']]], 421: ['Slovakia', [['Bratislava', 'Europe/Bratislava']]],
  501: ['Belize', [['Belize', 'America/Belize']]], 502: ['Guatemala', [['Guatemala', 'America/Guatemala']]], 503: ['El Salvador', [['San Salvador', 'America/El_Salvador']]],
  504: ['Honduras', [['Tegucigalpa', 'America/Tegucigalpa']]], 505: ['Nicaragua', [['Managua', 'America/Managua']]], 506: ['Costa Rica', [['San José', 'America/Costa_Rica']]],
  507: ['Panama', [['Panama', 'America/Panama']]], 591: ['Bolivia', [['La Paz', 'America/La_Paz']]], 593: ['Ecuador', [['Quito', 'America/Guayaquil']]],
  595: ['Paraguay', [['Asunción', 'America/Asuncion']]], 598: ['Uruguay', [['Montevideo', 'America/Montevideo']]],
  673: ['Brunei', [['Bandar Seri Begawan', 'Asia/Brunei']]], 675: ['Papua New Guinea', [['Port Moresby', 'Pacific/Port_Moresby']]],
  676: ['Tonga', [["Nuku'alofa", 'Pacific/Tongatapu']]], 677: ['Solomon Islands', [['Honiara', 'Pacific/Guadalcanal']]], 678: ['Vanuatu', [['Port Vila', 'Pacific/Efate']]],
  679: ['Fiji', [['Suva', 'Pacific/Fiji']]], 685: ['Samoa', [['Apia', 'Pacific/Apia']]],
  852: ['Hong Kong', [['Hong Kong', 'Asia/Hong_Kong']]], 853: ['Macau', [['Macau', 'Asia/Macau']]], 855: ['Cambodia', [['Phnom Penh', 'Asia/Phnom_Penh']]],
  856: ['Laos', [['Vientiane', 'Asia/Vientiane']]], 880: ['Bangladesh', [['Dhaka', 'Asia/Dhaka']]], 886: ['Taiwan', [['Taipei', 'Asia/Taipei']]],
  960: ['Maldives', [['Malé', 'Indian/Maldives']]], 961: ['Lebanon', [['Beirut', 'Asia/Beirut']]], 962: ['Jordan', [['Amman', 'Asia/Amman']]],
  963: ['Syria', [['Damascus', 'Asia/Damascus']]], 964: ['Iraq', [['Baghdad', 'Asia/Baghdad']]], 965: ['Kuwait', [['Kuwait', 'Asia/Kuwait']]],
  966: ['Saudi Arabia', [['Riyadh', 'Asia/Riyadh']]], 967: ['Yemen', [["Sana'a", 'Asia/Aden']]], 968: ['Oman', [['Muscat', 'Asia/Muscat']]],
  970: ['Palestine', [['Gaza', 'Asia/Gaza']]], 971: ['United Arab Emirates', [['Dubai', 'Asia/Dubai']]], 972: ['Israel', [['Jerusalem', 'Asia/Jerusalem']]],
  973: ['Bahrain', [['Manama', 'Asia/Bahrain']]], 974: ['Qatar', [['Doha', 'Asia/Qatar']]], 975: ['Bhutan', [['Thimphu', 'Asia/Thimphu']]],
  976: ['Mongolia', [['Ulaanbaatar', 'Asia/Ulaanbaatar']]], 977: ['Nepal', [['Kathmandu', 'Asia/Kathmandu']]],
  992: ['Tajikistan', [['Dushanbe', 'Asia/Dushanbe']]], 993: ['Turkmenistan', [['Ashgabat', 'Asia/Ashgabat']]], 994: ['Azerbaijan', [['Baku', 'Asia/Baku']]],
  995: ['Georgia', [['Tbilisi', 'Asia/Tbilisi']]], 996: ['Kyrgyzstan', [['Bishkek', 'Asia/Bishkek']]], 998: ['Uzbekistan', [['Tashkent', 'Asia/Tashkent']]]
};

// Australian numbers: the area code after 61 tells the state; a mobile (4) could be anywhere, so east and west are shown.
const AU = {
  2: [['Sydney', 'Australia/Sydney']], 3: [['Melbourne', 'Australia/Melbourne']], 7: [['Brisbane', 'Australia/Brisbane']],
  8: [['Adelaide', 'Australia/Adelaide'], ['Perth', 'Australia/Perth']],
  4: [['Sydney / Melbourne', 'Australia/Sydney'], ['Brisbane', 'Australia/Brisbane'], ['Adelaide', 'Australia/Adelaide'], ['Perth', 'Australia/Perth']]
};

// Only the country part of a number: what the server may send without giving the number away.
// "+971 56 820 2866" -> { code: '971', country: 'United Arab Emirates', zones: [...] }. A local Australian number
// (10 digits starting 0, e.g. 0412 345 678) counts as +61. Unknown or too short -> null.
export function phoneCountry(phone) {
  let digits = String(phone ?? '').replace(/\D/g, '');
  if (!digits) return null;
  if (digits.startsWith('00')) digits = digits.slice(2);
  else if (/^0\d{9}$/.test(digits)) digits = '61' + digits.slice(1);
  if (digits.length < 8) return null;
  for (const len of [3, 2, 1]) {
    const code = digits.slice(0, len);
    const hit = CODES[code];
    if (!hit) continue;
    let zones = hit[1];
    if (code === '61') zones = AU[digits[2]] || zones;
    return { code, country: hit[0], zones: zones.map(([place, tz]) => ({ place, tz })) };
  }
  return null;
}

// The clock for each zone right now: "3:42 pm", the weekday when it differs from India, and whether it is a sensible time
// to call (8 am to 9 pm there).
export function localClocks(info, now = new Date()) {
  if (!info?.zones?.length) return [];
  const istDay = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', weekday: 'short' }).format(now);
  return info.zones.map(({ place, tz }) => {
    let time, day, hour;
    try {
      time = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: 'numeric', minute: '2-digit', hour12: true }).format(now);
      day = new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'short' }).format(now);
      hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: 'numeric', hourCycle: 'h23' }).format(now));
    } catch { return null; }
    return { place, tz, time, day: day !== istDay ? day : '', callable: hour >= 8 && hour < 21 };
  }).filter(Boolean);
}
