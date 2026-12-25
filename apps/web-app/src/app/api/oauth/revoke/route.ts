import { handleRevoke } from '@seawatts/api/http/oauth';
import { after } from 'next/server';

export const POST = (request: Request) =>
  handleRevoke(request, { later: after });
// Browser-based apps ask first (CORS).
export const OPTIONS = POST;
