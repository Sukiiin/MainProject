import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface RouteRequest {
  origin: [number, number]; // [lat, lng]
  destination: [number, number]; // [lat, lng]
  travelMode: 'car' | 'pedestrian' | 'bicycle';
  traffic?: boolean; // Include real-time traffic
  alternatives?: number; // Number of alternative routes (1-5)
}

interface TomTomRoute {
  summary: {
    lengthInMeters: number;
    travelTimeInSeconds: number;
    trafficDelayInSeconds: number;
    trafficLengthInMeters: number;
    departureTime: string;
    arrivalTime: string;
    noTrafficTravelTimeInSeconds?: number;
    historicTrafficTravelTimeInSeconds?: number;
    liveTrafficIncidentsTravelTimeInSeconds?: number;
  };
  legs: Array<{
    summary: {
      lengthInMeters: number;
      travelTimeInSeconds: number;
      trafficDelayInSeconds: number;
    };
    points: Array<{ latitude: number; longitude: number }>;
  }>;
}

// Validation functions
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

function isValidCoordinatePair(coord: unknown): coord is [number, number] {
  if (!Array.isArray(coord) || coord.length !== 2) return false;
  return isValidCoordinate(coord[0], coord[1]);
}

const VALID_TRAVEL_MODES = ['car', 'pedestrian', 'bicycle'];

Deno.serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const TOMTOM_API_KEY = Deno.env.get('TOMTOM_API_KEY');
    if (!TOMTOM_API_KEY) {
      console.error('TOMTOM_API_KEY is not configured');
      return new Response(
        JSON.stringify({ error: 'Routing service configuration error' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return new Response(
        JSON.stringify({ error: 'Invalid JSON request body' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const requestBody = body as Record<string, unknown>;

    // Validate origin
    if (!isValidCoordinatePair(requestBody.origin)) {
      return new Response(
        JSON.stringify({ error: 'Invalid origin coordinates. Must be [lat, lon] with lat -90 to 90 and lon -180 to 180.' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Validate destination
    if (!isValidCoordinatePair(requestBody.destination)) {
      return new Response(
        JSON.stringify({ error: 'Invalid destination coordinates. Must be [lat, lon] with lat -90 to 90 and lon -180 to 180.' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Validate travel mode
    const travelMode = String(requestBody.travelMode ?? 'car');
    if (!VALID_TRAVEL_MODES.includes(travelMode)) {
      return new Response(
        JSON.stringify({ error: `Invalid travel mode. Must be one of: ${VALID_TRAVEL_MODES.join(', ')}` }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Validate alternatives
    const alternativesRaw = Number(requestBody.alternatives ?? 3);
    const alternatives = Math.min(Math.max(Math.floor(alternativesRaw) || 3, 1), 5);

    // Validate traffic flag
    const traffic = requestBody.traffic !== false;

    const origin = requestBody.origin as [number, number];
    const destination = requestBody.destination as [number, number];

    console.log(`Routing request: ${origin} -> ${destination}, mode: ${travelMode}, traffic: ${traffic}`);

    // Build TomTom Routing API URL
    // Format: origin_lat,origin_lng:destination_lat,destination_lng
    const locations = `${origin[0]},${origin[1]}:${destination[0]},${destination[1]}`;
    
    const params = new URLSearchParams({
      key: TOMTOM_API_KEY,
      routeType: 'fastest',
      traffic: traffic.toString(),
      travelMode: travelMode,
      maxAlternatives: alternatives.toString(),
      instructionsType: 'text',
      language: 'en-US',
      computeTravelTimeFor: 'all', // Get traffic-aware times
      sectionType: 'traffic', // Include traffic sections
    });

    const url = `https://api.tomtom.com/routing/1/calculateRoute/${locations}/json?${params}`;
    console.log('Calling TomTom API...');

    const response = await fetch(url);
    
    if (!response.ok) {
      console.error('TomTom API error:', response.status, await response.text());
      return new Response(
        JSON.stringify({ error: 'Routing service temporarily unavailable' }),
        { status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const data = await response.json();
    console.log(`TomTom returned ${data.routes?.length || 0} routes`);

    // Transform TomTom response to our format
    const routes = (data.routes || []).map((route: TomTomRoute, index: number) => {
      const summary = route.summary;
      const polyline: [number, number][] = [];
      
      // Extract polyline from legs
      route.legs?.forEach(leg => {
        leg.points?.forEach(point => {
          polyline.push([point.latitude, point.longitude]);
        });
      });

      return {
        id: `tomtom-${index}`,
        distanceMeters: summary.lengthInMeters,
        durationSeconds: summary.travelTimeInSeconds,
        trafficDelaySeconds: summary.trafficDelayInSeconds || 0,
        noTrafficDurationSeconds: summary.noTrafficTravelTimeInSeconds || summary.travelTimeInSeconds,
        departureTime: summary.departureTime,
        arrivalTime: summary.arrivalTime,
        polyline,
        isLive: traffic,
      };
    });

    console.log('Routes processed successfully');
    
    return new Response(
      JSON.stringify({ routes, timestamp: new Date().toISOString() }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('Error in tomtom-routing:', error);
    return new Response(
      JSON.stringify({ error: 'Service temporarily unavailable. Please try again.' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
