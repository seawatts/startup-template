import { existsSync, readFileSync } from 'node:fs'; // next.config.ts also loads on Node
import { dirname, join, relative } from 'node:path';

/** Where `name` is installed for a file in `from`, as Node looks for it. */
function installed(name: string, from: string): string {
  for (let folder = from; ; folder = dirname(folder)) {
    const found = join(folder, 'node_modules', name);
    if (existsSync(join(found, 'package.json'))) return found;
    if (folder === dirname(folder))
      throw new Error(`${name} is not installed for ${from}`);
  }
}

/**
 * The files of a package and of everything it depends on, as globs for
 * `outputFileTracingIncludes`. For a package that is loaded by a name in a
 * variable, which file tracing cannot see.
 */
export function tracedPackage(name: string, app: string): string[] {
  const folders = new Set<string>();
  const visit = (wanted: string, from: string) => {
    const folder = installed(wanted, from);
    if (folders.has(folder)) return;
    folders.add(folder);
    const { dependencies = {} } = JSON.parse(
      readFileSync(join(folder, 'package.json'), 'utf8'),
    ) as { dependencies?: Record<string, string> };
    for (const dependency of Object.keys(dependencies))
      visit(dependency, folder);
  };
  visit(name, app);
  return [...folders].map(
    (folder) => `${relative(app, folder)}/**/*.{js,cjs,mjs,json,sql}`,
  );
}
