'use client';

import posthog from 'posthog-js';
import { useEffect } from 'react';
import type { Metric } from 'web-vitals';

// Numbers and ids only: the metric's entries point at page elements.
const report = ({ delta, id, name, navigationType, rating, value }: Metric) =>
  posthog.capture(name, { delta, id, name, navigationType, rating, value });

// How fast the page felt to a real person. Loaded after the page is shown.
export function WebVitals() {
  useEffect(() => {
    void import('web-vitals').then(({ onCLS, onFCP, onINP, onLCP, onTTFB }) => {
      for (const watch of [onCLS, onFCP, onINP, onLCP, onTTFB]) watch(report);
    });
  }, []);

  return null;
}
