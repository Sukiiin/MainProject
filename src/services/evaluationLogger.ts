const STORAGE_KEY = 'route_evaluation_logs';

export interface RouteEvaluationEntry {
  timestamp: string;
  routeId: string;
  currentTravelTime: number;
  currentDelay: number;
  predictedDelay: number | null;
  finalScore: number;
  isSelected: boolean;
}

// In-memory fallback when localStorage is unavailable
const memoryLog: RouteEvaluationEntry[] = [];

let useMemoryFallback = false;

function persist(entries: RouteEvaluationEntry[]): void {
  if (useMemoryFallback) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch {
    useMemoryFallback = true;
  }
}

function load(): RouteEvaluationEntry[] {
  if (useMemoryFallback) return memoryLog;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    useMemoryFallback = true;
    return memoryLog;
  }
}

export function logRouteEvaluation(data: Omit<RouteEvaluationEntry, 'timestamp'>): void {
  // Fire-and-forget — never block the caller
  try {
    const entry: RouteEvaluationEntry = {
      ...data,
      timestamp: new Date().toISOString(),
    };

    if (useMemoryFallback) {
      memoryLog.push(entry);
    } else {
      const entries = load();
      entries.push(entry);
      persist(entries);
    }
  } catch {
    // Silently swallow — logging must never break routing
  }
}

export function getEvaluationLogs(): RouteEvaluationEntry[] {
  return load();
}

export function exportEvaluationCSV(): string {
  const entries = load();
  if (entries.length === 0) return '';

  const headers = [
    'timestamp',
    'routeId',
    'currentTravelTime',
    'currentDelay',
    'predictedDelay',
    'finalScore',
    'isSelected',
  ];

  const rows = entries.map((e) =>
    [
      e.timestamp,
      e.routeId,
      e.currentTravelTime,
      e.currentDelay,
      e.predictedDelay ?? '',
      e.finalScore,
      e.isSelected,
    ].join(','),
  );

  return [headers.join(','), ...rows].join('\n');
}

export function clearEvaluationLogs(): void {
  memoryLog.length = 0;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

// ---------------------------------------------------------------------------
// Console-accessible CSV download
//
// Usage from browser console:
//   window.__downloadEvaluationCSV()
// ---------------------------------------------------------------------------

function downloadEvaluationCSV(): void {
  const csv = exportEvaluationCSV();
  if (!csv) {
    console.warn('[EvaluationLogger] No evaluation data to export.');
    return;
  }

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `route_evaluation_${Date.now()}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  console.log('[EvaluationLogger] CSV downloaded.');
}

(window as unknown as Record<string, unknown>).__downloadEvaluationCSV = downloadEvaluationCSV;

if (typeof window !== "undefined") {
  (window as any).exportEvaluationCSV = exportEvaluationCSV;
}
