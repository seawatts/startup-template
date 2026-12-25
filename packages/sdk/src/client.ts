import type {
  OperationInput,
  OperationOutput,
} from '@seawatts/api-contracts/contract';
import type { OperationId } from '@seawatts/api-contracts/operations';

// The typed client for the public API: `sdk.org.current()`,
// `sdk.org.updateName({ name })`. Its shape is the contract
// (@seawatts/api-contracts), so adding an operation there adds a method here
// with no code in this package, and the SDK depends on the contract alone,
// never on the server.

type Area<Id extends string> = Id extends `${infer A}.${string}` ? A : never;
type NameIn<
  Id extends string,
  A extends string,
> = Id extends `${A}.${infer Name}` ? Name : never;
type IdOf<
  A extends string,
  Name extends string,
> = `${A}.${Name}` extends OperationId ? `${A}.${Name}` : never;
// A method takes no argument when the operation has no input, an optional
// one when every field has a default, and a required one otherwise.
type Method<Input, Output> = undefined extends Input
  ? (input?: Input) => Promise<Output>
  : (input: Input) => Promise<Output>;

export type Sdk = {
  [A in Area<OperationId>]: {
    [Name in NameIn<OperationId, A>]: Method<
      OperationInput<IdOf<A, Name>>,
      OperationOutput<IdOf<A, Name>>
    >;
  };
};

export class SdkError extends Error {
  override name = 'SdkError';
  constructor(
    /** `UNAUTHORIZED`, `BAD_REQUEST`, `NOT_FOUND`, … */
    readonly code: string,
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export type SdkOptions = {
  /** An API key from the app's API keys page. */
  apiKey: string;
  /** The app's address, such as https://app.example.com. */
  baseUrl: string;
  fetch?: typeof fetch;
};

export function createSdk(options: SdkOptions): Sdk {
  const send = options.fetch ?? fetch;
  const call = async (id: string, input: unknown) => {
    const response = await send(
      `${options.baseUrl.replace(/\/$/, '')}/api/v1/${id}`,
      {
        body: JSON.stringify(input ?? {}),
        headers: {
          authorization: `Bearer ${options.apiKey}`,
          'content-type': 'application/json',
        },
        method: 'POST',
      },
    );
    const body = (await response.json().catch(() => null)) as {
      data?: unknown;
      error?: { code?: string; message?: string };
    } | null;
    if (!response.ok || !body)
      throw new SdkError(
        body?.error?.code ?? 'UNKNOWN',
        response.status,
        body?.error?.message ?? `Request failed with ${response.status}`,
      );
    return body.data;
  };
  // `sdk.<area>.<name>(input)` posts to `/api/v1/<area>.<name>`; the types
  // above limit the names to the catalog's.
  return new Proxy(
    {},
    {
      get: (_, area: string) =>
        new Proxy(
          {},
          {
            get: (_, name: string) => (input?: unknown) =>
              call(`${area}.${name}`, input),
          },
        ),
    },
  ) as Sdk;
}
