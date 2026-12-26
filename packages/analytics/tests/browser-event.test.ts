import { afterEach, expect, test } from 'bun:test';
import {
  browserEventsReady,
  captureBrowserEvent,
  identifyBrowser,
} from '../src/browser-event';

// What a page records before the host's script is there is not lost, and no
// more than the catalog allows leaves it.

const page = globalThis as Record<string, unknown>;
afterEach(() => {
  delete page.window;
  delete page.location;
});

test('events wait for the script, then go with the person first', () => {
  const calls: unknown[][] = [];
  page.window = {};
  page.location = { pathname: '/pricing' };
  captureBrowserEvent('control_clicked', {
    control: 'plan_chosen',
    // @ts-expect-error a property that the catalog doesn't name
    email: 'someone@example.com',
  });
  identifyBrowser('user_1.signature');
  expect(calls).toEqual([]);

  page.window = {
    seacloud: {
      identify: (person: unknown) => calls.push(['identify', person]),
      track: (...event: unknown[]) => calls.push(['track', ...event]),
    },
  };
  browserEventsReady();
  captureBrowserEvent('signed_out');
  expect(calls).toEqual([
    ['identify', 'user_1.signature'],
    [
      'track',
      'control_clicked',
      { control: 'plan_chosen', path: '/pricing', surface: 'web' },
    ],
    ['track', 'signed_out', { path: '/pricing', surface: 'web' }],
  ]);
});
