import { readFileSync, writeFileSync, mkdirSync, cpSync, existsSync } from 'node:fs';

const directory = existsSync('monitor') ? 'monitor' : '../frontend/monitor';
const assets = {};
for (const file of ['index.html', 'style.css', 'icon.svg', 'app.js', 'plant.js', 'growth.js', 'forest.json', 'lunar.js', 'calendar.js', 'lamp.js']) {
  assets['/' + file] = readFileSync(directory + '/' + file, 'utf8');
}
assets['/lettuce.jpg'] = readFileSync(directory + '/lettuce.jpg', 'base64');
assets['/tower.jpg'] = readFileSync(directory + '/tower.jpg', 'base64');
assets['/index.html'] = assets['/index.html'].replace(
  '可在主機 data/settings.json 查看 operator_code',
  '請向專題管理員取得雲端回報代碼。備註會公開顯示。'
);
mkdirSync('dist/server', {recursive:true});
cpSync('.openai/hosting.json','dist/.openai/hosting.json');
cpSync('drizzle','dist/drizzle',{recursive:true});
writeFileSync('dist/server/index.js',
  'const assets = ' + JSON.stringify(assets) + ';\n' + readFileSync('worker.mjs','utf8'));
