import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface TrafficLogEntry {
  distanceMeters: number;
  durationSeconds: number;
  trafficDelaySeconds: number;
  noTrafficDurationSeconds: number;
  congestionRatio: number;
  routeId?: string;
  isLive?: boolean;
}

Deno.serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return new Response(
        JSON.stringify({ error: 'Invalid JSON request body' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const entries = body as { entries: TrafficLogEntry[] };

    if (!entries?.entries || !Array.isArray(entries.entries) || entries.entries.length === 0) {
      return new Response(
        JSON.stringify({ error: 'Request must contain a non-empty "entries" array' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Initialize Supabase client with service role for insert
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Prepare rows matching the existing traffic_logs table schema
    const rows = entries.entries.map((entry) => ({
      timestamp: new Date().toISOString(),
      distance_meters: entry.distanceMeters,
      duration_seconds: entry.durationSeconds,
      traffic_delay_seconds: entry.trafficDelaySeconds,
      no_traffic_duration_seconds: entry.noTrafficDurationSeconds,
      congestion_ratio: entry.congestionRatio,
      route_id: entry.routeId ?? null,
      is_live: entry.isLive ?? true,
    }));

    const { error } = await supabase
      .from('traffic_logs')
      .insert(rows);

    if (error) {
      console.error('Supabase insert error:', error);
      return new Response(
        JSON.stringify({ error: 'Failed to log traffic data' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.log(`Logged ${rows.length} traffic entries`);

    return new Response(
      JSON.stringify({ logged: rows.length }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('Error in log-traffic-data:', error);
    return new Response(
      JSON.stringify({ error: 'Service temporarily unavailable' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
