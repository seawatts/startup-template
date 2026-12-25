import { plugin } from 'bun';

// Gives code that starts workflows the ids `start()` needs, the way Next's
// Workflow plugin does for the web app: every file with a `'use workflow'`
// or `'use step'` directive is compiled in step mode as it loads. The
// workflows themselves run from the bundle `bun run build` makes
// (`.well-known/workflow/v1/flow.mjs`).
plugin({
  name: 'workflow-transform',
  setup(build) {
    build.onLoad({ filter: /\.(ts|tsx)$/ }, async (args) => {
      const source = await Bun.file(args.path).text();
      if (!/['"]use (step|workflow)['"]/.test(source))
        return {
          contents: source,
          loader: args.path.endsWith('x') ? 'tsx' : 'ts',
        };
      const { applySwcTransform } = await import('@workflow/builders');
      const { code } = await applySwcTransform(
        args.path,
        source,
        'step',
        args.path,
        `${import.meta.dir}/..`,
        `${import.meta.dir}/..`,
      );
      return { contents: code, loader: 'ts' };
    });
  },
});
