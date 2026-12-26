const { execFileSync } = require("child_process");
const { readdirSync, rmSync } = require("fs");
const { join } = require("path");

function removeDsStoreFiles(dirPath) {
  for (const entry of readdirSync(dirPath, { withFileTypes: true })) {
    const entryPath = join(dirPath, entry.name);
    if (entry.isDirectory()) {
      removeDsStoreFiles(entryPath);
      continue;
    }
    if (entry.name === ".DS_Store") {
      rmSync(entryPath, { force: true });
    }
  }
}

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== "darwin") {
    return;
  }

  const appPath = join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`);
  // Build outside the asar before electron-builder signs the application.
  require('./build-pet-glass.cjs')(join(appPath, 'Contents', 'Resources'));

  execFileSync("xattr", ["-cr", appPath], { stdio: "inherit" });
  execFileSync("xattr", ["-cr", join(appPath, "Contents", "Frameworks", "Electron Framework.framework")], { stdio: "inherit" });
  removeDsStoreFiles(join(appPath, "Contents", "Resources", "app.asar.unpacked", "资源"));
};
