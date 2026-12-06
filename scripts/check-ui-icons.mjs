import { readdir, readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';

const uiFiles = new Set(['.ts', '.tsx', '.js', '.jsx', '.html', '.css', '.svg', '.json']);
const sparkle = /\b(?:sparkles?|(?:Lucide|Icon)Sparkles|SparklesIcon)\b|[✨✦✧]|\b(?:Stars|StarsIcon|LucideStars)\b[^;]*?from\s*['"]lucide-react['"]/i;

async function check(path) {
  if (!uiFiles.has(extname(path))) return;
  if (sparkle.test(await readFile(path, 'utf8'))) {
    console.error(`Verwijder het sprankelicoon uit ${path}`);
    process.exitCode = 1;
  }
}

async function scan(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) await scan(path);
    else await check(path);
  }
}

await Promise.all([scan('src'), scan('public'), check('index.html'), check('404.html')]);
