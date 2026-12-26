# SeaWatts Web App

This is the main web application for the SeaWatts startup template, built with Next.js 15 and the App Router.

## Features

- **Next.js 15** with App Router
- **React 19** with latest features
- **TypeScript** for type safety
- **Tailwind CSS** for styling
- **shadcn/ui** components
- **oRPC** for type-safe APIs
- **Better Auth** for authentication
- **Postgres** through Drizzle for the database
- **Events and errors** sent to the host as OpenTelemetry log records

## Development

```bash
# Start the development server
bun dev:next

# Or from the web-app directory
cd apps/web-app
bun dev
```

## Deployment

A push to `main` deploys it on seacloud (`docs/agents/hosting.md`).

## Learn More

- [Next.js Documentation](https://nextjs.org/docs)
- [oRPC Documentation](https://orpc.unnoq.com)
- [shadcn/ui Components](https://ui.shadcn.com)
- [Clerk Authentication](https://clerk.com/docs)
