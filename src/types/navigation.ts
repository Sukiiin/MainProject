// Travel mode types
export type TravelMode = 'driving' | 'walking' | 'cycling' | 'transit';

// Route information
export interface RouteInfo {
  id: string;
  name: string;
  distance: number; // in km (rounded for display)
  duration: number; // in minutes (rounded for display)
  distanceMeters?: number; // raw distance from routing API (meters)
  durationSeconds?: number; // raw duration from routing API (seconds)
  travelMode?: TravelMode;
  eta: Date;
  congestionLevel: 'low' | 'medium' | 'high';
  polyline?: [number, number][];
  steps: NavigationStep[];
  trafficDelay: number; // additional minutes due to traffic
  isEstimated?: boolean; // true if ETA is simulated (e.g., transit), not from routing API
}

// Turn-by-turn navigation step
export interface NavigationStep {
  id: string;
  instruction: string;
  distance: number; // in meters
  duration: number; // in seconds
  direction: 'left' | 'right' | 'straight' | 'u-turn' | 'slight-left' | 'slight-right' | 'merge' | 'arrive';
  streetName?: string;
  icon: string;
  laneGuidance?: string; // e.g., "Use left lane", "Stay in middle lane"
  speedLimit?: number; // speed limit for this segment in km/h
}

// Saved location
export interface SavedLocation {
  id: string;
  name: string;
  address: string;
  location: [number, number];
  type: 'home' | 'work' | 'favorite';
  icon: string;
  createdAt: Date;
}

// Search history item
export interface SearchHistoryItem {
  id: string;
  query: string;
  location: [number, number];
  name: string;
  timestamp: Date;
}

// Nearby place
export interface NearbyPlace {
  id: string;
  name: string;
  type: 'fuel' | 'restaurant' | 'hospital' | 'atm' | 'parking';
  location: [number, number];
  distance: number;
  rating?: number;
  isOpen?: boolean;
}

// Navigation state
export interface NavigationState {
  isNavigating: boolean;
  currentStepIndex: number;
  distanceToNextStep: number;
  remainingDistance: number;
  remainingTime: number;
  currentSpeed?: number;
  heading?: number; // compass heading in degrees (0-360)
  speedLimit?: number; // speed limit in km/h
  isOverSpeedLimit?: boolean;
}

// Voice command result
export interface VoiceCommandResult {
  transcript: string;
  confidence: number;
  action: 'navigate' | 'search' | 'set_mode' | 'none';
  payload?: any;
}
