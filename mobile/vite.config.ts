import {createHash} from 'node:crypto';
import {readFile, readdir, writeFile} from 'node:fs/promises';
import {join, relative, resolve, sep} from 'node:path';
import {defineConfig, type Plugin} from 'vite';
import vue from '@vitejs/plugin-vue';
import {resolveApiBase} from './api-environment.mjs';

function buildConfiguration(): Plugin {
  return {
    name: 'campusweave-build-configuration',
    configResolved({mode, envDir}) {
      resolveApiBase(mode, envDir);
    },
    async writeBundle({dir}) {
      if (!dir) throw new Error('Offline generation requires a build output directory.');
      const output = resolve(dir);
      const worker = join(output, 'sw.js');
      const template = await readFile(worker, 'utf8');
      const paths = (await readdir(output, {recursive: true, withFileTypes: true}))
        .filter(entry => entry.isFile())
        .map(entry => relative(output, join(entry.parentPath, entry.name)))
        .filter(path => path !== 'sw.js')
        .sort();
      const files = Object.fromEntries(await Promise.all(paths.map(async path => [
        '/' + path.split(sep).map(encodeURIComponent).join('/'),
        'sha256-' + createHash('sha256').update(await readFile(join(output, path))).digest('base64'),
      ])));
      if (!files['/index.html'] || !template.includes('const BUILD = null;')) {
        throw new Error('Cannot generate the offline build manifest.');
      }
      const id = createHash('sha256').update(template).update(JSON.stringify(files)).digest('hex');
      await writeFile(worker, template.replace('const BUILD = null;', () => `const BUILD = ${JSON.stringify({id, files})};`));
    },
  };
}

export default defineConfig({
  plugins: [vue(), buildConfiguration()],
  server: {headers: {'X-CampusWeave-Dev': '1'}},
  preview: {headers: {}},
  build: {rollupOptions: {output: {
    assetFileNames: asset => asset.name === 'chi_sim.traineddata.gz'
      ? 'assets/ocr/chi_sim.traineddata.gz' : 'assets/[name]-[hash][extname]',
  }}},
});
