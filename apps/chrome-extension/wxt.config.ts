import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'wxt';

// The extension is one more app that connects with OAuth (docs/agents/
// interfaces.md, "Signing in from an AI app"): it signs in through the web
// app's consent page and calls the public API with the token, like the SDK.
// WXT_APP_URL is the web app it talks to, fixed at build time.
const appUrl = process.env.WXT_APP_URL ?? 'http://localhost:3000';

export default defineConfig({
  manifest: {
    action: { default_title: 'Make a short link' },
    description: 'Make a short link from the page you are on.',
    host_permissions: [`${new URL(appUrl).origin}/*`],
    icons: { 128: 'icon.png' },
    name: 'Seawatts',
    // activeTab: the open page's address, only when the popup is opened.
    // identity: the sign-in window. storage: the tokens.
    permissions: ['activeTab', 'identity', 'storage'],
  },
  modules: ['@wxt-dev/module-react'],
  // Workspace packages (@seawatts/ui) are compiled here too: React's
  // automatic JSX for them, whatever their own tsconfig says.
  vite: () => ({ esbuild: { jsx: 'automatic' }, plugins: [tailwindcss()] }),
});
