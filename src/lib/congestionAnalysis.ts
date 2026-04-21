/**
 * Congestion Analysis Module
 * 
 * PURPOSE: Analyzes TomTom routing data to identify and explain congestion segments
 * along a route. This module provides explainable congestion visualization for
 * academic review.
 * 
 * CONGESTION DETECTION APPROACH:
 * 1. Speed Ratio Analysis: Compare actual travel time vs free-flow time
 *    - Speed ratio = noTrafficDuration / actualDuration
 *    - Ratio < 0.7 indicates significant congestion
 * 
 * 2. Known Hotspot Mapping: Cross-reference route with known traffic hotspots
 *    - Each hotspot has peak hours, base congestion level, and known issues
 *    - Provides context-aware explanations for delays
 * 
 * 3. Time-Based Patterns: Use hourly congestion multipliers for pattern detection
 *    - Peak hours (8-10am, 5-8pm) have higher congestion probability
 * 
 * EXPLANATION GENERATION:
 * - When exact cause is available (from hotspot data): Use specific explanation
 * - When only speed data is available: Generate deterministic explanation based on
 *   congestion severity and time of day
 */

import {
  TrafficHotspot,
  TRAFFIC_HOTSPOTS,
  HOURLY_PATTERNS,
  getCurrentCongestionLevel,
  getDelayEstimate,
} from '@/data/bangaloreTraffic';
import { minDistanceToPolylineMeters } from '@/lib/routing';
import { TomTomRoute } from '@/hooks/useTomTomRouting';

/**
 * Represents a detected congestion point along the route
 */
export interface CongestionHotspot {
  id: string;
  /** Geographic location [lat, lng] */
  location: [number, number];
  /** Human-readable name of the area */
  name: string;
  /** Severity level derived from speed ratio or known patterns */
  severity: 'low' | 'medium' | 'high';
  /** Estimated delay in minutes at this point */
  delayMinutes: number;
  /** Human-readable explanation for the congestion cause */
  explanation: string;
  /** Additional context about the congestion (e.g., known issues) */
  details: string[];
  /** Type of congestion source */
  type: 'traffic_density' | 'incident' | 'bottleneck' | 'peak_hour' | 'construction' | 'unknown';
  /** Distance from route start in meters (for ordering) */
  distanceFromStart: number;
  /** Whether this is from a known hotspot or detected from traffic data */
  source: 'known_hotspot' | 'traffic_analysis';
}

/**
 * Configuration for congestion detection thresholds
 */
const CONGESTION_THRESHOLDS = {
  /** Speed ratio below this is considered high congestion */
  HIGH_CONGESTION_RATIO: 0.5,
  /** Speed ratio below this is considered medium congestion */
  MEDIUM_CONGESTION_RATIO: 0.7,
  /** Minimum delay (seconds) to show traffic-analysis markers (not known hotspots) */
  MIN_DELAY_FOR_ANALYSIS: 60, // 1 minute - only affects generic "Traffic Area" markers
  /** Maximum distance (km) from route to consider a hotspot relevant */
  HOTSPOT_PROXIMITY_KM: 0.5, // Increased to catch more hotspots
  /** Maximum number of hotspots to display to avoid clutter */
  MAX_HOTSPOTS_DISPLAYED: 6,
};

/**
 * Calculates the speed ratio comparing actual travel time to free-flow time
 * 
 * @param actualSeconds - Actual travel time with traffic
 * @param freeFlowSeconds - Theoretical travel time without traffic
 * @returns Speed ratio (1.0 = no congestion, lower = more congestion)
 */
function calculateSpeedRatio(actualSeconds: number, freeFlowSeconds: number): number {
  if (actualSeconds <= 0) return 1;
  return Math.min(1, freeFlowSeconds / actualSeconds);
}

/**
 * Determines congestion severity from speed ratio
 * 
 * ACADEMIC NOTE: These thresholds are based on traffic engineering standards
 * where Level of Service (LOS) is determined by speed reduction percentages.
 */
function severityFromSpeedRatio(ratio: number): 'low' | 'medium' | 'high' {
  if (ratio < CONGESTION_THRESHOLDS.HIGH_CONGESTION_RATIO) return 'high';
  if (ratio < CONGESTION_THRESHOLDS.MEDIUM_CONGESTION_RATIO) return 'medium';
  return 'low';
}

/**
 * Generates a human-readable explanation for congestion at a hotspot
 * 
 * EXPLANATION HIERARCHY:
 * 1. Use specific known issues from hotspot data
 * 2. Fall back to time-based patterns (peak hour analysis)
 * 3. Use generic traffic density explanation as last resort
 */
function generateExplanation(
  hotspot: TrafficHotspot,
  severity: 'low' | 'medium' | 'high',
  delayMinutes: number
): string {
  const currentHour = new Date().getHours();
  const isPeakHour = hotspot.peakHours.includes(currentHour);
  const pattern = HOURLY_PATTERNS[currentHour];

  // Priority 1: Specific known issues during peak hours
  if (isPeakHour && hotspot.knownIssues.length > 0) {
    const primaryIssue = hotspot.knownIssues[0];
    return `${primaryIssue}. Expected delay: ~${delayMinutes} min during peak hours.`;
  }

  // Priority 2: Peak hour generic explanation
  if (isPeakHour) {
    const periodDesc = currentHour < 12 ? 'morning' : 'evening';
    return `Heavy ${periodDesc} rush hour traffic. ${pattern.description}. ~${delayMinutes} min delay expected.`;
  }

  // Priority 3: Severity-based explanation
  switch (severity) {
    case 'high':
      return `High traffic density detected. Significant slowdown with ~${delayMinutes} min delay.`;
    case 'medium':
      return `Moderate congestion. Traffic moving slower than usual with ~${delayMinutes} min delay.`;
    default:
      return `Light traffic. Minor slowdown possible (~${delayMinutes} min).`;
  }
}

/**
 * Generates explanation for congestion detected purely from traffic data
 * (when no known hotspot is nearby)
 */
function generateGenericExplanation(
  severity: 'low' | 'medium' | 'high',
  delayMinutes: number,
  speedRatio: number
): string {
  const currentHour = new Date().getHours();
  const pattern = HOURLY_PATTERNS[currentHour];
  const speedReduction = Math.round((1 - speedRatio) * 100);

  // Peak hour detection
  const isMorningPeak = currentHour >= 8 && currentHour <= 10;
  const isEveningPeak = currentHour >= 17 && currentHour <= 20;

  if (isMorningPeak) {
    return `Morning rush hour traffic. Speed reduced by ${speedReduction}% (~${delayMinutes} min delay).`;
  }

  if (isEveningPeak) {
    return `Evening rush hour traffic. Speed reduced by ${speedReduction}% (~${delayMinutes} min delay).`;
  }

  switch (severity) {
    case 'high':
      return `High traffic density. Speed ${speedReduction}% slower than free-flow (~${delayMinutes} min delay).`;
    case 'medium':
      return `Moderate traffic. Speed ${speedReduction}% below normal (~${delayMinutes} min delay).`;
    default:
      return `Light traffic. ${pattern.description}.`;
  }
}

/**
 * Calculates distance from route start to a point along the polyline
 * Returns the approximate position along the route
 */
function calculateDistanceFromStart(
  point: [number, number],
  polyline: [number, number][]
): number {
  if (polyline.length < 2) return 0;

  let minDist = Infinity;
  let closestIndex = 0;

  // Find closest point on polyline
  for (let i = 0; i < polyline.length; i++) {
    const dx = point[0] - polyline[i][0];
    const dy = point[1] - polyline[i][1];
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < minDist) {
      minDist = dist;
      closestIndex = i;
    }
  }

  // Estimate distance from start based on polyline index
  // (simplified - actual implementation would sum segment lengths)
  return (closestIndex / polyline.length) * 100; // Percentage of route
}

/**
 * MAIN ANALYSIS FUNCTION
 * 
 * Analyzes a TomTom route to detect and explain congestion hotspots.
 * 
 * APPROACH:
 * 1. Always find known traffic hotspots along the route (they provide valuable context)
 * 2. Add traffic-analysis markers only if there's unexplained delay > 1 minute
 * 
 * @param route - TomTom route data with polyline and traffic information
 * @returns Array of congestion hotspots with explanations
 */
export function analyzeCongestion(route: TomTomRoute): CongestionHotspot[] {
  const hotspots: CongestionHotspot[] = [];
  const { polyline, trafficDelaySeconds, noTrafficDurationSeconds, durationSeconds } = route;

  if (!polyline.length || !durationSeconds) return [];

  // Calculate overall route congestion metrics
  const overallSpeedRatio = calculateSpeedRatio(durationSeconds, noTrafficDurationSeconds || durationSeconds);
  const totalDelayMinutes = Math.round((trafficDelaySeconds || 0) / 60);

  // Step 1: ALWAYS find known traffic hotspots along the route
  // These provide valuable context even during low-traffic periods
  const proximityThresholdKm = CONGESTION_THRESHOLDS.HOTSPOT_PROXIMITY_KM;
  const sampleEvery = Math.max(1, Math.floor(polyline.length / 150));

  const nearbyKnownHotspots = TRAFFIC_HOTSPOTS.filter((hotspot) => {
    const distMeters = minDistanceToPolylineMeters(hotspot.location, polyline, sampleEvery);
    return distMeters / 1000 < proximityThresholdKm;
  });

  // Step 2: Create congestion hotspots from known locations
  // Show all hotspots along route - they indicate areas that CAN have congestion
  nearbyKnownHotspots.forEach((hotspot) => {
    const congestionLevel = getCurrentCongestionLevel(hotspot);
    const delayMinutes = getDelayEstimate(hotspot);
    
    const explanation = generateExplanation(hotspot, congestionLevel, delayMinutes);
    const distanceFromStart = calculateDistanceFromStart(hotspot.location, polyline);

    hotspots.push({
      id: `known-${hotspot.id}`,
      location: hotspot.location,
      name: hotspot.name,
      severity: congestionLevel,
      delayMinutes,
      explanation,
      details: hotspot.knownIssues,
      type: determineHotspotType(hotspot),
      distanceFromStart,
      source: 'known_hotspot',
    });
  });

  // Step 3: If significant delay exists but no known hotspots explain it,
  // add a traffic analysis point at the route midpoint
  const explainedDelay = hotspots.reduce((sum, h) => sum + h.delayMinutes, 0);
  const unexplainedDelay = totalDelayMinutes - explainedDelay;

  // Only add generic "Traffic Area" marker if there's meaningful unexplained delay
  if (unexplainedDelay > 1 && hotspots.length < 3 && (trafficDelaySeconds || 0) >= CONGESTION_THRESHOLDS.MIN_DELAY_FOR_ANALYSIS) {
    // Find midpoint of route for unexplained congestion
    const midIndex = Math.floor(polyline.length / 2);
    const midpoint = polyline[midIndex];
    const severity = severityFromSpeedRatio(overallSpeedRatio);
    
    hotspots.push({
      id: `traffic-analysis-${midIndex}`,
      location: midpoint,
      name: 'Traffic Congestion Area',
      severity,
      delayMinutes: unexplainedDelay,
      explanation: generateGenericExplanation(severity, unexplainedDelay, overallSpeedRatio),
      details: [],
      type: 'traffic_density',
      distanceFromStart: 50, // Midpoint
      source: 'traffic_analysis',
    });
  }

  // Step 4: Sort by distance from start and limit count
  hotspots.sort((a, b) => a.distanceFromStart - b.distanceFromStart);
  
  return hotspots.slice(0, CONGESTION_THRESHOLDS.MAX_HOTSPOTS_DISPLAYED);
}

/**
 * Determines the type of congestion based on hotspot characteristics
 */
function determineHotspotType(hotspot: TrafficHotspot): CongestionHotspot['type'] {
  const issues = hotspot.knownIssues.join(' ').toLowerCase();
  const currentHour = new Date().getHours();
  const isPeakHour = hotspot.peakHours.includes(currentHour);

  // Check for specific patterns in known issues
  if (issues.includes('construction') || issues.includes('metro')) {
    return 'construction';
  }
  if (issues.includes('bottleneck') || issues.includes('limited') || issues.includes('narrow')) {
    return 'bottleneck';
  }
  if (issues.includes('accident') || issues.includes('incident')) {
    return 'incident';
  }
  if (isPeakHour && hotspot.baseCongetion === 'high') {
    return 'peak_hour';
  }

  return 'traffic_density';
}

/**
 * Gets an icon name for the congestion type
 */
export function getCongestionIcon(type: CongestionHotspot['type']): string {
  switch (type) {
    case 'incident':
      return 'alert-triangle';
    case 'construction':
      return 'construction';
    case 'bottleneck':
      return 'git-merge';
    case 'peak_hour':
      return 'clock';
    case 'traffic_density':
    default:
      return 'users';
  }
}

/**
 * Gets the CSS color class for a severity level
 */
export function getSeverityColor(severity: 'low' | 'medium' | 'high'): string {
  switch (severity) {
    case 'high':
      return '#ef4444'; // red-500
    case 'medium':
      return '#eab308'; // yellow-500
    case 'low':
      return '#22c55e'; // green-500
  }
}
