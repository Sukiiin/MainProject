import { useCallback, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { TravelMode } from '@/types/navigation';
import { selectBestRoute } from '@/services/hybridRouteOptimizer';

export interface TomTomRoute {
  id: string;
  distanceMeters: number;
  durationSeconds: number;
  trafficDelaySeconds: number;
  noTrafficDurationSeconds: number;
  departureTime: string;
  arrivalTime: string;
  polyline: [number, number][];
  isLive: boolean;
}

interface TomTomResponse {
  routes: TomTomRoute[];
  timestamp: string;
}

const travelModeToTomTom = (mode: TravelMode): 'car' | 'pedestrian' | 'bicycle' => {
  switch (mode) {
    case 'driving':
      return 'car';
    case 'walking':
      return 'pedestrian';
    case 'cycling':
      return 'bicycle';
    case 'transit':
      // TomTom doesn't have transit, use car as fallback
      return 'car';
  }
};

export function useTomTomRouting() {
  /**
   * RACE CONDITION FIX: Use per-mode request tracking instead of a single counter.
   * 
   * Previously, a shared lastRequestRef caused parallel requests (driving, walking, cycling)
   * to interfere with each other. When computeEtaByMode fires 3 concurrent requests,
   * each incremented the shared counter, causing earlier responses to be discarded as "stale".
   * 
   * Now each travel mode has its own counter, so parallel requests don't conflict.
   */
  const lastRequestByModeRef = useRef<Record<TravelMode, number>>({
    driving: 0,
    walking: 0,
    cycling: 0,
    transit: 0,
  });
  const cacheRef = useRef<Map<string, { data: TomTomResponse; timestamp: number }>>(new Map());

  const fetchTrafficRoute = useCallback(
    async (
      origin: [number, number],
      destination: [number, number],
      travelMode: TravelMode = 'driving'
    ): Promise<TomTomResponse | null> => {
      // Increment request ID for THIS travel mode only
      const requestId = ++lastRequestByModeRef.current[travelMode];

      // Cache key based on origin, destination, and mode (rounded to 4 decimals)
      const cacheKey = `${origin[0].toFixed(4)},${origin[1].toFixed(4)}-${destination[0].toFixed(4)},${destination[1].toFixed(4)}-${travelMode}`;

      // Check cache (valid for 60 seconds)
      const cached = cacheRef.current.get(cacheKey);
      if (cached && Date.now() - cached.timestamp < 60000) {
        console.log(`[TomTom] Using cached route for ${travelMode}`);
        return cached.data;
      }

      try {
        console.log(`[TomTom] Fetching ${travelMode} route: ${origin} -> ${destination}`);

        const { data, error } = await supabase.functions.invoke('tomtom-routing', {
          body: {
            origin,
            destination,
            travelMode: travelModeToTomTom(travelMode),
            traffic: travelMode === 'driving', // Only use traffic for driving
            alternatives: travelMode === 'driving' ? 3 : 1, // Only need alternatives for driving
          },
        });

        // Ignore stale responses - check against THIS mode's counter only
        if (requestId !== lastRequestByModeRef.current[travelMode]) {
          console.log(`[TomTom] Ignoring stale ${travelMode} response`);
          return null;
        }

        if (error) {
          console.error(`[TomTom] Edge function error (${travelMode}):`, error);
          return null;
        }

        if (data?.error) {
          console.error(`[TomTom] API error (${travelMode}):`, data.error);
          return null;
        }

        // ── Hybrid Route Optimization (driving mode only) ──────────────────
        // Score all route alternatives and reorder so the best route is at
        // index 0. The full array is preserved for the Route Options panel.
        if (travelMode === 'driving' && Array.isArray(data.routes) && data.routes.length > 1) {
          const { bestIndex } = await selectBestRoute(data.routes);
          if (bestIndex > 0 && bestIndex < data.routes.length) {
            const [best] = data.routes.splice(bestIndex, 1);
            data.routes.unshift(best);
          }
        }

        // ── Async traffic data logging (fire-and-forget) ─────────────────────
        // Stage 1 of the pipeline: every routing request silently logs traffic
        // data to Supabase's traffic_logs table. Never blocks routing.
        if (travelMode === 'driving' && Array.isArray(data.routes) && data.routes.length > 0) {
          try {
            const entries = data.routes.map((route: TomTomRoute) => ({
              distanceMeters: route.distanceMeters,
              durationSeconds: route.durationSeconds,
              trafficDelaySeconds: route.trafficDelaySeconds,
              noTrafficDurationSeconds: route.noTrafficDurationSeconds,
              congestionRatio: route.noTrafficDurationSeconds > 0
                ? route.durationSeconds / route.noTrafficDurationSeconds
                : 1,
              routeId: route.id,
              isLive: route.isLive,
            }));
            // Fire-and-forget — do not await
            supabase.functions.invoke('log-traffic-data', {
              body: { entries },
            }).catch(() => { /* silently swallow */ });
          } catch {
            // Logging must never break routing
          }
        }

        // Cache the result
        cacheRef.current.set(cacheKey, { data, timestamp: Date.now() });

        // Limit cache size
        if (cacheRef.current.size > 20) {
          const firstKey = cacheRef.current.keys().next().value;
          if (firstKey) cacheRef.current.delete(firstKey);
        }

        console.log(`[TomTom] Received ${data.routes?.length || 0} ${travelMode} routes`);
        return data as TomTomResponse;
      } catch (err) {
        console.error(`[TomTom] ${travelMode} request failed:`, err);
        return null;
      }
    },
    []
  );

  const clearCache = useCallback(() => {
    cacheRef.current.clear();
  }, []);

  return { fetchTrafficRoute, clearCache };
}
