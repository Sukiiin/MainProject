import { supabase } from "@/integrations/supabase/client";

export type GeocodeResult = {
  id: string;
  name: string;
  displayName: string;
  location: [number, number];
  source: "nominatim" | "photon" | "local";
  postcode?: string;
  locality?: string;
};

const BANGALORE_BBOX = {
  // Rough bounding box for Bengaluru Urban + nearby
  // west, south, east, north (lon/lat)
  west: 77.35,
  south: 12.70,
  east: 77.95,
  north: 13.20,
};

const ABBREV: Array<[RegExp, string]> = [
  [/\borr\b/gi, "Outer Ring Road"],
  [/\becity\b/gi, "Electronic City"],
  [/\be-city\b/gi, "Electronic City"],
  [/\bkr\s*puram\b/gi, "KR Puram"],
  [/\bhsr\b/gi, "HSR Layout"],
  [/\bbtm\b/gi, "BTM Layout"],
  [/\bintl\b/gi, "International"],
];

export function normalizeLocationQuery(input: string) {
  let q = input.trim();
  q = q.replace(/\s+/g, " ");
  q = q.replace(/,\s*bangalore\b/gi, "");
  q = q.replace(/\bbangalore\b/gi, "");
  q = q.replace(/\bbengaluru\b/gi, "");
  q = q.trim();
  for (const [re, repl] of ABBREV) q = q.replace(re, repl);
  return q.trim();
}

export function parseCoordinateQuery(input: string): [number, number] | null {
  const q = input.trim();
  // Accept: "12.97, 77.59" or "12.97 77.59"
  const m = q.match(/^\s*(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)\s*$/);
  if (!m) return null;
  const lat = Number(m[1]);
  const lon = Number(m[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  // Rough India/Bangalore sanity
  if (lat < BANGALORE_BBOX.south - 1 || lat > BANGALORE_BBOX.north + 1) return null;
  if (lon < BANGALORE_BBOX.west - 1 || lon > BANGALORE_BBOX.east + 1) return null;
  return [lat, lon];
}

export async function geocodeSearch(query: string, opts?: { limit?: number }) {
  const normalized = normalizeLocationQuery(query);
  if (!normalized) return [] as GeocodeResult[];

  const { data, error } = await supabase.functions.invoke("geocode", {
    body: {
      type: "search",
      query: normalized,
      limit: opts?.limit ?? 6,
      bbox: BANGALORE_BBOX,
    },
  });

  if (error) throw error;
  return (data?.results ?? []) as GeocodeResult[];
}

export async function reverseGeocode(lat: number, lon: number) {
  const { data, error } = await supabase.functions.invoke("geocode", {
    body: {
      type: "reverse",
      lat,
      lon,
    },
  });

  if (error) throw error;
  const results = (data?.results ?? []) as GeocodeResult[];
  return results[0] ?? null;
}
