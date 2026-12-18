import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
// Include the working copy (including new files), but never Git metadata or ignored files.
const paths = [...new Set(execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { cwd: root, encoding: 'utf8' }).split('\0'))]
  .filter((path) => path && existsSync(new URL(`../${path}`, import.meta.url)))
  .filter((path) => !path.split('/').some((part) => ['.git', 'node_modules', 'dist', 'artifacts', 'test-results', 'playwright-report', '.aws', '.codex', '.agents'].includes(part)))
  .filter((path) => !/(^|\/)\.env($|\.)/.test(path) || /\.example$/.test(path))
  .filter((path) => !/\.(pem|key|p12|pfx|log|tsbuildinfo)$/.test(path) && !/(^|\/)\.npmrc$/.test(path))
  .sort();
for (const path of paths) {
  if (/[\n\r]/.test(path) || path.startsWith('-')) throw new Error('Unsupported filename in source export');
}
mkdirSync(new URL('../artifacts/', import.meta.url), { recursive: true });
execFileSync('tar', ['-czf', 'artifacts/omego-source.tar.gz', '-T', '-'], { cwd: root, input: paths.join('\n') + '\n', env: { ...process.env, COPYFILE_DISABLE: '1' } });
console.log(`Exported ${paths.length} source files to artifacts/omego-source.tar.gz (without Git history, local env, dependencies, or builds).`);
