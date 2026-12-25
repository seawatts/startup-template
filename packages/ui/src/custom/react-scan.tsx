'use client';

import { useEffect } from 'react';

const isDevelopment = process.env.NODE_ENV === 'development';

export function ReactScan(): null {
  useEffect(() => {
    const enabled =
      new URLSearchParams(window.location.search).get('react-scan') === 'true';
    if (enabled && isDevelopment) {
      import('react-scan').then(({ scan }) => {
        scan({
          enabled,
        });
      });
    }
  }, []);

  return null;
}
