/**
 * useTrafficFlow Hook
 * 
 * PURPOSE: Fetch real-time traffic flow data from TomTom Traffic Flow API
 * for accurate, data-driven traffic visualization on route segments.
 * 
 * USAGE: Call fetchTrafficFlow with sample points from a route polyline.
 * Returns speed data (currentSpeed, freeFlowSpeed, speedRatio) for each point.
 * 
 * CACHING: Results are cached for 60 seconds to reduce API calls.
 * Points are deduplicated based on proximity before fetching.
 */

import { useCallback, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';

/**
 * Traffic flow data for a single point on the route
 */
export interface FlowSegmentData {
  lat: number;
  lng: number;
  /** Current speed in km/h */
  currentSpeed: number;
  /** Free-flow (no traffic) speed in km/h */
  freeFlowSpeed: number;
  /** Current travel time for segment (seconds) */
  currentTravelTime: number;
  /** Free-flow travel time (seconds) */
  freeFlowTravelTime: number;
  /** Speed ratio: 1.0 = free flow, lower = more congestion */
  speedRatio: number;
  /** Congestion classification */
  congestionLevel: 'free' | 'moderate' | 'heavy';
  /** Data confidence (0-1) */
  confidence: number;
  /** Road name if available */
  roadName?: string;
  /** Whether road is closed */
  roadClosure: boolean;
  /** Human-readable explanation */
  explanation: string;
}

interface FlowResponse {
  segments: FlowSegmentData[];
  timestamp: string;
  successCount: number;
  failedCount: number;
}

interface CacheEntry {
  data: FlowResponse;
  timestamp: number;
}

/**
 * Sample points from polyline at regular intervals
 * Reduces API calls while maintaining coverage
 */
function samplePolylinePoints(
  polyline: [number, number][],
  maxPoints: number = 30
): [number, number][] {
  if (polyline.length <= maxPoints) {
    return polyline;
  }

  const step = Math.ceil(polyline.length / maxPoints);
  const sampled: [number, number][] = [];

  for (let i = 0; i < polyline.length; i += step) {
    sampled.push(polyline[i]);
  }

  // Always include last point
  if (sampled[sampled.length - 1] !== polyline[polyline.length - 1]) {
    sampled.push(polyline[polyline.length - 1]);
  }

  return sampled;
}

/**
 * Generate cache key from points array
 */
function generateCacheKey(points: [number, number][]): string {
  // Use first, middle, and last points for key (faster than hashing all)
  const first = points[0];
  const mid = points[Math.floor(points.length / 2)];
  const last = points[points.length - 1];
  return `${first[0].toFixed(3)},${first[1].toFixed(3)}-${mid[0].toFixed(3)},${mid[1].toFixed(3)}-${last[0].toFixed(3)},${last[1].toFixed(3)}-${points.length}`;
}

export function useTrafficFlow() {
  const cacheRef = useRef<Map<string, CacheEntry>>(new Map());
  const pendingRequestRef = useRef<Map<string, Promise<FlowResponse | null>>>(new Map());

  /**
   * Fetch real-time traffic flow data for points along a route
   * 
   * @param polyline - Array of [lat, lng] coordinates along the route
   * @param maxSamplePoints - Maximum points to sample (default: 30)
   * @returns Traffic flow data for sampled points, or null on error
   */
  const fetchTrafficFlow = useCallback(
    async (
      polyline: [number, number][],
      maxSamplePoints: number = 30
    ): Promise<FlowResponse | null> => {
      if (!polyline || polyline.length < 2) {
        return null;
      }

      // Sample points from polyline
      const sampledPoints = samplePolylinePoints(polyline, maxSamplePoints);
      const cacheKey = generateCacheKey(sampledPoints);

      // Check cache (valid for 60 seconds)
      const cached = cacheRef.current.get(cacheKey);
      if (cached && Date.now() - cached.timestamp < 60000) {
        console.log('[TrafficFlow] Using cached flow data');
        return cached.data;
      }

      // Check for pending request with same key (deduplication)
      const pending = pendingRequestRef.current.get(cacheKey);
      if (pending) {
        console.log('[TrafficFlow] Waiting for pending request');
        return pending;
      }

      // Create new request
      const requestPromise = (async () => {
        try {
          console.log(`[TrafficFlow] Fetching flow data for ${sampledPoints.length} points`);

          const { data, error } = await supabase.functions.invoke('tomtom-traffic-flow', {
            body: {
              points: sampledPoints,
              zoom: 18, // High zoom for precise road matching
            },
          });

          if (error) {
            console.error('[TrafficFlow] Edge function error:', error);
            return null;
          }

          if (data?.error) {
            console.error('[TrafficFlow] API error:', data.error);
            return null;
          }

          const response = data as FlowResponse;
          console.log(`[TrafficFlow] Received ${response.successCount} flow segments`);

          // Cache the result
          cacheRef.current.set(cacheKey, { data: response, timestamp: Date.now() });

          // Limit cache size
          if (cacheRef.current.size > 10) {
            const firstKey = cacheRef.current.keys().next().value;
            if (firstKey) cacheRef.current.delete(firstKey);
          }

          return response;
        } catch (err) {
          console.error('[TrafficFlow] Request failed:', err);
          return null;
        } finally {
          // Remove from pending
          pendingRequestRef.current.delete(cacheKey);
        }
      })();

      // Track pending request
      pendingRequestRef.current.set(cacheKey, requestPromise);

      return requestPromise;
    },
    []
  );

  /**
   * Clear the traffic flow cache
   */
  const clearCache = useCallback(() => {
    cacheRef.current.clear();
  }, []);

  return { fetchTrafficFlow, clearCache };
}
