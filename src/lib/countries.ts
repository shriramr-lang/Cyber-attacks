import { COUNTRY_ROWS } from "./countries.generated";

export interface Country {
  code: string;
  numeric: number | null;
  name: string;
  region: string;
  lat: number | null;
  lng: number | null;
}

export const COUNTRIES: Country[] = COUNTRY_ROWS.map(([code, numeric, name, region, lat, lng]) => ({ code, numeric, name, region, lat, lng }));
const BY_CODE = new Map(COUNTRIES.map((c) => [c.code, c]));
const BY_NUMERIC = new Map(COUNTRIES.filter((c) => c.numeric !== null).map((c) => [c.numeric as number, c]));

export const countryByCode = (code: string | null | undefined) => (code ? BY_CODE.get(code.toUpperCase()) ?? null : null);
export const countryName = (code: string | null | undefined) => countryByCode(code)?.name ?? null;
export const countryByNumeric = (n: number) => BY_NUMERIC.get(n) ?? null;
