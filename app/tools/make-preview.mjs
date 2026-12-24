/**
 * Builds dist/preview: a page that shows the app in a phone frame and needs no server, to show
 * people how it looks and works. Any web host can serve the folder. Run: npm run preview
 */
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..'), out = join(root, 'dist/preview'), tmp = mkdtempSync(join(tmpdir(), 'preview-'));
execFileSync('npx', ['expo', 'export', '--platform', 'web', '--output-dir', tmp], { cwd: root, stdio: 'inherit', env: { ...process.env, EXPO_PUBLIC_PREVIEW: '1', CI: '1' } });
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'app/js'), { recursive: true });
mkdirSync(join(out, 'app/fonts'));

// Short names, and paths that work from any folder.
const scripts = readdirSync(join(tmp, '_expo/static/js/web')).filter((f) => f.endsWith('.js'));
const names = new Map();
for (const f of scripts) { const base = f.replace(/-[0-9a-f]{32}\.js$/, '').replace(/^[_+]+/, ''); names.set(f, [...names.values()].includes(`${base}.js`) ? `${base}-2.js` : `${base}.js`); }
const fonts = readdirSync(tmp, { recursive: true }).filter((f) => f.endsWith('.ttf'));
const moved = [...[...names].map(([from, to]) => [`/_expo/static/js/web/${from}`, `js/${to}`]), ...fonts.map((f) => [`/${f}`, `fonts/${f.match(/Inter_\w+/)[0]}.ttf`])];
const inScript = (text) => moved.reduce((s, [from, to]) => s.replaceAll(`"${from}"`, `(self.previewRoot+"${to}")`), text);
const inPage = (text) => moved.reduce((s, [from, to]) => s.replaceAll(from, to), text);
for (const [from, to] of names) writeFileSync(join(out, 'app/js', to), inScript(readFileSync(join(tmp, '_expo/static/js/web', from), 'utf8')));
for (const f of fonts) cpSync(join(tmp, f), join(out, 'app/fonts', `${f.match(/Inter_\w+/)[0]}.ttf`));

const start = `<script>
// The app's own addresses start at "/", wherever this folder is.
{ self.previewRoot = new URL('.', location.href).href;
  const base = document.createElement('base'); base.href = previewRoot; document.head.prepend(base);
  for (const name of ['pushState', 'replaceState']) { const real = history[name].bind(history); history[name] = (s, t, url) => { try { real(s, t, url); } catch { real(s, t); } }; }
  history.replaceState(null, '', '/');
  Object.defineProperty(navigator, 'onLine', { get: () => !self.previewOffline }); }
</script>`;
writeFileSync(join(out, 'app/index.html'), inPage(readFileSync(join(tmp, 'index.html'), 'utf8')).replace(/<link rel="icon"[^>]*>/, '').replace('<head>', `<head>\n    ${start}`));
cpSync(join(root, 'tools/preview.html'), join(out, 'index.html'));
rmSync(tmp, { recursive: true, force: true });
console.log(`Ready: ${out}`);
