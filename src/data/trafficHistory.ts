import { TrafficHotspot, TRAFFIC_HOTSPOTS } from './bangaloreTraffic';

export interface HourlyData {
  hour: string;
  congestion: number;
  delay: number;
}

export interface DailyData {
  day: string;
  avgCongestion: number;
  peakCongestion: number;
  avgDelay: number;
}

export interface HistoricalData {
  hotspotId: string;
  weeklyPattern: DailyData[];
  todayHourly: HourlyData[];
}

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function generateWeeklyPattern(hotspot: TrafficHotspot): DailyData[] {
  const baseMultipliers: Record<string, number> = {
    'Mon': 0.95,
    'Tue': 1.0,
    'Wed': 1.0,
    'Thu': 0.98,
    'Fri': 1.1,
    'Sat': 0.6,
    'Sun': 0.4,
  };

  const baseCongestion = hotspot.baseCongetion === 'high' ? 75 : hotspot.baseCongetion === 'medium' ? 50 : 30;

  return DAYS.map(day => {
    const multiplier = baseMultipliers[day];
    const variance = (Math.random() - 0.5) * 10;
    const avgCongestion = Math.min(100, Math.max(0, baseCongestion * multiplier + variance));

    return {
      day,
      avgCongestion: Math.round(avgCongestion),
      peakCongestion: Math.min(100, Math.round(avgCongestion * 1.3 + Math.random() * 10)),
      avgDelay: Math.round(hotspot.averageDelayMinutes * multiplier),
    };
  });
}

function generateTodayHourly(hotspot: TrafficHotspot): HourlyData[] {
  const hours: HourlyData[] = [];
  const baseCongestion = hotspot.baseCongetion === 'high' ? 70 : hotspot.baseCongetion === 'medium' ? 45 : 25;

  for (let h = 0; h < 24; h++) {
    const isPeak = hotspot.peakHours.includes(h);
    let congestionMultiplier = 0.3;

    if (h >= 7 && h <= 10) congestionMultiplier = isPeak ? 0.95 : 0.7;
    else if (h >= 17 && h <= 20) congestionMultiplier = isPeak ? 1.0 : 0.75;
    else if (h >= 11 && h <= 16) congestionMultiplier = 0.5;
    else if (h >= 21 && h <= 23) congestionMultiplier = 0.4;

    const variance = (Math.random() - 0.5) * 15;
    const congestion = Math.min(100, Math.max(0, baseCongestion * congestionMultiplier * 1.3 + variance));

    hours.push({
      hour: `${h.toString().padStart(2, '0')}:00`,
      congestion: Math.round(congestion),
      delay: Math.round((congestion / 100) * hotspot.averageDelayMinutes * 1.5),
    });
  }

  return hours;
}

export function getHistoricalData(hotspotId: string): HistoricalData | null {
  const hotspot = TRAFFIC_HOTSPOTS.find(h => h.id === hotspotId);
  if (!hotspot) return null;

  return {
    hotspotId,
    weeklyPattern: generateWeeklyPattern(hotspot),
    todayHourly: generateTodayHourly(hotspot),
  };
}

export function getAllHistoricalData(): HistoricalData[] {
  return TRAFFIC_HOTSPOTS.map(hotspot => ({
    hotspotId: hotspot.id,
    weeklyPattern: generateWeeklyPattern(hotspot),
    todayHourly: generateTodayHourly(hotspot),
  }));
}

export interface AlternateRoute {
  id: string;
  name: string;
  distance: number;
  baseTime: number;
  currentDelay: number;
  congestionLevel: 'low' | 'medium' | 'high';
  hotspots: string[];
  recommended: boolean;
  /** Estimated traffic-signal count on this route */
  signals: number;
  /** Data confidence 0-100 (based on live sensor coverage) */
  confidence: number;
}

export function generateAlternateRoutes(
  affectedHotspots: TrafficHotspot[],
  primaryDelay: number
): AlternateRoute[] {
  const routes: AlternateRoute[] = [];

  // Primary route
  const primaryCongestion = affectedHotspots.length > 2 ? 'high' : affectedHotspots.length > 0 ? 'medium' : 'low';
  routes.push({
    id: 'primary',
    name: 'Via Main Road',
    distance: 12 + Math.random() * 5,
    baseTime: 25,
    currentDelay: primaryDelay,
    congestionLevel: primaryCongestion,
    hotspots: affectedHotspots.map(h => h.name),
    recommended: primaryDelay < 15,
    signals: 8 + Math.floor(Math.random() * 6),
    confidence: 85 + Math.floor(Math.random() * 15),
  });

  // Alternate route 1 - Usually longer but less congested
  const alt1Delay = Math.max(0, primaryDelay * 0.6 - 5);
  routes.push({
    id: 'alternate1',
    name: 'Via Outer Ring Road',
    distance: 15 + Math.random() * 5,
    baseTime: 30,
    currentDelay: alt1Delay,
    congestionLevel: alt1Delay > 15 ? 'medium' : 'low',
    hotspots: ['Outer Ring Road (Marathahalli)'],
    recommended: primaryDelay > 20 && alt1Delay < primaryDelay,
    signals: 4 + Math.floor(Math.random() * 4),
    confidence: 70 + Math.floor(Math.random() * 20),
  });

  // Alternate route 2 - Shortest but potentially congested
  const alt2Delay = primaryDelay * 0.8 + Math.random() * 10;
  routes.push({
    id: 'alternate2',
    name: 'Via Inner Roads',
    distance: 10 + Math.random() * 3,
    baseTime: 22,
    currentDelay: alt2Delay,
    congestionLevel: alt2Delay > 20 ? 'high' : alt2Delay > 10 ? 'medium' : 'low',
    hotspots: ['Local junctions', 'Residential areas'],
    recommended: false,
    signals: 12 + Math.floor(Math.random() * 8),
    confidence: 55 + Math.floor(Math.random() * 25),
  });

  // Sort by total time
  routes.sort((a, b) => (a.baseTime + a.currentDelay) - (b.baseTime + b.currentDelay));

  // Mark fastest as recommended if not already set
  if (!routes.some(r => r.recommended)) {
    routes[0].recommended = true;
  }

  return routes;
}
