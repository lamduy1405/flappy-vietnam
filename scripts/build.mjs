import { copyFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const files = ['index.html', 'src/styles.css', 'src/game.js', 'src/online.js', 'src/config.js', 'src/vendor/supabase.js'];

for (const file of files) {
  const destination = path.join(projectRoot, 'dist', file);
  await mkdir(path.dirname(destination), { recursive: true });
  await copyFile(path.join(projectRoot, file), destination);
}

console.log('Build complete. Publish the dist/ directory to your static host.');
