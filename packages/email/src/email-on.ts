type Env = Record<string, string | undefined>;

// The app sends email when it has a Resend key and an address of its own to
// send from. Without them it sends nothing and shows links to copy instead.
// Kept apart from `send.tsx` so asking loads no email package.
export const emailOn = (env: Env = process.env) =>
  Boolean(env.RESEND_API_KEY && env.EMAIL_FROM);
