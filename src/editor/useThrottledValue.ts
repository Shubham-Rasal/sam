import { useState, useEffect, useRef } from 'react';

/**
 * Returns a throttled value that updates at most every `intervalMs` milliseconds.
 * Useful for passing to components that don't need high-frequency updates (e.g. AgentChat).
 */
export function useThrottledValue<T>(value: T, intervalMs: number): T {
  const [throttled, setThrottled] = useState(value);
  const lastUpdateRef = useRef(0);
  const timeoutRef = useRef<ReturnType<typeof setTimeout>>();
  const valueRef = useRef(value);
  valueRef.current = value;

  useEffect(() => {
    const now = Date.now();
    if (now - lastUpdateRef.current >= intervalMs) {
      lastUpdateRef.current = now;
      setThrottled(valueRef.current);
      return;
    }

    const remaining = intervalMs - (now - lastUpdateRef.current);
    timeoutRef.current = setTimeout(() => {
      lastUpdateRef.current = Date.now();
      setThrottled(valueRef.current);
    }, remaining);

    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, [value, intervalMs]);

  return throttled;
}
