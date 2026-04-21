/**
 * TomTom Traffic Flow Edge Function
 * 
 * PURPOSE: Fetch real-time traffic flow data for route segments using TomTom's
 * Flow Segment Data API. This provides actual current speed vs free-flow speed
 * for accurate, data-driven traffic coloring.
 * 
 * API: TomTom Traffic Flow Segment Data
 * Docs: https://developer.tomtom.com/traffic-api/documentation/traffic-flow/flow-segment-data
 * 
 * USAGE: Pass an array of coordinate points along a route. For each point,
 * the API returns the traffic conditions on the nearest road segment.
 * 
 * RESPONSE DATA (per point):
 * - currentSpeed: Actual speed on the road right now (km/h)
 * - freeFlowSpeed: Typical speed with no traffic (km/h)
 * - currentTravelTime: Current travel time for segment (seconds)
 * - freeFlowTravelTime: Travel time with no traffic (seconds)
 * - confidence: Data quality score (0-1)
 * - roadClosure: Boolean indicating if road is closed
 * 
 * ACADEMIC NOTE: Speed ratio (currentSpeed/freeFlowSpeed) is the industry-standard
 * metric for traffic congestion. Values < 0.5 indicate severe congestion.
 */

import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface FlowRequest {
  /** Array of [lat, lng] points along the route to check */
  points: [number, number][];
  /** Zoom level for road matching (default: 18 for precise matching) */
  zoom?: number;
}

interface FlowSegmentData {
  /** Latitude of the queried point */
  lat: number;
  /** Longitude of the queried point */
  lng: number;
  /** Current speed on this road segment (km/h) */
  currentSpeed: number;
  /** Free-flow (no traffic) speed (km/h) */
  freeFlowSpeed: number;
  /** Current travel time for segment (seconds) */
  currentTravelTime: number;
  /** Free-flow travel time (seconds) */
  freeFlowTravelTime: number;
  /** Speed ratio: currentSpeed / freeFlowSpeed (1.0 = free flow, lower = congestion) */
  speedRatio: number;
  /** Congestion level derived from speed ratio */
  congestionLevel: 'free' | 'moderate' | 'heavy';
  /** Data confidence score (0-1) */
  confidence: number;
  /** Road name if available */
  roadName?: string;
  /** Whether the road is closed */
  roadClosure: boolean;
  /** Human-readable explanation of traffic conditions */
  explanation: string;
}

interface FlowResponse {
  /** Traffic flow data for each queried point */
  segments: FlowSegmentData[];
  /** Timestamp of the data */
  timestamp: string;
  /** Number of points successfully processed */
  successCount: number;
  /** Number of points that failed (no road found, API error, etc.) */
  failedCount: number;
}

// Validation
function isValidCoordinate(lat: number, lon: number): boolean {
  return (
    typeof lat === 'number' &&
    typeof lon === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -90 && lat <= 90 &&
    lon >= -180 && lon <= 180
  );
}

/**
 * Determine congestion level from speed ratio
 * Uses Google Maps-style thresholds
 */
function getCongestionLevel(speedRatio: number): 'free' | 'moderate' | 'heavy' {
  if (speedRatio >= 0.8) return 'free';
  if (speedRatio >= 0.5) return 'moderate';
  return 'heavy';
}

/**
 * Generate human-readable explanation for traffic conditions
 */
function generateExplanation(
  speedRatio: number,
  currentSpeed: number,
  freeFlowSpeed: number,
  roadName?: string
): string {
  const speedReduction = Math.round((1 - speedRatio) * 100);
  const location = roadName ? `on ${roadName}` : 'on this segment';
  
  if (speedRatio >= 0.9) {
    return `Free-flowing traffic ${location}. Travel at normal speeds.`;
  }
  if (speedRatio >= 0.8) {
    return `Light traffic ${location}. Minimal delays expected.`;
  }
  if (speedRatio >= 0.6) {
    return `Moderate congestion ${location}. Speed reduced by ${speedReduction}% (${currentSpeed} km/h vs ${freeFlowSpeed} km/h normal).`;
  }
  if (speedRatio >= 0.4) {
    return `Heavy traffic ${location}. Speeds ${speedReduction}% below normal. Expect significant delays.`;
  }
  return `Severe congestion ${location}. Stop-and-go traffic at ${currentSpeed} km/h (normally ${freeFlowSpeed} km/h).`;
}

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
        JSON.stringify({ error: 'Traffic flow service configuration error' }),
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

    const requestBody = body as FlowRequest;

    // Validate points array
    if (!Array.isArray(requestBody.points) || requestBody.points.length === 0) {
      return new Response(
        JSON.stringify({ error: 'Points array is required and must not be empty' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Limit number of points to prevent abuse (API rate limits)
    const MAX_POINTS = 50;
    const points = requestBody.points.slice(0, MAX_POINTS);
    const zoom = Math.min(Math.max(requestBody.zoom || 18, 10), 22);

    console.log(`[TrafficFlow] Processing ${points.length} points at zoom ${zoom}`);

    const segments: FlowSegmentData[] = [];
    let successCount = 0;
    let failedCount = 0;

    // Process points in parallel batches to improve performance
    const BATCH_SIZE = 10;
    for (let i = 0; i < points.length; i += BATCH_SIZE) {
      const batch = points.slice(i, i + BATCH_SIZE);
      
      const batchResults = await Promise.all(
        batch.map(async (point) => {
          const [lat, lng] = point;

          // Validate coordinate
          if (!isValidCoordinate(lat, lng)) {
            console.warn(`[TrafficFlow] Invalid coordinate: [${lat}, ${lng}]`);
            return null;
          }

          try {
            // TomTom Flow Segment Data API
            // URL format: https://api.tomtom.com/traffic/services/4/flowSegmentData/{style}/{zoom}/json?point={lat},{lng}
            // The point parameter must be in the query string, not the URL path
            const url = `https://api.tomtom.com/traffic/services/4/flowSegmentData/relative0/${zoom}/json?key=${TOMTOM_API_KEY}&point=${lat},${lng}&unit=KMPH`;
            
            const response = await fetch(url);
            
            if (!response.ok) {
              // 404 means no road found at this point - common for off-road points
              if (response.status === 404) {
                console.log(`[TrafficFlow] No road at [${lat}, ${lng}]`);
                return null;
              }
              console.error(`[TrafficFlow] API error for [${lat}, ${lng}]: ${response.status}`);
              return null;
            }

            const data = await response.json();
            const flowData = data.flowSegmentData;

            if (!flowData) {
              return null;
            }

            // Calculate speed ratio
            const currentSpeed = flowData.currentSpeed || 0;
            const freeFlowSpeed = flowData.freeFlowSpeed || currentSpeed || 30; // Default 30 km/h if unknown
            const speedRatio = freeFlowSpeed > 0 ? Math.min(1, currentSpeed / freeFlowSpeed) : 1;

            const congestionLevel = getCongestionLevel(speedRatio);
            const roadName = flowData.frc ? undefined : flowData.roadName; // FRC codes don't have names

            return {
              lat,
              lng,
              currentSpeed: Math.round(currentSpeed),
              freeFlowSpeed: Math.round(freeFlowSpeed),
              currentTravelTime: flowData.currentTravelTime || 0,
              freeFlowTravelTime: flowData.freeFlowTravelTime || 0,
              speedRatio: Math.round(speedRatio * 100) / 100,
              congestionLevel,
              confidence: flowData.confidence || 1,
              roadName,
              roadClosure: flowData.roadClosure || false,
              explanation: generateExplanation(speedRatio, currentSpeed, freeFlowSpeed, roadName),
            } as FlowSegmentData;
          } catch (err) {
            console.error(`[TrafficFlow] Error fetching [${lat}, ${lng}]:`, err);
            return null;
          }
        })
      );

      // Collect successful results
      for (const result of batchResults) {
        if (result) {
          segments.push(result);
          successCount++;
        } else {
          failedCount++;
        }
      }
    }

    console.log(`[TrafficFlow] Completed: ${successCount} success, ${failedCount} failed`);

    const response: FlowResponse = {
      segments,
      timestamp: new Date().toISOString(),
      successCount,
      failedCount,
    };

    return new Response(
      JSON.stringify(response),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('Error in tomtom-traffic-flow:', error);
    return new Response(
      JSON.stringify({ error: 'Traffic flow service temporarily unavailable' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
