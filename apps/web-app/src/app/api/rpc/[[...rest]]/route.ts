import { handleRpc } from '@seawatts/api/http/rpc';

// The signed-in app's API (packages/api http/rpc.ts).
const handler = (request: Request) => handleRpc(request);

export { handler as GET, handler as POST };
