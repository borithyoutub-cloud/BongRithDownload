const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
const pkg = require(path.join(ROOT_DIR, 'package.json'));

async function copyDirFiltered(srcDir, destDir, filterFn) {
  await fsp.mkdir(destDir, { recursive: true });
  const entries = await fsp.readdir(srcDir, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (filterFn && !filterFn(srcPath, entry)) continue;

    if (entry.isDirectory()) {
      await copyDirFiltered(srcPath, destPath, filterFn);
    } else if (entry.isFile()) {
      try {
        await fsp.copyFile(srcPath, destPath);
      } catch (err) {
        if ((err.code === 'EBUSY' || err.code === 'EPERM') && fs.existsSync(destPath)) {
          // Binary file is currently in use by running app; existing copy is already in place
        } else {
          throw err;
        }
      }
    }
  }
}

async function main() {
  const version = pkg.version || '1.0.0';
  console.log(`\n======================================================`);
  console.log(` Building Hongguo Downloader Release v${version} (win32-x64)`);
  console.log(`======================================================\n`);

  const electronDistDir = path.join(ROOT_DIR, 'node_modules', 'electron', 'dist');
  if (!fs.existsSync(path.join(electronDistDir, 'electron.exe'))) {
    throw new Error('Electron runtime not found at node_modules/electron/dist/electron.exe');
  }

  const releaseRoot = path.join(ROOT_DIR, 'release');
  const appBundleDir = path.join(releaseRoot, 'Hongguo Downloader-win32-x64');
  const resourcesAppDir = path.join(appBundleDir, 'resources', 'app');
  const newExe = path.join(appBundleDir, 'Hongguo Downloader.exe');

  if (!fs.existsSync(newExe)) {
    console.log('1. Preparing standalone release folder...');
    await fsp.mkdir(appBundleDir, { recursive: true });

    console.log('2. Copying standalone Electron Windows runtime...');
    await copyDirFiltered(electronDistDir, appBundleDir, (_src, entry) => {
      if (entry.name === 'default_app.asar') return false;
      return true;
    });

    const oldExe = path.join(appBundleDir, 'electron.exe');
    if (fs.existsSync(oldExe)) {
      await fsp.rename(oldExe, newExe);
    }
  } else {
    console.log('1. Standalone Electron runtime already present — updating app code in-place...');
  }

  console.log('3. Packaging customer application files (excluding Admin Key Manager)...');
  await fsp.rm(path.join(resourcesAppDir, 'src'), { recursive: true, force: true }).catch(() => {});
  await fsp.mkdir(resourcesAppDir, { recursive: true });

  // Write clean production package.json
  const prodPkg = {
    name: pkg.name,
    version,
    description: pkg.description,
    main: 'src/main.js',
    dependencies: pkg.dependencies,
  };
  await fsp.writeFile(
    path.join(resourcesAppDir, 'package.json'),
    JSON.stringify(prodPkg, null, 2),
    'utf8'
  );

  // Copy src/ (excluding key-manager-main.js, key-manager-preload.js, key-manager-ui)
  await copyDirFiltered(
    path.join(ROOT_DIR, 'src'),
    path.join(resourcesAppDir, 'src'),
    (_srcPath, entry) => {
      if (entry.name.startsWith('key-manager')) return false;
      return true;
    }
  );

  // Copy assets/
  await copyDirFiltered(path.join(ROOT_DIR, 'assets'), path.join(resourcesAppDir, 'assets'));

  // Copy config/release-config.json
  if (fs.existsSync(path.join(ROOT_DIR, 'config'))) {
    await copyDirFiltered(path.join(ROOT_DIR, 'config'), path.join(resourcesAppDir, 'config'));
    await copyDirFiltered(
      path.join(ROOT_DIR, 'config'),
      path.join(appBundleDir, 'config')
    );
  }

  // Copy required runtime node_modules (exclude electron dev binary!)
  const nodeModulesSrc = path.join(ROOT_DIR, 'node_modules');
  const nodeModulesDest = path.join(resourcesAppDir, 'node_modules');
  const readPkgVer = (p) => {
    try {
      return JSON.parse(fs.readFileSync(p, 'utf8')).version || '';
    } catch {
      return '';
    }
  };
  const srcOhVer = readPkgVer(path.join(nodeModulesSrc, 'openhongguo', 'package.json'));
  const destOhVer = readPkgVer(path.join(nodeModulesDest, 'openhongguo', 'package.json'));
  if (!destOhVer || destOhVer !== srcOhVer) {
    console.log(
      `4. Bundling production dependencies (openhongguo ${srcOhVer || 'unknown'}, ffmpeg-static, electron-updater)...`
    );
    await copyDirFiltered(nodeModulesSrc, nodeModulesDest, (srcPath) => {
      const rel = path.relative(nodeModulesSrc, srcPath);
      const topPkg = rel.split(path.sep)[0];
      if (topPkg === 'electron' || topPkg === '.bin' || topPkg === '.package-lock.json') {
        return false;
      }
      return true;
    });
  } else {
    console.log(`4. Production dependencies already bundled in resources/app/node_modules (openhongguo ${destOhVer}).`);
  }

  // Create empty updates/ folder inside release bundle
  await fsp.mkdir(path.join(appBundleDir, 'updates'), { recursive: true });

  // Create customer launcher script inside bundle as well
  const customerLauncher = [
    '@echo off',
    'cd /d "%~dp0"',
    'start "" "%~dp0Hongguo Downloader.exe"',
    '',
  ].join('\r\n');
  await fsp.writeFile(path.join(appBundleDir, 'Start Hongguo Downloader.bat'), customerLauncher, 'utf8');

  // Create zip archive for distribution & online auto-update
  const zipFileName = `Hongguo-Downloader-v${version}-win-x64.zip`;
  const zipFilePath = path.join(releaseRoot, zipFileName);
  await fsp.rm(zipFilePath, { force: true }).catch(() => {});

  console.log(`5. Creating distributable archive: ${zipFileName}...`);
  try {
    execFileSync(
      'tar.exe',
      ['-a', '-c', '-f', zipFilePath, '-C', releaseRoot, 'Hongguo Downloader-win32-x64'],
      { stdio: 'inherit', windowsHide: true }
    );
  } catch {
    execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        `Compress-Archive -Path "${appBundleDir}" -DestinationPath "${zipFilePath}" -Force`,
      ],
      { stdio: 'inherit', windowsHide: true }
    );
  }

  const zipStat = await fsp.stat(zipFilePath);

  // Generate online-update-feed/update.json for Online Auto-Update hosting
  const feedDir = path.join(releaseRoot, 'online-update-feed');
  await fsp.mkdir(feedDir, { recursive: true });

  const relConfigPath = path.join(ROOT_DIR, 'config', 'release-config.json');
  let baseFeedUrl = 'http://127.0.0.1:4588';
  try {
    const cfg = JSON.parse(await fsp.readFile(relConfigPath, 'utf8'));
    if (cfg.updateFeedUrl) {
      baseFeedUrl = cfg.updateFeedUrl.replace(/\/update\.json$/i, '').replace(/\/+$/, '');
    }
  } catch {
    // Use default
  }

  const updateManifest = {
    version,
    fileName: zipFileName,
    url: `${baseFeedUrl}/releases/${zipFileName}`,
    size: zipStat.size,
    releaseDate: new Date().toISOString(),
    releaseNotes: `កំណែថ្មី v${version} — កម្មវិធី ហុងហ្គោ ដោនឡូត (Hongguo Mini Downloader)`,
  };

  const manifestPath = path.join(feedDir, 'update.json');
  await fsp.writeFile(manifestPath, JSON.stringify(updateManifest, null, 2), 'utf8');

  // 6. Generate lightweight GitHub <25MB Drag-and-Drop folder (release/github-upload/)
  const ghUploadDir = path.join(releaseRoot, 'github-upload');
  const ghStagingDir = path.join(releaseRoot, '.gh-staging');
  await fsp.rm(ghUploadDir, { recursive: true, force: true }).catch(() => {});
  await fsp.rm(ghStagingDir, { recursive: true, force: true }).catch(() => {});
  await fsp.mkdir(ghUploadDir, { recursive: true });
  await fsp.mkdir(ghStagingDir, { recursive: true });

  const ghUpdateVersion =
    process.env.UPDATE_VERSION || (version === '1.0.0' ? '1.1.0' : version);

  // Copy resourcesAppDir code into ghStagingDir with updated version in package.json
  await copyDirFiltered(resourcesAppDir, ghStagingDir, (srcPath) => {
    const rel = path.relative(resourcesAppDir, srcPath);
    if (rel.startsWith('node_modules')) return false;
    return true;
  });
  const ghPkg = { ...prodPkg, version: ghUpdateVersion };
  await fsp.writeFile(
    path.join(ghStagingDir, 'package.json'),
    JSON.stringify(ghPkg, null, 2),
    'utf8'
  );

  const patchZipName = 'Hongguo-App-Update.zip';
  const patchZipPath = path.join(ghUploadDir, patchZipName);

  console.log(
    `6. Creating lightweight GitHub update package (v${ghUpdateVersion}, < 1 MB): ${patchZipName}...`
  );
  execFileSync(
    'tar.exe',
    ['-a', '-c', '-f', patchZipPath, '-C', ghStagingDir, 'package.json', 'src', 'assets', 'config'],
    { stdio: 'inherit', windowsHide: true }
  );
  await fsp.rm(ghStagingDir, { recursive: true, force: true }).catch(() => {});
  const patchStat = await fsp.stat(patchZipPath);

  let ghRepo = 'borithyoutub-cloud/BongRithDownload';
  try {
    const cfg = JSON.parse(await fsp.readFile(relConfigPath, 'utf8'));
    if (cfg.githubReleasesRepo) ghRepo = cfg.githubReleasesRepo.trim();
  } catch {
    // Use default
  }

  const ghManifest = {
    version: ghUpdateVersion,
    fileName: patchZipName,
    url: `https://raw.githubusercontent.com/${ghRepo}/main/github-upload/${patchZipName}`,
    size: patchStat.size,
    releaseDate: new Date().toISOString(),
    releaseNotes: `កំណែអាប់ដេតថ្មី v${ghUpdateVersion} — ជួសជុលការទាញយកវីដេអូ 1080p (V5), បង្កើនល្បឿនទាញយក និងបន្ថែមផ្ទាំងសួរជាភាសាខ្មែរមុនទាញយករឿងដែលមានរួច!`,
  };
  const ghManifestPath = path.join(ghUploadDir, 'update.json');
  await fsp.writeFile(ghManifestPath, JSON.stringify(ghManifest, null, 2), 'utf8');

  console.log('\n======================================================');
  console.log(' RELEASE BUILD COMPLETED SUCCESSFULLY!');
  console.log('======================================================');
  console.log(` • Standalone App Folder : ${appBundleDir}`);
  console.log(` • Customer Executable   : ${newExe}`);
  console.log(` • Distributable ZIP     : ${zipFilePath} (${(zipStat.size / (1024 * 1024)).toFixed(1)} MB)`);
  console.log(` • GitHub Upload Folder  : ${ghUploadDir} (${(patchStat.size / 1024).toFixed(1)} KB — < 25MB!)`);
}

main().catch((err) => {
  console.error('Release build failed:', err);
  process.exit(1);
});
