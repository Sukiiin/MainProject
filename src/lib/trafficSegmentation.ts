/**
 * Traffic Segmentation Module
 * 
 * PURPOSE: Transforms route polylines into colored segments based on traffic data,
 * similar to Google Maps traffic visualization. Each segment is colored green/orange/red
 * based on congestion severity.
 * 
 * DATA SOURCES (Priority Order):
 * 1. Real-time TomTom Traffic Flow API data (currentSpeed vs freeFlowSpeed)
 * 2. Fallback: Known traffic hotspot metadata with time-of-day patterns
 * 
 * SEGMENTATION APPROACH:
 * 1. If real-time flow data is available:
 *    - Match each segment center to nearest flow data point
 *    - Use actual speed ratio from TomTom
 * 2. If no flow data:
 *    - Check proximity to known traffic hotspots
 *    - Use hotspot congestion level and time-of-day patterns
 * 3. Segments not near any data source default to free-flow (green)
 * 
 * COLOR SCHEME (Google Maps style):
 * - Green (#22c55e): Free-flow traffic, speed ratio > 0.8
 * - Orange (#f59e0b): Moderate congestion, speed ratio 0.5-0.8  
 * - Red (#ef4444): Heavy congestion, speed ratio < 0.5
 * 
 * ACADEMIC NOTE: This approach uses a hybrid model combining:
 * - Primary: Real-time traffic flow data from TomTom API
 * - Fallback: Empirical hotspot data with temporal patterns
 */

import { TomTomRoute } from '@/hooks/useTomTomRouting';
import { FlowSegmentData } from '@/hooks/useTrafficFlow';
import {
  TrafficHotspot,
  TRAFFIC_HOTSPOTS,
  getCurrentCongestionLevel,
} from '@/data/bangaloreTraffic';

/**
 * Represents a colored segment of the route
 */
export interface TrafficSegment {
  /** Segment ID for React keys */
  id: string;
  /** Array of [lat, lng] coordinates for this segment */
  coordinates: [number, number][];
  /** Congestion level determines color */
  congestionLevel: 'free' | 'moderate' | 'heavy';
  /** Hex color for rendering */
  color: string;
  /** Speed ratio for this segment (1.0 = free flow) */
  speedRatio: number;
  /** Human-readable explanation for tooltip */
  explanation: string;
  /** Estimated delay in this segment (seconds) */
  delaySeconds: number;
  /** Data source for this segment's classification */
  dataSource: 'realtime' | 'hotspot' | 'default';
  /** Nearby hotspot name if any */
  nearbyHotspot?: string;
  /** Current speed if from real-time data (km/h) */
  currentSpeed?: number;
  /** Free-flow speed if from real-time data (km/h) */
  freeFlowSpeed?: number;
}

/**
 * Configuration for segmentation
 */
const SEGMENT_CONFIG = {
  /** Target segment length in coordinate points (smaller = finer granularity) */
  POINTS_PER_SEGMENT: 8,
  /** Minimum points per segment */
  MIN_POINTS: 2,
  /** Distance threshold (km) to consider a hotspot affecting a segment */
  HOTSPOT_PROXIMITY_KM: 0.35,
  /** Distance threshold (km) to match flow data to segment */
  FLOW_PROXIMITY_KM: 0.15,
  /** Speed ratio thresholds for congestion levels */
  THRESHOLDS: {
    FREE_FLOW: 0.8, // Above this = green
    MODERATE: 0.5,  // Above this = orange, below = red
  },
};

/**
 * Traffic color palette (Google Maps inspired)
 */
const TRAFFIC_COLORS = {
  free: '#1DB954',     // Green - free flow
  moderate: '#FFB800', // Orange/amber - moderate congestion
  heavy: '#FF3B30',    // Red - heavy congestion/stop-and-go
};

/**
 * Calculate distance between two coordinates in kilometers
 * Uses Haversine formula for accuracy
 */
function haversineDistance(
  coord1: [number, number],
  coord2: [number, number]
): number {
  const R = 6371; // Earth's radius in km
  const dLat = ((coord2[0] - coord1[0]) * Math.PI) / 180;
  const dLon = ((coord2[1] - coord1[1]) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((coord1[0] * Math.PI) / 180) *
    Math.cos((coord2[0] * Math.PI) / 180) *
    Math.sin(dLon / 2) *
    Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Find the nearest traffic hotspot to a coordinate
 */
function findNearestHotspot(
  coord: [number, number],
  maxDistanceKm: number = SEGMENT_CONFIG.HOTSPOT_PROXIMITY_KM
): { hotspot: TrafficHotspot; distance: number } | null {
  let nearest: { hotspot: TrafficHotspot; distance: number } | null = null;

  for (const hotspot of TRAFFIC_HOTSPOTS) {
    const dist = haversineDistance(coord, hotspot.location);
    if (dist < maxDistanceKm && (!nearest || dist < nearest.distance)) {
      nearest = { hotspot, distance: dist };
    }
  }

  return nearest;
}

/**
 * Find the nearest flow data point to a coordinate
 * Returns null if no flow data is within proximity threshold
 */
function findNearestFlowData(
  coord: [number, number],
  flowData: FlowSegmentData[],
  maxDistanceKm: number = SEGMENT_CONFIG.FLOW_PROXIMITY_KM
): FlowSegmentData | null {
  if (!flowData || flowData.length === 0) {
    return null;
  }

  let nearest: FlowSegmentData | null = null;
  let nearestDistance = maxDistanceKm;

  for (const flow of flowData) {
    const dist = haversineDistance(coord, [flow.lat, flow.lng]);
    if (dist < nearestDistance) {
      nearest = flow;
      nearestDistance = dist;
    }
  }

  return nearest;
}

/**
 * Calculate speed ratio for a segment using REAL-TIME flow data (preferred)
 * or falling back to hotspot-based estimation
 * 
 * PRIORITY:
 * 1. Real-time TomTom flow data (most accurate)
 * 2. Known hotspot data with time-of-day adjustment
 * 3. Default to free-flow (no data available)
 */
function calculateSegmentSpeedRatio(
  segmentCenter: [number, number],
  flowData: FlowSegmentData[],
  nearestHotspot: { hotspot: TrafficHotspot; distance: number } | null
): {
  speedRatio: number;
  dataSource: 'realtime' | 'hotspot' | 'default';
  explanation: string;
  flowPoint?: FlowSegmentData;
} {
  // PRIORITY 1: Try to find real-time flow data for this segment
  const nearestFlow = findNearestFlowData(segmentCenter, flowData);

  if (nearestFlow) {
    // Use real-time data - this is the most accurate source
    return {
      speedRatio: nearestFlow.speedRatio,
      dataSource: 'realtime',
      explanation: nearestFlow.explanation,
      flowPoint: nearestFlow,
    };
  }

  // PRIORITY 2: Use hotspot data if available
  if (nearestHotspot) {
    const hotspotCongestion = getCurrentCongestionLevel(nearestHotspot.hotspot);

    // Map hotspot congestion level to speed ratio
    const hotspotSpeedRatio =
      hotspotCongestion === 'high' ? 0.3 :
        hotspotCongestion === 'medium' ? 0.55 :
          0.85;

    // Distance factor: closer to hotspot = more affected
    const distanceFactor = Math.max(0, 1 - (nearestHotspot.distance / SEGMENT_CONFIG.HOTSPOT_PROXIMITY_KM));

    // Blend: further from hotspot = closer to free flow
    const blendedRatio = 1.0 * (1 - distanceFactor) + hotspotSpeedRatio * distanceFactor;

    const level = hotspotCongestion === 'high' ? 'Heavy' : hotspotCongestion === 'medium' ? 'Moderate' : 'Light';
    const explanation = `${level} traffic near ${nearestHotspot.hotspot.name}. ${nearestHotspot.hotspot.knownIssues[0] || ''}`;

    return {
      speedRatio: Math.max(0.2, Math.min(1, blendedRatio)),
      dataSource: 'hotspot',
      explanation,
    };
  }

  // PRIORITY 3: Default to free flow (no traffic data available)
  return {
    speedRatio: 1.0,
    dataSource: 'default',
    explanation: 'Free-flowing traffic. Normal travel speeds.',
  };
}

/**
 * Determine congestion level from speed ratio
 */
function getCongestionLevel(speedRatio: number): 'free' | 'moderate' | 'heavy' {
  if (speedRatio >= SEGMENT_CONFIG.THRESHOLDS.FREE_FLOW) return 'free';
  if (speedRatio >= SEGMENT_CONFIG.THRESHOLDS.MODERATE) return 'moderate';
  return 'heavy';
}

/**
 * MAIN FUNCTION: Segment a route into colored traffic sections
 * 
 * This is the primary entry point for traffic visualization.
 * Now supports real-time TomTom Traffic Flow data for accurate coloring.
 * 
 * @param route - TomTom route data with polyline and traffic info
 * @param flowData - Optional real-time traffic flow data from TomTom
 * @returns Array of TrafficSegment objects for rendering
 */
export function segmentRouteByTraffic(
  route: TomTomRoute,
  flowData?: FlowSegmentData[]
): TrafficSegment[] {
  const { polyline, trafficDelaySeconds } = route;

  if (!polyline || polyline.length < 2) {
    return [];
  }

  const hasRealTimeData = flowData && flowData.length > 0;
  console.log(`[TrafficSegment] Segmenting route with ${hasRealTimeData ? flowData.length : 0} flow data points`);

  // Determine number of segments based on polyline length
  const totalPoints = polyline.length;
  const pointsPerSegment = Math.max(
    SEGMENT_CONFIG.MIN_POINTS,
    Math.min(SEGMENT_CONFIG.POINTS_PER_SEGMENT, Math.floor(totalPoints / 10))
  );

  const segments: TrafficSegment[] = [];
  let segmentIndex = 0;

  // Split polyline into segments
  for (let i = 0; i < totalPoints - 1; i += pointsPerSegment - 1) {
    const endIndex = Math.min(i + pointsPerSegment, totalPoints);
    const segmentCoords = polyline.slice(i, endIndex) as [number, number][];

    if (segmentCoords.length < 2) continue;

    // Find segment center for data matching
    const midIndex = Math.floor(segmentCoords.length / 2);
    const segmentCenter = segmentCoords[midIndex];

    // Find nearest traffic hotspot (fallback data source)
    const nearestHotspot = findNearestHotspot(segmentCenter);

    // Calculate segment-specific speed ratio using best available data
    const { speedRatio, dataSource, explanation, flowPoint } = calculateSegmentSpeedRatio(
      segmentCenter,
      flowData || [],
      nearestHotspot
    );

    // Determine congestion level and color
    const congestionLevel = getCongestionLevel(speedRatio);
    const color = TRAFFIC_COLORS[congestionLevel];

    // Calculate segment delay (proportional to segment length)
    const segmentLengthRatio = segmentCoords.length / totalPoints;
    const segmentDelay = Math.round((trafficDelaySeconds || 0) * segmentLengthRatio);

    segments.push({
      id: `segment-${segmentIndex}`,
      coordinates: segmentCoords,
      congestionLevel,
      color,
      speedRatio,
      explanation,
      delaySeconds: segmentDelay,
      dataSource,
      nearbyHotspot: nearestHotspot?.hotspot.name,
      currentSpeed: flowPoint?.currentSpeed,
      freeFlowSpeed: flowPoint?.freeFlowSpeed,
    });

    segmentIndex++;
  }

  // Log segment breakdown
  const freeCount = segments.filter(s => s.congestionLevel === 'free').length;
  const modCount = segments.filter(s => s.congestionLevel === 'moderate').length;
  const heavyCount = segments.filter(s => s.congestionLevel === 'heavy').length;
  const realtimeCount = segments.filter(s => s.dataSource === 'realtime').length;

  console.log(`[TrafficSegment] Created ${segments.length} segments: ${freeCount} green, ${modCount} orange, ${heavyCount} red`);
  console.log(`[TrafficSegment] Data sources: ${realtimeCount} real-time, ${segments.length - realtimeCount} hotspot/default`);

  return segments;
}

/**
 * Get the appropriate color for a congestion level
 */
export function getTrafficColor(level: 'free' | 'moderate' | 'heavy'): string {
  return TRAFFIC_COLORS[level];
}

/**
 * Check if route has significant traffic to warrant coloring
 * Used to decide whether to show traffic visualization
 */
export function hasSignificantTraffic(route: TomTomRoute): boolean {
  const freeFlowSeconds = route.noTrafficDurationSeconds || route.durationSeconds;
  const speedRatio = freeFlowSeconds / Math.max(1, route.durationSeconds);

  // Show traffic coloring if there's any noticeable delay (< 95% of free flow)
  return speedRatio < 0.95;
}
