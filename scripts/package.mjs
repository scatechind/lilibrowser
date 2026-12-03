import {packager} from '@electron/packager';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import checksums from 'electron/checksums.json' with {type: 'json'};

const project = fileURLToPath(new URL('../', import.meta.url));
const iconExtension = {darwin: 'icns', win32: 'ico'}[process.platform];

await packager({
  dir: project,
  name: 'Lilibrowser',
  appBundleId: 'com.scatechind.lilibrowser',
  icon: iconExtension && path.join(project, 'src', 'assets', 'lilibrowser.' + iconExtension),
  out: path.join(project, 'dist'),
  asar: true,
  download: {checksums},
  overwrite: true,
  prune: false,
  // The app has no production npm dependencies.
  ignore: file => file !== '' && file !== '/package.json' &&
    file !== '/src' && !file.startsWith('/src/')
});
