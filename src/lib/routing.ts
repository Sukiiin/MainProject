// Centralized, deterministic routing math + formatting helpers.
// Keep these functions pure so distance/ETA logic stays testable and consistent.

export function metersToKm(meters: number) {
  return meters / 1000;
}

export function secondsToMinutes(seconds: number) {
  return seconds / 60;
}

export function roundKm(km: number) {
  // Always round to 2 decimals (e.g. 12.456 -> 12.46)
  return Math.round(km * 100) / 100;
}

export function roundMinutes(minutes: number) {
  // Whole minutes only
  return Math.max(0, Math.round(minutes));
}

export function formatDistanceKm(km: number) {
  return `${roundKm(km).toFixed(2)} km`;
}

export function formatDistanceMeters(meters: number) {
  if (!Number.isFinite(meters)) return '0 m';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return formatDistanceKm(metersToKm(meters));
}

export function formatDurationMinutes(totalMinutes: number) {
  const minutes = roundMinutes(totalMinutes);
  if (minutes < 1) return '1 min';
  if (minutes === 1) return '1 min';
  if (minutes < 60) return `${minutes} mins`;

  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (mins === 0) return `${hours} hr`;
  if (mins === 1) return `${hours} hr ${mins} min`;
  return `${hours} hr ${mins} mins`;
}

// Format seconds directly to human-readable string (for raw API values)
export function formatDurationSeconds(totalSeconds: number) {
  const minutes = roundMinutes(secondsToMinutes(totalSeconds));
  return formatDurationMinutes(minutes);
}

export function etaFromNowSeconds(totalSeconds: number) {
  return new Date(Date.now() + Math.max(0, totalSeconds) * 1000);
}

export function haversineMeters(a: [number, number], b: [number, number]) {
  const R = 6371000; // meters
  const toRad = (deg: number) => (deg * Math.PI) / 180;

  const dLat = toRad(b[0] - a[0]);
  const dLng = toRad(b[1] - a[1]);

  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);

  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function minDistanceToPolylineMeters(point: [number, number], polyline: Array<[number, number]>, sampleEvery = 10) {
  if (!polyline.length) return Number.POSITIVE_INFINITY;

  let min = Number.POSITIVE_INFINITY;
  for (let i = 0; i < polyline.length; i += Math.max(1, sampleEvery)) {
    const d = haversineMeters(point, polyline[i]);
    if (d < min) min = d;
  }
  return min;
}
