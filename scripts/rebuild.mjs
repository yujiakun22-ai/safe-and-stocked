import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST_DIR = path.join(ROOT, 'dist');
const DEPLOY_DIR = path.join(ROOT, 'deploy');
const TARBALL = path.join(DEPLOY_DIR, 'safe-and-stocked-release.tar.gz');

const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';

function run(cmd, args, cwd = ROOT) {
  console.log(`> ${cmd} ${args.join(' ')}`);
  if (process.platform === 'win32' && cmd.endsWith('.cmd')) {
    execFileSync('cmd.exe', ['/d', '/s', '/c', `${cmd} ${args.join(' ')}`], {
      cwd,
      stdio: 'inherit',
    });
    return;
  }
  execFileSync(cmd, args, {
    cwd,
    stdio: 'inherit',
  });
}

console.log('[1/4] Cleaning previous dist/ and release tarball...');
rmSync(DIST_DIR, { recursive: true, force: true });
rmSync(TARBALL, { force: true });
mkdirSync(DEPLOY_DIR, { recursive: true });

console.log('[2/4] Running TypeScript typecheck & clean Vite production build...');
run(npmCmd, ['run', 'build']);

if (!existsSync(path.join(DIST_DIR, 'index.html'))) {
  throw new Error('Build succeeded but dist/index.html was not generated.');
}

console.log('[3/4] Adding SPA 404.html fallback...');
copyFileSync(path.join(DIST_DIR, 'index.html'), path.join(DIST_DIR, '404.html'));

console.log('[4/4] Packaging deploy/safe-and-stocked-release.tar.gz...');
run('tar', ['-czf', TARBALL, '-C', DIST_DIR, '.']);

const sizeBytes = statSync(TARBALL).size;
const sha256 = createHash('sha256').update(readFileSync(TARBALL)).digest('hex');

console.log(`\nREBUILD_OK: ${path.relative(ROOT, TARBALL)}`);
console.log(`  Size   : ${(sizeBytes / 1024).toFixed(1)} KB (${sizeBytes} bytes)`);
console.log(`  SHA256 : ${sha256}`);
