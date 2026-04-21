/**
 * Scoring weights for the Hybrid Route Optimization Layer.
 *
 * Tune these values here without touching optimizer logic:
 *  - congestionPenalty: additional score (in seconds) per unit of congestion ratio
 *  - distancePenalty:   additional score per meter traveled (penalises long detours)
 */
export const ROUTE_WEIGHTS = {
    congestionPenalty: 500,   // seconds per unit congestion ratio
    distancePenalty: 0.002, // score points per meter
} as const;
