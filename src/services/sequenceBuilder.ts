interface RouteData {
  distanceMeters: number;
  durationSeconds: number;
  trafficDelaySeconds: number;
  noTrafficDurationSeconds: number;
}

export function buildSequence(route: RouteData): number[][] {
  const congestionRatio =
    route.noTrafficDurationSeconds > 0
      ? route.durationSeconds / route.noTrafficDurationSeconds
      : 1;

  const features = [
    route.distanceMeters,
    route.durationSeconds,
    route.trafficDelaySeconds,
    route.noTrafficDurationSeconds,
    congestionRatio,
  ];

  return Array.from({ length: 5 }, () => [...features]);
}
