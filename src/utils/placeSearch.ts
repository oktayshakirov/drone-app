import { getLanguage } from "../i18n";

const NOMINATIM_URL = "https://nominatim.openstreetmap.org/search";

/**
 * Address of the place search. The language has to be named, because Android doesn't send it along:
 * without it a place in Tokyo comes back in Japanese script. English where a name isn't translated.
 */
export function placeSearchUrl(query: string): string {
  const language = encodeURIComponent(`${getLanguage()},en`);
  return `${NOMINATIM_URL}?q=${encodeURIComponent(query)}&format=json&limit=5&accept-language=${language}`;
}
