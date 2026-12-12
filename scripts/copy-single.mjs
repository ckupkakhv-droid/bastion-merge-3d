import { copyFileSync, statSync } from 'node:fs';
copyFileSync('dist-single/index.html', 'bastion-merge-3d.html');
console.log('Standalone HTML: bastion-merge-3d.html (' + (statSync('bastion-merge-3d.html').size / 1024).toFixed(0) + ' KB)');
