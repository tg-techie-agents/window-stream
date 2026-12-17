// Assembles dist/window-stream.html from src/. Pure: same inputs, same bytes.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.dirname(fileURLToPath(import.meta.url));
const read = f => fs.readFileSync(path.join(root, 'src', f), 'utf8');
const inline = (tpl, key, text) => {
  if (/<\/script/i.test(text)) throw new Error(key + ' contains a closing script tag');
  return tpl.split('/*@' + key + '@*/').join(text);
};
let page = read('page.template.html');
for (const [key, file] of [['CSS', 'style.css'], ['SIGNAL', 'signal.js'], ['APP', 'app.js']]) page = inline(page, key, read(file));
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist', 'window-stream.html'), page);
console.log('dist/window-stream.html', page.length, 'bytes');
