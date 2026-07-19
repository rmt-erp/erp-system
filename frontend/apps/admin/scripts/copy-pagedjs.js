#!/usr/bin/env node
// Copies pagedjs's pre-bundled UMD build into public/pdf-assets so it can be
// served as a plain <script> tag (see PagedPdfPreview.tsx for why we load it
// this way instead of importing the package through webpack).
//
// Uses require.resolve('pagedjs/package.json') rather than a hardcoded
// relative path so this works no matter where your package manager hoists
// `pagedjs` to (workspace root, this package's own node_modules, etc.).
// Run manually with: node scripts/copy-pagedjs.js
// Wired into postinstall/predev/prebuild in package.json so it normally
// happens automatically — see this repo's package.json "scripts".

const fs = require('fs');
const path = require('path');

function main() {
  let pkgJsonPath;
  try {
    pkgJsonPath = require.resolve('pagedjs/package.json');
  } catch (err) {
    console.warn(
      '[copy-pagedjs] Skipping: the "pagedjs" package is not installed yet ' +
      '(this is expected on a fresh clone before `npm install` finishes, or ' +
      'if the postinstall hook ran before the dependency was linked). ' +
      'Run `npm install pagedjs` and then `node scripts/copy-pagedjs.js` manually if the PDF preview 404s.',
    );
    return;
  }

  const src = path.join(path.dirname(pkgJsonPath), 'dist', 'paged.js');
  if (!fs.existsSync(src)) {
    console.error(`[copy-pagedjs] Found pagedjs's package.json but not ${src} — is this an unexpected pagedjs version?`);
    process.exitCode = 1;
    return;
  }

  const destDir = path.join(__dirname, '..', 'public', 'pdf-assets');
  const dest = path.join(destDir, 'paged.js');

  fs.mkdirSync(destDir, { recursive: true });
  fs.copyFileSync(src, dest);
  console.log(`[copy-pagedjs] Copied ${src} -> ${dest}`);
}

main();