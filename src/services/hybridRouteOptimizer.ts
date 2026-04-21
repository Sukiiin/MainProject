/**
 * Hybrid Route Optimization Layer
 *
 * Pure service-layer module — no UI imports, no side effects.
 * Evaluates TomTom route alternatives and selects the best one based on:
 *   - Travel time
 *   - Congestion severity
 *   - Route distance
 *
 * All scoring logic lives here. UI components are never modified.
 */

import { ROUTE_WEIGHTS } from '@/config/routeWeights';
import type { TomTomRoute } from '@/hooks/useTomTomRouting';
import { logRouteEvaluation } from '@/services/evaluationLogger';
import { getPredictedTraffic } from '@/services/predictionService';
import { buildSequence } from '@/services/sequenceBuilder';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface RouteScoreResult {
    bestRoute: TomTomRoute | null;
    bestIndex: number;
    scores: number[];
}

// ---------------------------------------------------------------------------
// Optimizer toggle (set VITE_ENABLE_ROUTE_OPTIMIZER=false to bypass)
// ---------------------------------------------------------------------------

const OPTIMIZER_ENABLED =
    import.meta.env.VITE_ENABLE_ROUTE_OPTIMIZER !== 'false';

// ---------------------------------------------------------------------------
// Prediction toggle (set VITE_DISABLE_PREDICTION=true to use baseline scoring)
// Default: prediction enabled
// ---------------------------------------------------------------------------

const PREDICTION_DISABLED =
    import.meta.env.VITE_DISABLE_PREDICTION === 'true';

// ---------------------------------------------------------------------------
// calculateCongestionRatio
//
// Measures how much traffic is slowing down this route relative to free flow.
//   0.0 → free flow
//   0.5 → moderate congestion (50% slower than free flow)
//   1.0 → heavy congestion (2× the free-flow travel time)
//   3.0 → maximum clamped value
// ---------------------------------------------------------------------------

export function calculateCongestionRatio(route: TomTomRoute): number {
    // Safely extract values — the edge function maps TomTom summary to flat fields,
    // but we guard with ?? 0 in case any field is missing / undefined.
    const delay = (route.trafficDelaySeconds ?? 0);
    const freeFlow = (route.noTrafficDurationSeconds ?? 0);

    // Prevent division by zero / NaN
    if (freeFlow <= 0) return 0;

    const ratio = delay / freeFlow;

    // Clamp to [0, 3] — prevents extreme outliers from dominating the score
    if (ratio < 0) return 0;
    if (ratio > 3) return 3;
    return ratio;
}

// ---------------------------------------------------------------------------
// scoreRoute
//
// Lower score = better route.
// Formula:
//   score = travelTime
//           + (congestionRatio × congestionPenalty)
//           + (distance        × distancePenalty)
// ---------------------------------------------------------------------------

export function scoreRoute(route: TomTomRoute): number {
    const travelTime = route.durationSeconds ?? 0;
    const distance = route.distanceMeters ?? 0;

    const congestionRatio = calculateCongestionRatio(route);

    return (
        travelTime +
        congestionRatio * ROUTE_WEIGHTS.congestionPenalty +
        distance * ROUTE_WEIGHTS.distancePenalty
    );
}

// ---------------------------------------------------------------------------
// Prediction-enhanced scoring weights
// ---------------------------------------------------------------------------

const PREDICTION_WEIGHTS = {
    w1_currentTraffic: 0.3,
    w2_predictedTraffic: 0.45,
    w3_distance: 0.25,
} as const;

// ---------------------------------------------------------------------------
// scoreRouteWithPrediction
//
// Lower score = better route.
// Uses predicted traffic when available, otherwise falls back to scoreRoute.
// ---------------------------------------------------------------------------

export function scoreRouteWithPrediction(
    route: TomTomRoute,
    predictedTraffic: number | null,
    normFactors?: { maxTraffic: number; maxPredicted: number; maxDistance: number },
): number {
    if (predictedTraffic === null) {
        if (import.meta.env.DEV) {
            console.warn('[HybridOptimizer] Prediction unavailable, using fallback scoring');
        }
        return scoreRoute(route);
    }

    const currentTraffic = route.durationSeconds ?? 0;
    const distance = route.distanceMeters ?? 0;

    // Normalize to [0, 1] if normalization factors are provided (prevents magnitude bias)
    const normCurrent = normFactors && normFactors.maxTraffic > 0
        ? currentTraffic / normFactors.maxTraffic : currentTraffic;
    const normPredicted = normFactors && normFactors.maxPredicted > 0
        ? predictedTraffic / normFactors.maxPredicted : predictedTraffic;
    const normDistance = normFactors && normFactors.maxDistance > 0
        ? distance / normFactors.maxDistance : distance;

    return (
        PREDICTION_WEIGHTS.w1_currentTraffic * normCurrent +
        PREDICTION_WEIGHTS.w2_predictedTraffic * normPredicted +
        PREDICTION_WEIGHTS.w3_distance * normDistance
    );
}

// ---------------------------------------------------------------------------
// selectBestRoute
//
// Scores all routes and returns structured results.
// Also handles edge cases (empty array, single route) before scoring.
// Now async — fetches predicted traffic for each route when available.
// Falls back to existing scoring if prediction fails.
// ---------------------------------------------------------------------------

export async function selectBestRoute(routes: TomTomRoute[]): Promise<RouteScoreResult> {
    // ── Edge case: no routes ────────────────────────────────────────────────
    if (routes.length === 0) {
        return { bestRoute: null, bestIndex: -1, scores: [] };
    }

    // ── Edge case: single route — skip scoring overhead ──────────────────────
    if (routes.length === 1) {
        if (import.meta.env.DEV) {
            console.log('[HybridOptimizer] Single route received — skipping scoring');
        }
        return { bestRoute: routes[0], bestIndex: 0, scores: [] };
    }

    // ── Optimizer disabled via env flag ──────────────────────────────────────
    if (!OPTIMIZER_ENABLED) {
        if (import.meta.env.DEV) {
            console.log('[HybridOptimizer] Optimizer disabled (VITE_ENABLE_ROUTE_OPTIMIZER=false)');
        }
        return { bestRoute: routes[0], bestIndex: 0, scores: [] };
    }

    // ── Score all routes ─────────────────────────────────────────────────────
    if (import.meta.env.DEV) {
        console.log(`[HybridOptimizer] Scoring ${routes.length} route alternatives`);
    }

    // ── Fetch predictions for all routes in parallel ───────────────────────
    // Wrapped in top-level try-catch: if anything unexpected happens the
    // entire prediction layer is skipped and existing scoring takes over.
    // When PREDICTION_DISABLED is true, skip predictions entirely (baseline mode).
    let predictions: (number | null)[];
    if (PREDICTION_DISABLED) {
        if (import.meta.env.DEV) {
            console.log('[HybridOptimizer] Prediction disabled (VITE_DISABLE_PREDICTION=true), using baseline scoring');
        }
        predictions = routes.map(() => null);
    } else {
        try {
            predictions = await Promise.all(
                routes.map(async (route) => {
                    try {
                        const sequence = buildSequence(route);
                        return await getPredictedTraffic(sequence);
                    } catch {
                        return null;
                    }
                }),
            );
        } catch (err) {
            if (import.meta.env.DEV) {
                console.warn('[HybridOptimizer] Prediction fetch failed entirely, falling back to existing scoring', err);
            }
            predictions = routes.map(() => null);
        }
    }

    // ── Compute normalization factors across the batch ─────────────────────
    const maxTraffic = Math.max(...routes.map(r => r.durationSeconds ?? 0), 1);
    const validPredictions = predictions.filter((p): p is number => p !== null);
    const maxPredicted = validPredictions.length > 0
        ? Math.max(...validPredictions, 1) : 1;
    const maxDistance = Math.max(...routes.map(r => r.distanceMeters ?? 0), 1);
    const normFactors = { maxTraffic, maxPredicted, maxDistance };

    const scores: number[] = routes.map((route, idx) => {
        const predicted = predictions[idx];
        const score = scoreRouteWithPrediction(route, predicted, normFactors);
        const congestionRatio = calculateCongestionRatio(route);

        if (import.meta.env.DEV) {
            console.log(
                `[HybridOptimizer] Route ${idx}` +
                ` | travelTime=${route.durationSeconds ?? 0}s` +
                ` | delay=${route.trafficDelaySeconds ?? 0}s` +
                ` | congestion=${congestionRatio.toFixed(3)}` +
                ` | distance=${route.distanceMeters ?? 0}m` +
                ` | predicted=${predicted !== null ? predicted.toFixed(2) : 'N/A'}` +
                ` | score=${score.toFixed(4)}`
            );
        }

        return score;
    });

    // ── Find best (lowest score) ─────────────────────────────────────────────
    let bestIndex = 0;
    let bestScore = scores[0];

    for (let i = 1; i < scores.length; i++) {
        if (scores[i] < bestScore) {
            bestScore = scores[i];
            bestIndex = i;
        }
    }

    if (import.meta.env.DEV) {
        console.log(
            `[HybridOptimizer] Best route index=${bestIndex} score=${bestScore.toFixed(2)}`
        );
    }

    // ── Log evaluation data for each route ──────────────────────────────────
    try {
        routes.forEach((route, idx) => {
            logRouteEvaluation({
                routeId: route.id ?? `route-${idx}`,
                currentTravelTime: route.durationSeconds ?? 0,
                currentDelay: route.trafficDelaySeconds ?? 0,
                predictedDelay: predictions[idx],
                finalScore: scores[idx],
                isSelected: idx === bestIndex,
            });
        });
    } catch {
        // Logging must never break routing
    }

    return { bestRoute: routes[bestIndex], bestIndex, scores };
}
