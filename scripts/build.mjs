// Limits rolldown's (Vite 8's native Rust bundler) parallel worker threads to 1.
// On a memory-constrained machine, rolldown's default multi-threaded chunk rendering can fail
// with "memory allocation of N bytes failed" even when there's some free RAM, because several
// worker threads each try to allocate at once. Single-threaded avoids that without needing any
// code change — it's slower, not less correct.
process.env.RAYON_NUM_THREADS = process.env.RAYON_NUM_THREADS || '1';

import { execSync } from 'node:child_process';

execSync('npx tsc -b && npx vite build', { stdio: 'inherit', env: process.env });
