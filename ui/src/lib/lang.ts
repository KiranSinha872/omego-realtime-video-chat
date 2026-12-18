export const LANGS = ["en", "ko", "ru", "uz"] as const;
export type Lang = (typeof LANGS)[number];

const KEY = "lang";
const ZONES: Record<string, Lang> = {
  "Asia/Tashkent": "uz",
  "Asia/Samarkand": "uz",
  "Asia/Seoul": "ko",
};
const RU_ZONES =
  /^(Europe\/(Moscow|Kaliningrad|Samara|Volgograd|Saratov|Ulyanovsk|Astrakhan|Kirov|Minsk)|Asia\/(Yekaterinburg|Omsk|Novosibirsk|Barnaul|Tomsk|Novokuznetsk|Krasnoyarsk|Irkutsk|Chita|Yakutsk|Vladivostok|Magadan|Sakhalin|Kamchatka|Anadyr|Almaty|Bishkek|Dushanbe|Ashgabat))$/;

const isLang = (v: unknown): v is Lang => LANGS.includes(v as Lang);

export function detectLang(): Lang {
  const saved = localStorage.getItem(KEY);
  if (isLang(saved)) return saved;
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (ZONES[zone]) return ZONES[zone];
  if (RU_ZONES.test(zone)) return "ru";
  const browser = navigator.languages.map((l) => l.slice(0, 2)).find(isLang);
  return browser ?? "en";
}

export const saveLang = (lang: Lang) => localStorage.setItem(KEY, lang);
