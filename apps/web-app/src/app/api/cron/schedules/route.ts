import { handleCronSchedules } from '@seawatts/api/http/cron-schedules';

// The schedule reconciliation; seacloud calls it (apps/web-app/vercel.json).
export const GET = (request: Request) => handleCronSchedules(request);
