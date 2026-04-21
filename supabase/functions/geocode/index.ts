import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

type BBox = { west: number; south: number; east: number; north: number };

type GeocodeResult = {
  id: string;
  name: string;
  displayName: string;
  location: [number, number];
  source: "nominatim" | "photon";
  postcode?: string;
  locality?: string;
};

type SearchRequest = {
  type: "search";
  query: string;
  limit?: number;
  bbox?: BBox;
};

type ReverseRequest = {
  type: "reverse";
  lat: number;
  lon: number;
};

type RequestBody = SearchRequest | ReverseRequest;

// Validation constants
const MAX_QUERY_LENGTH = 200;
const MAX_LIMIT = 10;
const MIN_LIMIT = 1;

function isValidCoordinate(lat: number, lon: number): boolean {
  return (
    typeof lat === 'number' &&
    typeof lon === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -90 &&
    lat <= 90 &&
    lon >= -180 &&
    lon <= 180
  );
}

function isValidBBox(bbox: unknown): bbox is BBox {
  if (!bbox || typeof bbox !== 'object') return false;
  const b = bbox as Record<string, unknown>;

  return (
    typeof b.west === 'number' &&
    typeof b.south === 'number' &&
    typeof b.east === 'number' &&
    typeof b.north === 'number' &&
    Number.isFinite(b.west) &&
    Number.isFinite(b.south) &&
    Number.isFinite(b.east) &&
    Number.isFinite(b.north) &&
    b.west >= -180 &&
    b.west <= 180 &&
    b.east >= -180 &&
    b.east <= 180 &&
    b.south >= -90 &&
    b.south <= 90 &&
    b.north >= -90 &&
    b.north <= 90
  );
}

const cache = new Map<string, { ts: number; data: GeocodeResult[] }>();
const CACHE_TTL_MS = 5 * 60 * 1000;
const CACHE_MAX = 200;

function cacheGet(key: string) {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.ts > CACHE_TTL_MS) {
    cache.delete(key);
    return null;
  }
  return hit.data;
}

function cacheSet(key: string, data: GeocodeResult[]) {
  if (cache.size >= CACHE_MAX) {
    // naive eviction
    const first = cache.keys().next().value;
    if (first) cache.delete(first);
  }
  cache.set(key, { ts: Date.now(), data });
}

function bboxToViewbox(b: BBox) {
  // nominatim viewbox = left,top,right,bottom
  return `${b.west},${b.north},${b.east},${b.south}`;
}

function bboxToPhotonBbox(b: BBox) {
  // photon bbox = minLon,minLat,maxLon,maxLat
  return `${b.west},${b.south},${b.east},${b.north}`;
}

function pickName(displayName: string) {
  const first = displayName.split(",")[0]?.trim();
  return first || displayName;
}

async function nominatimSearch(query: string, limit: number, bbox?: BBox): Promise<GeocodeResult[]> {
  const params = new URLSearchParams({
    format: "jsonv2",
    q: query,
    addressdetails: "1",
    limit: String(limit),
    countrycodes: "in",
  });

  if (bbox) {
    params.set("viewbox", bboxToViewbox(bbox));
    params.set("bounded", "1");
  }

  const url = `https://nominatim.openstreetmap.org/search?${params.toString()}`;
  const resp = await fetch(url, {
    headers: {
      "accept-language": "en",
      // Nominatim requires a User-Agent header identifying the application.
      "user-agent": "bangalore-traffic-buddy/1.0 (geocode)",
    },
  });

  if (!resp.ok) return [];
  const json = await resp.json();
  if (!Array.isArray(json)) return [];

  return json
    .map((r: unknown): GeocodeResult | null => {
      const item = r as Record<string, unknown>;
      const lat = Number(item.lat);
      const lon = Number(item.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;

      const displayName = String(item.display_name ?? "");
      const name = pickName(displayName);
      const addr = (item.address ?? {}) as Record<string, unknown>;

      return {
        id: String(item.place_id ?? `${lat},${lon}`),
        name,
        displayName,
        location: [lat, lon],
        source: "nominatim",
        postcode: addr.postcode as string | undefined,
        locality: (addr.suburb || addr.neighbourhood || addr.city_district || addr.city || addr.town) as string | undefined,
      };
    })
    .filter(Boolean) as GeocodeResult[];
}

async function nominatimReverse(lat: number, lon: number): Promise<GeocodeResult[]> {
  const params = new URLSearchParams({
    format: "jsonv2",
    lat: String(lat),
    lon: String(lon),
    addressdetails: "1",
  });

  const url = `https://nominatim.openstreetmap.org/reverse?${params.toString()}`;
  const resp = await fetch(url, {
    headers: {
      "accept-language": "en",
      "user-agent": "bangalore-traffic-buddy/1.0 (reverse)",
    },
  });

  if (!resp.ok) return [];
  const json = await resp.json() as Record<string, unknown>;
  const displayName = String(json?.display_name ?? "");
  if (!displayName) return [];

  const addr = (json.address ?? {}) as Record<string, unknown>;
  return [
    {
      id: String(json.place_id ?? `${lat},${lon}`),
      name: pickName(displayName),
      displayName,
      location: [lat, lon],
      source: "nominatim",
      postcode: addr.postcode as string | undefined,
      locality: (addr.suburb || addr.neighbourhood || addr.city_district || addr.city || addr.town) as string | undefined,
    },
  ];
}

async function photonSearch(query: string, limit: number, bbox?: BBox): Promise<GeocodeResult[]> {
  const params = new URLSearchParams({
    q: query,
    limit: String(limit),
    lang: "en",
  });

  if (bbox) params.set("bbox", bboxToPhotonBbox(bbox));

  const url = `https://photon.komoot.io/api/?${params.toString()}`;
  const resp = await fetch(url, { headers: { "user-agent": "bangalore-traffic-buddy/1.0 (photon)" } });
  if (!resp.ok) return [];
  const json = await resp.json() as Record<string, unknown>;
  const features = Array.isArray(json?.features) ? json.features : [];

  return features
    .map((f: unknown): GeocodeResult | null => {
      const feature = f as Record<string, unknown>;
      const geometry = feature?.geometry as Record<string, unknown> | undefined;
      const coords = geometry?.coordinates;
      if (!Array.isArray(coords) || coords.length < 2) return null;
      const lon = Number(coords[0]);
      const lat = Number(coords[1]);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;

      const props = (feature?.properties ?? {}) as Record<string, unknown>;
      const name = String(props.name ?? "").trim();
      const locality = String(props.city ?? props.district ?? props.state ?? "").trim();
      const postcode = String(props.postcode ?? "").trim();
      const displayName = [name, props.street, props.locality, locality, postcode, props.country]
        .filter(Boolean)
        .join(", ");

      return {
        id: String(props.osm_id ?? `${lat},${lon}`),
        name: name || pickName(displayName),
        displayName: displayName || name,
        location: [lat, lon],
        source: "photon",
        postcode: postcode || undefined,
        locality: locality || undefined,
      };
    })
    .filter(Boolean) as GeocodeResult[];
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return new Response(
        JSON.stringify({ error: "Invalid JSON request body" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const requestBody = body as Record<string, unknown>;

    if (requestBody.type === "search") {
      const query = String(requestBody.query ?? "").trim();

      // Validate query
      if (query.length > MAX_QUERY_LENGTH) {
        return new Response(
          JSON.stringify({ error: `Query exceeds maximum length of ${MAX_QUERY_LENGTH} characters` }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const limitRaw = Number(requestBody.limit ?? 6) || 6;
      const limit = Math.min(Math.max(limitRaw, MIN_LIMIT), MAX_LIMIT);

      // Validate bbox if present
      let bbox: BBox | undefined;
      if (requestBody.bbox !== undefined && requestBody.bbox !== null) {
        if (!isValidBBox(requestBody.bbox)) {
          return new Response(
            JSON.stringify({ error: "Invalid bounding box coordinates" }),
            { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }
        bbox = requestBody.bbox;
      }

      if (!query) {
        return new Response(JSON.stringify({ results: [] }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const cacheKey = `search:${query}:${limit}:${bbox ? `${bbox.west},${bbox.south},${bbox.east},${bbox.north}` : ""}`;
      const cached = cacheGet(cacheKey);
      if (cached) {
        return new Response(JSON.stringify({ results: cached }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const primary = await nominatimSearch(query, limit, bbox);
      const results = primary.length ? primary : await photonSearch(query, limit, bbox);
      cacheSet(cacheKey, results);

      return new Response(JSON.stringify({ results }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (requestBody.type === "reverse") {
      const lat = Number(requestBody.lat);
      const lon = Number(requestBody.lon);

      if (!isValidCoordinate(lat, lon)) {
        return new Response(
          JSON.stringify({ error: "Invalid coordinates. Latitude must be -90 to 90, longitude -180 to 180." }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const cacheKey = `rev:${lat.toFixed(6)},${lon.toFixed(6)}`;
      const cached = cacheGet(cacheKey);
      if (cached) {
        return new Response(JSON.stringify({ results: cached }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const results = await nominatimReverse(lat, lon);
      cacheSet(cacheKey, results);

      return new Response(JSON.stringify({ results }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ error: "Invalid request type. Use 'search' or 'reverse'." }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("geocode error:", e);
    return new Response(
      JSON.stringify({ error: "Service temporarily unavailable. Please try again." }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
