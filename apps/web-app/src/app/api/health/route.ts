import { handleHealth } from '@seawatts/api/http/health';

export const dynamic = 'force-dynamic';

export function GET() {
  return handleHealth();
}
