import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const output = new URL('../dist/', import.meta.url);
const htmlPath = new URL('index.html', output);
let html = await readFile(htmlPath, 'utf8');

for (const [file, attribute] of [['app.js', 'src'], ['styles.css', 'href']]) {
  const bytes = await readFile(new URL(file, output));
  const version = createHash('sha256').update(bytes).digest('hex').slice(0, 16);
  html = html.replace(`${attribute}="/${file}"`, `${attribute}="/${file}?v=${version}"`);
}
await writeFile(htmlPath, html);
