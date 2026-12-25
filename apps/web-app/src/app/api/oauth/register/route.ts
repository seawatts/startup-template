import { handleRegister } from '@seawatts/api/http/oauth';

export const POST = (request: Request) => handleRegister(request);
// Browser-based apps ask first (CORS).
export const OPTIONS = POST;
