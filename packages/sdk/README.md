# @seawatts/sdk

A typed client for the public API. Every operation is a method, typed from `@seawatts/api-contracts`.

```ts
import { createSdk } from '@seawatts/sdk/client';

const sdk = createSdk({ apiKey: process.env.API_KEY, baseUrl: 'https://your-app.example' });
const links = await sdk.links.list({});
```

A failed call throws `SdkError` with the API's `code` and `message`.
