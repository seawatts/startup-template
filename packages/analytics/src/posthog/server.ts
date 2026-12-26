import { PostHog } from 'posthog-node';

import { env } from '../env';

class PostHogServer {
  private static instance: PostHog | null = null;

  private constructor() {}

  public static getInstance(): PostHog {
    if (!PostHogServer.instance) {
      // Callers check first: without a key there is nothing to send to.
      if (!env.POSTHOG_KEY) throw new Error('POSTHOG_KEY is not set');
      PostHogServer.instance = new PostHog(env.POSTHOG_KEY, {
        flushAt: 1,
        flushInterval: 0,
        host: env.POSTHOG_HOST,
      });
    }
    return PostHogServer.instance;
  }
}

export const posthog = PostHogServer.getInstance();
