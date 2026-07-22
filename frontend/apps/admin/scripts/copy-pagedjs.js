#!/usr/bin/env node

/**
 * Copies pagedjs's pre-bundled UMD build into public/pdf-assets so it can be
 * served as a plain <script> tag.
 *
 * Works with npm, pnpm and Yarn workspaces and avoids resolving
 * "pagedjs/package.json", which is blocked by modern Node.js when the package
 * uses an "exports" field.
 */

const fs = require("fs");
const path = require("path");

function findPackageRoot(packageName) {
  try {
    // Resolve the package entrypoint
    const entry = require.resolve(packageName);

    let dir = path.dirname(entry);

    while (dir !== path.dirname(dir)) {
      const pkg = path.join(dir, "package.json");

      if (fs.existsSync(pkg)) {
        const json = JSON.parse(fs.readFileSync(pkg, "utf8"));
        if (json.name === packageName) {
          return dir;
        }
      }

      dir = path.dirname(dir);
    }

    throw new Error(`Could not locate package root for "${packageName}".`);
  } catch (err) {
    if (
      err.code === "MODULE_NOT_FOUND" ||
      err.code === "ERR_PACKAGE_PATH_NOT_EXPORTED"
    ) {
      console.warn(
        '[copy-pagedjs] Skipping: "pagedjs" is not available yet. ' +
        "This can happen during postinstall before dependencies are fully linked."
      );
      return null;
    }

    throw err;
  }
}

function main() {
  const pkgRoot = findPackageRoot("pagedjs");
  if (!pkgRoot) {
    return;
  }

  const src = path.join(pkgRoot, "dist", "paged.js");

  if (!fs.existsSync(src)) {
    console.error(
      `[copy-pagedjs] Expected file not found: ${src}`
    );
    process.exitCode = 1;
    return;
  }

  const destDir = path.join(__dirname, "..", "public", "pdf-assets");
  const dest = path.join(destDir, "paged.js");

  fs.mkdirSync(destDir, { recursive: true });
  fs.copyFileSync(src, dest);

  console.log(`[copy-pagedjs] Copied ${src} -> ${dest}`);
}

main();