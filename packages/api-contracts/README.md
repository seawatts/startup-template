# @seawatts/api-contracts

The public API's contract: every operation an API key can call, with its zod input and output schemas, as plain data and as an oRPC contract. It holds no server code, so a client can depend on it alone.

```ts
import { operations } from '@seawatts/api-contracts/operations';
import { operationSchemas } from '@seawatts/api-contracts/contract';
import { describeOperations } from '@seawatts/api-contracts/describe';

operations['links.list'].access; // 'read'
operationSchemas['links.list'].output.parse(answer);
describeOperations(); // JSON Schema for each operation
```

Most callers want `@seawatts/sdk`, which is typed from this package.
