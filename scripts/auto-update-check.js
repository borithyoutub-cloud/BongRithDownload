const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
const PKG_PATH = path.join(ROOT_DIR, 'package.json');
const OPENHONGGUO_PKG_PATH = path.join(ROOT_DIR, 'node_modules', 'openhongguo', 'package.json');
const CONFIG_PATH = path.join(ROOT_DIR, 'config', 'release-config.json');

function runCmd(cmd, args, opts = {}) {
  return execFileSync(cmd, args, {
    cwd: ROOT_DIR,
    encoding: 'utf8',
    windowsHide: true,
    ...opts,
  });
}

function getInstalledOpenhongguoVersion() {
  if (!fs.existsSync(OPENHONGGUO_PKG_PATH)) return null;
  try {
    const pkg = JSON.parse(fs.readFileSync(OPENHONGGUO_PKG_PATH, 'utf8'));
    return pkg.version || null;
  } catch {
    return null;
  }
}

async function getLatestOpenhongguoVersion() {
  const res = await fetch('https://registry.npmjs.org/openhongguo/latest', {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`npm registry returned ${res.status}`);
  const data = await res.json();
  return String(data.version || '').trim();
}

function bumpPatchVersion(version) {
  const parts = String(version || '1.0.0')
    .trim()
    .replace(/^v/i, '')
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  while (parts.length < 3) parts.push(0);
  parts[2] += 1;
  return `${parts[0]}.${parts[1]}.${parts[2]}`;
}

async function checkLiveLateEpisodeDownload() {
  let testSeriesId = process.env.TEST_SERIES_ID || '';
  if (!testSeriesId && fs.existsSync(CONFIG_PATH)) {
    try {
      const cfg = JSON.parse(await fsp.readFile(CONFIG_PATH, 'utf8'));
      if (cfg.testSeriesId) testSeriesId = String(cfg.testSeriesId).trim();
    } catch {
      // ignore
    }
  }

  const { HongguoService } = require('../src/hongguo-service');
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'hongguo-lock-check-'));
  const service = new HongguoService({ profilePath: path.join(tmpDir, 'anonymous.json') });

  try {
    let seriesInput = testSeriesId;
    if (!seriesInput) {
      const cat = await service.fetchWebCategory('real-drama', 1);
      const items = (cat && cat.items) || [];
      const multiEp = items.find((it) => (it.episodeCount || 0) >= 15) || items[0];
      if (!multiEp || !multiEp.id) {
        return { ok: false, error: 'Could not find any series in real-drama category' };
      }
      seriesInput = multiEp.url || String(multiEp.id);
    }

    const details = await service.fetchSeriesDetails(seriesInput);
    const episodes = Array.isArray(details && details.episodes) ? details.episodes : [];
    if (episodes.length === 0) {
      return { ok: false, error: `No episodes returned for series ${seriesInput}` };
    }

    // Pick the final episode (well past free preview EP 1-6)
    const targetEp = episodes[episodes.length - 1];
    const epNum = targetEp.number || episodes.length;

    const playback = await service.resolveEpisodePlayback(
      details.id,
      targetEp.id,
      'best'
    );
    if (!playback || !playback.url) {
      return {
        ok: false,
        error: `Episode ${epNum} (${targetEp.id}) returned no playback URL (possibly locked)`,
      };
    }

    const dlResult = await service.downloadEpisode({
      seriesId: details.id,
      seriesTitle: details.title || `Series_${details.id}`,
      seriesCover: details.cover || '',
      episodeId: targetEp.id,
      episodeNumber: epNum,
      episodeCover: targetEp.cover || '',
      quality: 'best',
      outputDir: tmpDir,
      forceOverwrite: true,
    });

    const stat = await fsp.stat(dlResult.filePath);
    if (!stat.isFile() || stat.size < 50 * 1024) {
      return {
        ok: false,
        error: `Episode ${epNum} downloaded file too small (${stat.size} bytes) — possibly locked or truncated`,
      };
    }

    return {
      ok: true,
      seriesId: details.id,
      seriesTitle: details.title,
      totalEpisodes: episodes.length,
      checkedEpisode: epNum,
      downloadedBytes: stat.size,
    };
  } finally {
    await fsp.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const forceRebuild = args.has('--force');
  const dryRun = args.has('--dry-run');

  console.log('=== Hongguo Downloader Auto-Update Check ===');

  const installedVer = getInstalledOpenhongguoVersion();
  let latestVer = null;
  try {
    latestVer = await getLatestOpenhongguoVersion();
  } catch (err) {
    console.warn(`Warning: Failed to query npm for openhongguo: ${err.message}`);
  }

  console.log(`openhongguo installed: ${installedVer || 'unknown'}, latest: ${latestVer || 'unknown'}`);
  const sdkNeedsUpdate = Boolean(latestVer && installedVer && latestVer !== installedVer);

  if (sdkNeedsUpdate && !dryRun) {
    console.log(`Updating openhongguo from ${installedVer} to ${latestVer}...`);
    const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    runCmd(npmCmd, ['install', `openhongguo@${latestVer}`], {
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });
  }

  console.log('Running test/verify.js...');
  runCmd(process.execPath, [path.join(ROOT_DIR, 'test', 'verify.js')], { stdio: 'inherit' });

  console.log('Running live late-episode (locked-range) download check...');
  const liveCheck = await checkLiveLateEpisodeDownload();
  console.log('Live late-episode check:', JSON.stringify(liveCheck));
  if (!liveCheck.ok) {
    throw new Error(`Live late-episode check failed: ${liveCheck.error}`);
  }

  if (!sdkNeedsUpdate && !forceRebuild) {
    console.log('No openhongguo update needed and checks passed. Nothing to upload.');
    return;
  }

  if (dryRun) {
    console.log('Dry run complete. Skipping version bump, build, and GitHub upload.');
    return;
  }

  const pkg = JSON.parse(await fsp.readFile(PKG_PATH, 'utf8'));
  const nextVersion = bumpPatchVersion(pkg.version);
  pkg.version = nextVersion;
  await fsp.writeFile(PKG_PATH, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
  console.log(`Bumped package.json version to v${nextVersion}`);

  console.log('Building release...');
  runCmd(process.execPath, [path.join(ROOT_DIR, 'scripts', 'build-release.js')], { stdio: 'inherit' });

  console.log('Uploading to GitHub...');
  runCmd(process.execPath, [path.join(ROOT_DIR, 'scripts', 'upload-github-release.js')], { stdio: 'inherit' });

  console.log(`Auto-update cycle finished successfully (v${nextVersion}).`);
}

main().catch((err) => {
  console.error('Auto-update check failed:', err.message || err);
  process.exit(1);
});
