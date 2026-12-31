import fs from 'node:fs';
import path from 'node:path';

// Follow the game entry and its local modules so guards cover the UI and the gameplay hooks.
export function readAuditionGameSource(): string {
  const root = path.join(process.cwd(), 'src/components/vocab/arcade');
  const modules = fs.readdirSync(path.join(root, 'audition'))
    .filter(file => /\.tsx?$/.test(file))
    .sort()
    .map(file => path.join('audition', file));
  return ['VocabAuditionGame.tsx', ...modules]
    .map(file => fs.readFileSync(path.join(root, file), 'utf8'))
    .join('\n');
}
