export interface TrafficHotspot {
  id: string;
  name: string;
  location: [number, number];
  baseCongetion: 'low' | 'medium' | 'high';
  peakHours: number[];
  description: string;
  averageDelayMinutes: number;
  knownIssues: string[];
}

export interface TrafficPattern {
  hour: number;
  congestionMultiplier: number;
  description: string;
}

export const BANGALORE_CENTER: [number, number] = [12.9716, 77.5946];

export const TRAFFIC_HOTSPOTS: TrafficHotspot[] = [
  {
    id: 'silk-board',
    name: 'Silk Board Junction',
    location: [12.9172, 77.6227],
    baseCongetion: 'high',
    peakHours: [8, 9, 10, 17, 18, 19, 20],
    description: 'One of the busiest junctions in Bangalore, connecting Hosur Road with Outer Ring Road.',
    averageDelayMinutes: 25,
    knownIssues: [
      'Multiple signal points causing bottleneck',
      'Heavy ITPL traffic merging',
      'Metro construction ongoing',
      'Limited flyover capacity'
    ]
  },
  {
    id: 'outer-ring-road',
    name: 'Outer Ring Road (Marathahalli)',
    location: [12.9591, 77.6971],
    baseCongetion: 'high',
    peakHours: [8, 9, 10, 18, 19, 20],
    description: 'The IT corridor connecting major tech parks, extremely congested during office hours.',
    averageDelayMinutes: 20,
    knownIssues: [
      'High density of tech companies',
      'Inadequate road width for traffic volume',
      'Frequent breakdowns on flyovers'
    ]
  },
  {
    id: 'mg-road',
    name: 'MG Road',
    location: [12.9758, 77.6068],
    baseCongetion: 'medium',
    peakHours: [10, 11, 17, 18, 19, 20, 21],
    description: 'Central business district with shopping complexes and metro connectivity.',
    averageDelayMinutes: 12,
    knownIssues: [
      'Commercial area with high footfall',
      'Parking congestion',
      'Event-related traffic spikes'
    ]
  },
  {
    id: 'hebbal',
    name: 'Hebbal Flyover',
    location: [13.0358, 77.5970],
    baseCongetion: 'high',
    peakHours: [7, 8, 9, 17, 18, 19],
    description: 'Major interchange connecting airport road with city, notorious for bottlenecks.',
    averageDelayMinutes: 18,
    knownIssues: [
      'Airport traffic convergence',
      'Multiple merging points',
      'Underpass capacity issues'
    ]
  },
  {
    id: 'electronic-city',
    name: 'Electronic City',
    location: [12.8399, 77.6770],
    baseCongetion: 'medium',
    peakHours: [8, 9, 10, 17, 18, 19],
    description: 'Major IT hub in South Bangalore with concentrated office traffic.',
    averageDelayMinutes: 15,
    knownIssues: [
      'Limited entry/exit points',
      'Toll plaza congestion',
      'Peak hour saturation'
    ]
  },
  {
    id: 'koramangala',
    name: 'Koramangala',
    location: [12.9352, 77.6245],
    baseCongetion: 'medium',
    peakHours: [11, 12, 18, 19, 20, 21],
    description: 'Startup hub with restaurants and nightlife, busy during evenings.',
    averageDelayMinutes: 10,
    knownIssues: [
      'Narrow internal roads',
      'High restaurant/pub traffic',
      'Delivery vehicle congestion'
    ]
  },
  {
    id: 'kr-puram',
    name: 'KR Puram',
    location: [13.0012, 77.6969],
    baseCongetion: 'high',
    peakHours: [7, 8, 9, 18, 19, 20],
    description: 'Railway junction area with heavy commuter traffic from outskirts.',
    averageDelayMinutes: 22,
    knownIssues: [
      'Railway crossing delays',
      'Whitefield traffic convergence',
      'Inadequate signal timing'
    ]
  },
  {
    id: 'jayanagar',
    name: 'Jayanagar 4th Block',
    location: [12.9259, 77.5833],
    baseCongetion: 'low',
    peakHours: [10, 11, 17, 18],
    description: 'Residential-commercial area with moderate traffic.',
    averageDelayMinutes: 5,
    knownIssues: [
      'Weekend shopping crowd',
      'School zone during mornings'
    ]
  },
  {
    id: 'whitefield',
    name: 'Whitefield',
    location: [12.9698, 77.7499],
    baseCongetion: 'high',
    peakHours: [8, 9, 10, 17, 18, 19, 20],
    description: 'IT hub with major tech parks and residential areas.',
    averageDelayMinutes: 20,
    knownIssues: [
      'Single-road bottleneck',
      'ITPL gate congestion',
      'Construction activity'
    ]
  },
  {
    id: 'indiranagar',
    name: 'Indiranagar 100ft Road',
    location: [12.9784, 77.6408],
    baseCongetion: 'medium',
    peakHours: [11, 12, 18, 19, 20, 21, 22],
    description: 'Popular commercial and nightlife area.',
    averageDelayMinutes: 8,
    knownIssues: [
      'Double parking issues',
      'Weekend crowd surge',
      'Narrow connecting roads'
    ]
  }
];

export const HOURLY_PATTERNS: TrafficPattern[] = [
  { hour: 0, congestionMultiplier: 0.2, description: 'Very light traffic' },
  { hour: 1, congestionMultiplier: 0.1, description: 'Minimal traffic' },
  { hour: 2, congestionMultiplier: 0.1, description: 'Minimal traffic' },
  { hour: 3, congestionMultiplier: 0.1, description: 'Minimal traffic' },
  { hour: 4, congestionMultiplier: 0.15, description: 'Early morning, very light' },
  { hour: 5, congestionMultiplier: 0.2, description: 'Dawn traffic beginning' },
  { hour: 6, congestionMultiplier: 0.4, description: 'Morning traffic building up' },
  { hour: 7, congestionMultiplier: 0.7, description: 'Rush hour beginning' },
  { hour: 8, congestionMultiplier: 0.95, description: 'Peak morning rush' },
  { hour: 9, congestionMultiplier: 1.0, description: 'Maximum morning congestion' },
  { hour: 10, congestionMultiplier: 0.8, description: 'Rush hour tapering' },
  { hour: 11, congestionMultiplier: 0.5, description: 'Mid-morning moderate' },
  { hour: 12, congestionMultiplier: 0.45, description: 'Lunch time, moderate' },
  { hour: 13, congestionMultiplier: 0.4, description: 'Afternoon lull' },
  { hour: 14, congestionMultiplier: 0.4, description: 'Afternoon lull' },
  { hour: 15, congestionMultiplier: 0.45, description: 'Afternoon pickup' },
  { hour: 16, congestionMultiplier: 0.55, description: 'Pre-evening traffic' },
  { hour: 17, congestionMultiplier: 0.85, description: 'Evening rush beginning' },
  { hour: 18, congestionMultiplier: 1.0, description: 'Peak evening congestion' },
  { hour: 19, congestionMultiplier: 0.95, description: 'Heavy evening traffic' },
  { hour: 20, congestionMultiplier: 0.7, description: 'Evening rush tapering' },
  { hour: 21, congestionMultiplier: 0.5, description: 'Night traffic moderate' },
  { hour: 22, congestionMultiplier: 0.35, description: 'Late night, lighter' },
  { hour: 23, congestionMultiplier: 0.25, description: 'Late night traffic' },
];

export function getCurrentCongestionLevel(hotspot: TrafficHotspot): 'low' | 'medium' | 'high' {
  const currentHour = new Date().getHours();
  const isPeakHour = hotspot.peakHours.includes(currentHour);
  const pattern = HOURLY_PATTERNS[currentHour];
  
  if (hotspot.baseCongetion === 'high') {
    if (isPeakHour) return 'high';
    return pattern.congestionMultiplier > 0.6 ? 'high' : 'medium';
  }
  
  if (hotspot.baseCongetion === 'medium') {
    if (isPeakHour && pattern.congestionMultiplier > 0.8) return 'high';
    if (pattern.congestionMultiplier > 0.5) return 'medium';
    return 'low';
  }
  
  // Low base congestion
  if (isPeakHour) return 'medium';
  return 'low';
}

export function getDelayEstimate(hotspot: TrafficHotspot): number {
  const currentHour = new Date().getHours();
  const pattern = HOURLY_PATTERNS[currentHour];
  return Math.round(hotspot.averageDelayMinutes * pattern.congestionMultiplier);
}

export function getTrafficAdvice(congestionLevel: 'low' | 'medium' | 'high', hotspotName: string): string {
  const currentHour = new Date().getHours();
  const pattern = HOURLY_PATTERNS[currentHour];
  
  const adviceMap = {
    low: `Traffic at ${hotspotName} is currently smooth. This is a good time to travel through this area.`,
    medium: `Moderate congestion at ${hotspotName}. Expect some delays but manageable. ${pattern.description}.`,
    high: `Heavy traffic at ${hotspotName}. Consider alternate routes or waiting 30-45 minutes for conditions to improve.`
  };
  
  return adviceMap[congestionLevel];
}
