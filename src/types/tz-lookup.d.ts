declare module "tz-lookup" {
  /** IANA name of the time zone at a place. Throws for coordinates that do not exist. */
  export default function tzLookup(latitude: number, longitude: number): string;
}
