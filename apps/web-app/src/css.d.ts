// Stylesheets are imported for their side effects (`import '…/globals.css'`).
// Next.js declares them in the generated next-env.d.ts, which is gitignored
// and missing on a fresh checkout; TypeScript 7 reports unresolved side-effect
// imports, so declare them here too.
declare module '*.css';
