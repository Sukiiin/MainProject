import { useEffect, useRef, useState } from 'react';

/**
 * Smoothly animate a number from its previous value to a new target.
 * Uses requestAnimationFrame with ease-out easing.
 *
 * @param target - The target number to animate towards
 * @param duration - Animation duration in ms (default 600)
 * @returns The current animated value (integer)
 */
export function useCountUp(target: number, duration = 600): number {
    const [current, setCurrent] = useState(target);
    const prevTarget = useRef(target);
    const rafId = useRef<number>(0);

    useEffect(() => {
        const from = prevTarget.current;
        const to = target;
        prevTarget.current = target;

        if (from === to) return;

        const start = performance.now();

        const tick = (now: number) => {
            const elapsed = now - start;
            const progress = Math.min(elapsed / duration, 1);

            // Ease-out cubic
            const eased = 1 - Math.pow(1 - progress, 3);
            const value = Math.round(from + (to - from) * eased);

            setCurrent(value);

            if (progress < 1) {
                rafId.current = requestAnimationFrame(tick);
            }
        };

        rafId.current = requestAnimationFrame(tick);

        return () => {
            if (rafId.current) cancelAnimationFrame(rafId.current);
        };
    }, [target, duration]);

    return current;
}
