import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';

// src/env.ts (tsx) and dist/env.js (node) both sit four levels below the repo root
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../');

config({ path: resolve(root, '.env') });
config({ path: resolve(root, '.env.local'), override: true });
