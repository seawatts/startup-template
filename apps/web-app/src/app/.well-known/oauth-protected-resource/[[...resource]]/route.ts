import { handleProtectedResource } from '@seawatts/api/http/oauth';

// RFC 9728: apps look here, or under /api/mcp, to learn how to sign in.
export const GET = (request: Request) => handleProtectedResource(request);
export const OPTIONS = GET;
