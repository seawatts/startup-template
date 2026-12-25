import { handleAuthorizationServer } from '@seawatts/api/http/oauth';

export const GET = (request: Request) => handleAuthorizationServer(request);
export const OPTIONS = GET;
