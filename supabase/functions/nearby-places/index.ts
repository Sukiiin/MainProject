import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

interface NearbyRequest {
  lat: number;
  lon: number;
  type: string;
  limit?: number;
  radius?: number;
}

// TomTom category IDs for different place types
const categoryMap: Record<string, string> = {
  fuel: "7311", // Petrol/Gas Station
  restaurant: "7315", // Restaurant
  hospital: "7321", // Hospital
  atm: "7397", // ATM
  parking: "7369", // Parking Garage
};

// Validation constants
const MIN_RADIUS = 100;
const MAX_RADIUS = 50000;
const MIN_LIMIT = 1;
const MAX_LIMIT = 50;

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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const apiKey = Deno.env.get("TOMTOM_API_KEY");
    if (!apiKey) {
      console.error("TOMTOM_API_KEY is not configured");
      return new Response(
        JSON.stringify({ error: "Places service configuration error" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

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

    // Validate and extract lat/lon
    const lat = Number(requestBody.lat);
    const lon = Number(requestBody.lon);
    
    if (!isValidCoordinate(lat, lon)) {
      return new Response(
        JSON.stringify({ error: "Invalid coordinates. Latitude must be -90 to 90, longitude -180 to 180." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Validate type
    const type = String(requestBody.type ?? "").trim();
    if (!type) {
      return new Response(
        JSON.stringify({ error: "Missing required parameter: type" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const categoryId = categoryMap[type];
    if (!categoryId) {
      return new Response(
        JSON.stringify({ error: `Unknown place type: ${type}. Valid types: ${Object.keys(categoryMap).join(', ')}` }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Validate limit
    const limitRaw = Number(requestBody.limit ?? 5);
    const limit = Math.min(Math.max(Math.floor(limitRaw) || 5, MIN_LIMIT), MAX_LIMIT);

    // Validate radius
    const radiusRaw = Number(requestBody.radius ?? 3000);
    const radius = Math.min(Math.max(Math.floor(radiusRaw) || 3000, MIN_RADIUS), MAX_RADIUS);

    // TomTom Nearby Search API
    const url = new URL("https://api.tomtom.com/search/2/nearbySearch/.json");
    url.searchParams.set("key", apiKey);
    url.searchParams.set("lat", lat.toString());
    url.searchParams.set("lon", lon.toString());
    url.searchParams.set("radius", radius.toString());
    url.searchParams.set("limit", limit.toString());
    url.searchParams.set("categorySet", categoryId);

    const response = await fetch(url.toString());
    
    if (!response.ok) {
      console.error("TomTom API error:", response.status, await response.text());
      return new Response(
        JSON.stringify({ error: "Places service temporarily unavailable" }),
        { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const data = await response.json();
    
    // Transform TomTom results to our format
    const places = (data.results || []).map((result: Record<string, unknown>, index: number) => {
      const poi = result.poi as Record<string, unknown> | undefined;
      const position = result.position as Record<string, number> | undefined;
      const address = result.address as Record<string, string> | undefined;
      
      return {
        id: result.id || `${type}-${index}`,
        name: poi?.name || "Unknown",
        type,
        location: position ? [position.lat, position.lon] as [number, number] : null,
        distance: typeof result.dist === 'number' ? Math.round(result.dist) / 1000 : null, // Convert to km
        address: address?.freeformAddress || null,
        phone: poi?.phone || null,
        url: poi?.url || null,
        categories: poi?.categories || [],
      };
    });

    return new Response(
      JSON.stringify({ places }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("Error in nearby-places function:", error);
    return new Response(
      JSON.stringify({ error: "Service temporarily unavailable. Please try again." }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
