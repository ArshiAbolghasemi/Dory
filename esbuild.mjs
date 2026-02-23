import esbuild from 'esbuild';

const watch = process.argv.includes('--watch');

const common = {
  bundle: true,
  sourcemap: true,
  minify: false,
  logLevel: 'info',
  platform: 'node',
  target: 'node20',
};

const ctxExtension = await esbuild.context({
  ...common,
  entryPoints: ['src/extension.ts'],
  outfile: 'dist/extension.js',
  external: ['vscode'],
  format: 'cjs',
});

const ctxUi = await esbuild.context({
  ...common,
  entryPoints: ['src/ui/main.ts'],
  outfile: 'dist/ui/main.js',
  platform: 'browser',
  target: 'es2022',
  format: 'iife',
});

if (watch) {
  await Promise.all([ctxExtension.watch(), ctxUi.watch()]);
} else {
  await Promise.all([ctxExtension.rebuild(), ctxUi.rebuild()]);
  await Promise.all([ctxExtension.dispose(), ctxUi.dispose()]);
}
