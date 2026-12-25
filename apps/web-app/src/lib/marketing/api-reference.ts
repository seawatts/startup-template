import { createServerFn } from '@tanstack/react-start';

type Property = {
  type?: string;
  enum?: string[];
  default?: unknown;
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
};

// "number, 1 to 100, default 50": a field's rules in words.
function describeProperty(property: Property) {
  const parts = [
    property.enum
      ? property.enum.map((value) => `"${value}"`).join(' or ')
      : (property.type ?? 'value'),
  ];
  const low = property.minimum ?? property.minLength;
  const high = property.maximum ?? property.maxLength;
  if (low !== undefined && high !== undefined) parts.push(`${low} to ${high}`);
  if (property.default !== undefined)
    parts.push(`default ${JSON.stringify(property.default)}`);
  return parts.join(', ');
}

const example = (
  id: string,
  properties: Record<string, Property>,
  required: string[],
) => {
  const body = Object.fromEntries(
    required.map((name) => [
      name,
      properties[name]?.type === 'number' ? 1 : 'value',
    ]),
  );
  const lines = [
    `curl -X POST https://your-app.example.com/api/v1/${id} \\`,
    `  -H "Authorization: Bearer $SEAWATTS_API_KEY"`,
  ];
  if (required.length)
    lines.push(
      `${lines.pop()} \\`,
      `  -H "Content-Type: application/json" \\`,
      `  -d '${JSON.stringify(body)}'`,
    );
  return lines.join('\n');
};

/**
 * The operation catalog as the reference page shows it. It runs when the
 * page is built, so the browser never loads the catalog's schemas; opening
 * the page from a link inside the site asks the server for it.
 */
export const readApiReference = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { describeOperations } = await import(
      '@seawatts/api-contracts/describe'
    );
    return describeOperations().map((operation) => {
      const properties = (operation.inputSchema.properties ?? {}) as Record<
        string,
        Property
      >;
      const required = (operation.inputSchema.required ?? []) as string[];
      return {
        access: operation.access,
        description: operation.description,
        example: example(operation.id, properties, required),
        fields: Object.entries(properties).map(([name, property]) => ({
          name,
          required: required.includes(name),
          rules: describeProperty(property),
        })),
        id: operation.id,
        title: operation.title,
      };
    });
  },
);
