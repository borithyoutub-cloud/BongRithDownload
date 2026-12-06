const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const {
  HongguoService,
  parseHongguoInput,
  parseRouterDataFromHTML,
} = require('../src/hongguo-service');
const { UpdaterService, compareVersions } = require('../src/updater-service');
const { LicenseService } = require('../src/license-service');

async function testSourceValidation() {
  console.log('1. Testing strict hongguoduanju.com source validation...');

  const detailParsed = parseHongguoInput('https://hongguoduanju.com/detail?series_id=7675400266065136665');
  assert.equal(detailParsed.type, 'series');
  assert.equal(detailParsed.seriesId, '7675400266065136665');
  assert.equal(detailParsed.episodeId, null);

  const playerParsed = parseHongguoInput('https://www.hongguoduanju.com/player/7675400266065136665/7675400266065136666');
  assert.equal(playerParsed.type, 'series');
  assert.equal(playerParsed.seriesId, '7675400266065136665');
  assert.equal(playerParsed.episodeId, '7675400266065136666');

  const idParsed = parseHongguoInput('7400000000000000001');
  assert.equal(idParsed.type, 'series');
  assert.equal(idParsed.seriesId, '7400000000000000001');

  for (const badUrl of [
    'https://youtube.com/watch?v=dQw4w9WgXcQ',
    'https://www.tiktok.com/@user/video/123456',
    'https://evil-hongguoduanju.com/detail?series_id=123456789012345',
    'douyin.com/video/12345',
  ]) {
    assert.throws(
      () => parseHongguoInput(badUrl),
      (err) => err.code === 'INVALID_SOURCE' && err.message.includes('hongguoduanju.com'),
      `Should reject third-party URL: ${badUrl}`
    );
  }
  console.log('   PASS: Source validation enforces hongguoduanju.com only.');
}

async function test64BitRouterDataParsing() {
  console.log('2. Testing 64-bit integer ID preservation in _ROUTER_DATA...');
  const sampleHtml = `
    <!doctype html>
    <html>
      <head>
        <script>
          window._ROUTER_DATA = {
            "loaderData": {
              "detail_page": {
                "seriesDetail": {
                  "series_id": 7400000000000000001,
                  "series_name": "测试短剧 7400000000000000001",
                  "vid_list": [7400000000000000002, 7400000000000000003]
                }
              }
            }
          };
        </script>
      </head>
      <body></body>
    </html>
  `;
  const parsed = parseRouterDataFromHTML(sampleHtml);
  assert.ok(parsed, 'Parsed _ROUTER_DATA should not be null');
  const detail = parsed.loaderData.detail_page.seriesDetail;
  assert.equal(detail.series_id, '7400000000000000001');
  assert.deepEqual(detail.vid_list, ['7400000000000000002', '7400000000000000003']);
  console.log('   PASS: 64-bit integer IDs preserved as exact strings.');
}

async function testAutoUpdaterBehavior() {
  console.log('3. Testing conditional auto-update popup behavior...');
  assert.equal(compareVersions('1.1.0', '1.0.0'), 1);
  assert.equal(compareVersions('1.10.0', '1.2.0'), 1);
  assert.equal(compareVersions('1.0.0', '1.0.0'), 0);

  await fsp.mkdir(os.tmpdir(), { recursive: true });
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'hongguo-upd-test-'));
  const updatesDir = path.join(tmpDir, 'updates');
  const stagingDir = path.join(tmpDir, 'staging');
  await fsp.mkdir(updatesDir, { recursive: true });

  try {
    let popupCount = 0;
    const updater = new UpdaterService({
      currentVersion: '1.0.0',
      updateDirs: [updatesDir],
      stagingDir,
      enableElectronUpdater: false,
    });
    updater.on('update-available', () => {
      popupCount += 1;
    });

    // Case A: No update file -> MUST NOT trigger popup
    const emptyCheck = await updater.checkForUpdates();
    assert.equal(emptyCheck.updateAvailable, false);
    assert.equal(emptyCheck.update, null);
    assert.equal(popupCount, 0, 'Popup must NOT trigger when updates folder is empty');

    // Case B: Only update.json without actual file -> MUST NOT trigger popup
    const updateJsonPath = path.join(updatesDir, 'update.json');
    await fsp.writeFile(
      updateJsonPath,
      JSON.stringify({ version: '1.1.0', file: 'HongguoDownloader-Setup-1.1.0.exe' }),
      'utf8'
    );
    const missingFileCheck = await updater.checkForUpdates();
    assert.equal(missingFileCheck.updateAvailable, false);
    assert.equal(popupCount, 0, 'Popup must NOT trigger when update file does not exist');

    // Case C: Real update file added -> MUST trigger popup exactly once
    const fakeExePath = path.join(updatesDir, 'HongguoDownloader-Setup-1.1.0.exe');
    await fsp.writeFile(fakeExePath, Buffer.from('MZ-mock-installer-payload'));
    const validCheck = await updater.checkForUpdates();
    assert.equal(validCheck.updateAvailable, true);
    assert.equal(validCheck.update.version, '1.1.0');
    assert.equal(validCheck.update.fileName, 'HongguoDownloader-Setup-1.1.0.exe');
    assert.equal(popupCount, 1, 'Popup MUST trigger when new update file exists');

    // Case D: Installing stages file and emits progress
    let saw100 = false;
    updater.on('download-progress', (p) => {
      if (p.percent === 100) saw100 = true;
    });
    const installRes = await updater.downloadAndInstallUpdate();
    assert.equal(installRes.started, true);
    assert.equal(saw100, true);
    assert.ok(fs.existsSync(installRes.filePath));

    console.log('   PASS: Auto-update triggers popup ONLY when a new update file exists.');
  } finally {
    await fsp.rm(tmpDir, { recursive: true, force: true });
  }
}

async function testLiveHongguoFetchAndEpisodeDownload() {
  console.log('4. Testing live Hongguo anonymous browse, episode list, and EPS download...');
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'hongguo-live-test-'));
  const profilePath = path.join(tmpDir, 'anonymous.json');
  const outDir = path.join(tmpDir, 'downloads');

  try {
    const svc = new HongguoService({ profilePath });

    // Test New Releases / Newly Updated Videos
    const newCalendar = await svc.fetchNewUpdates('new-calendar');
    assert.ok(
      newCalendar && Array.isArray(newCalendar.items) && newCalendar.items.length > 0,
      'Should fetch newly released videos without login'
    );
    console.log(
      `   Fetched ${newCalendar.items.length} newly released items (first: "${newCalendar.items[0].title}")`
    );

    // Browse category without login
    const cat = await svc.fetchWebCategory('real-drama', 1);
    assert.ok(cat && Array.isArray(cat.items) && cat.items.length > 0, 'Should browse real-drama items without login');
    console.log(`   Fetched ${cat.items.length} items from hongguoduanju.com category (first: "${cat.items[0].title}")`);

    // Pick a series and fetch full episode list
    const firstSeries = cat.items[0];
    const details = await svc.fetchSeriesDetails(firstSeries.url);
    assert.equal(details.id, firstSeries.id);
    assert.ok(details.episodes.length > 0, 'Series must return episodes');
    console.log(`   Series "${details.title}" (${details.id}) has ${details.episodes.length} episodes`);

    // Download EPS 1 to verify stream resolution + download/decryption pipeline
    const ep1 = details.episodes[0];
    let lastPct = -1;
    const dlRes = await svc.downloadEpisode(
      {
        seriesId: details.id,
        seriesTitle: details.title,
        episodeId: ep1.id,
        episodeNumber: ep1.number,
        quality: '480p',
        outputDir: outDir,
      },
      (prog) => {
        if (prog.percent !== lastPct) lastPct = prog.percent;
      }
    );

    assert.ok(dlRes.filePath && fs.existsSync(dlRes.filePath), 'Downloaded MP4 file should exist');
    assert.ok(dlRes.size > 10000, `Downloaded MP4 should be non-empty (got ${dlRes.size} bytes)`);

    // Verify thumbnail images and Windows custom folder icon setup
    const seriesDir = path.dirname(dlRes.filePath);
    const coverJpg = path.join(seriesDir, 'cover.jpg');
    const folderJpg = path.join(seriesDir, 'folder.jpg');
    const folderIco = path.join(seriesDir, 'folder.ico');
    const desktopIni = path.join(seriesDir, 'desktop.ini');

    assert.equal(fs.existsSync(coverJpg), false, 'Series cover.jpg should NOT exist (no double thumbnail)');
    assert.ok(fs.existsSync(folderJpg) && fs.statSync(folderJpg).size > 500, 'Series folder.jpg should exist');
    assert.ok(fs.existsSync(folderIco) && fs.statSync(folderIco).size > 500, 'Custom folder.ico should exist');
    assert.ok(fs.existsSync(desktopIni), 'Custom folder desktop.ini should exist');
    assert.ok(
      dlRes.thumbnailPath && fs.existsSync(dlRes.thumbnailPath) && fs.statSync(dlRes.thumbnailPath).size > 500,
      'Series thumbnail .jpg should exist'
    );
    assert.ok(/_thumbnail\.jpg$/i.test(dlRes.thumbnailPath), 'Thumbnail path should be named <Title>_thumbnail.jpg');
    const epJpgPath = dlRes.filePath.replace(/\.mp4$/i, '.jpg');
    assert.equal(fs.existsSync(epJpgPath), false, 'Per-episode _EPS_XXX.jpg must NOT be created');

    console.log(
      `   PASS: Downloaded EPS ${ep1.number} (${dlRes.definition || 'auto'}, ${Math.round(dlRes.size / 1024)} KB) + thumbnails & custom folder icon without login!`
    );
  } finally {
    if (process.platform === 'win32') {
      const { execFileSync } = require('node:child_process');
      try {
        execFileSync('attrib', ['-r', '-s', '-h', path.join(tmpDir, 'downloads')], { windowsHide: true });
      } catch {
        // Ignore cleanup attrib error
      }
    }
    await fsp.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function testLicenseSystem() {
  console.log('5. Testing 1-PC License Key Manager & Expiration (1M / 3M / 6M / 1Y)...');
  const baseTmp = path.join(__dirname, '.tmp-lic-test');
  await fsp.mkdir(baseTmp, { recursive: true });
  const tmpDir = await fsp.mkdtemp(path.join(baseTmp, 'run-'));
  try {
    const licSvc = new LicenseService({
      dbPath: path.join(tmpDir, 'licenses.json'),
      sessionPath: path.join(tmpDir, 'session.json'),
    });

    // Generate 1m, 3m, 6m, 1y keys
    const k1m = await licSvc.generateKey({ planId: '1m', note: 'Test 1M' });
    const k3m = await licSvc.generateKey({ planId: '3m', note: 'Test 3M' });
    const k6m = await licSvc.generateKey({ planId: '6m', note: 'Test 6M' });
    const k1y = await licSvc.generateKey({ planId: '1y', note: 'Test 1Y' });

    assert.ok(k1m.keyCode.startsWith('BR-1M-') && k1m.planDays === 30);
    assert.ok(k3m.keyCode.startsWith('BR-3M-') && k3m.planDays === 90);
    assert.ok(k6m.keyCode.startsWith('BR-6M-') && k6m.planDays === 180);
    assert.ok(k1y.keyCode.startsWith('BR-1Y-') && k1y.planDays === 365);

    // Activate k1m on PC #1 -> should succeed and bind to PC #1
    const act1 = await licSvc.activateKey(k1m.keyCode, 'PC-1111-2222-3333');
    assert.equal(act1.ok, true);
    assert.equal(act1.license.boundMachineId, 'PC-1111-2222-3333');
    assert.equal(act1.license.remainingDays, 30);

    // Attempt to activate same key on PC #2 -> MUST FAIL (1 Key = 1 PC)
    const act2 = await licSvc.activateKey(k1m.keyCode, 'PC-9999-8888-7777');
    assert.equal(act2.ok, false);
    assert.equal(act2.code, 'KEY_ALREADY_BOUND');

    // Unbind PC -> PC #2 can now activate
    await licSvc.unbindKey(k1m.keyCode);
    const act3 = await licSvc.activateKey(k1m.keyCode, 'PC-9999-8888-7777');
    assert.equal(act3.ok, true);
    assert.equal(act3.license.boundMachineId, 'PC-9999-8888-7777');

    // Extend key by 30 days -> remainingDays becomes ~60
    const extended = await licSvc.extendKey(k1m.keyCode, 30);
    assert.ok(extended.remainingDays >= 59 && extended.remainingDays <= 61);

    // Revoke key -> verification/activation fails with KEY_REVOKED
    await licSvc.toggleRevokeKey(k1m.keyCode);
    const actRevoked = await licSvc.activateKey(k1m.keyCode, 'PC-9999-8888-7777');
    assert.equal(actRevoked.ok, false);
    assert.equal(actRevoked.code, 'KEY_REVOKED');

    // Test standalone customer PC cryptographic key verification (without Admin DB)
    const boundKey = await licSvc.generateKey({
      planId: '6m',
      targetMachineId: 'PC-AAAA-BBBB-CCCC',
      note: 'Customer Remote PC',
    });
    const customerSvc = new LicenseService({
      dbPath: path.join(tmpDir, 'customer-empty-db.json'),
      sessionPath: path.join(tmpDir, 'customer-session.json'),
    });
    // Wrong customer PC tries to use boundKey -> rejected even offline!
    const wrongPcRes = await customerSvc.activateKey(boundKey.keyCode, 'PC-DDDD-EEEE-FFFF');
    assert.equal(wrongPcRes.ok, false);
    assert.equal(wrongPcRes.code, 'KEY_ALREADY_BOUND');

    // Correct customer PC activates boundKey -> succeeds for 180 days (6m)!
    const rightPcRes = await customerSvc.activateKey(boundKey.keyCode, 'PC-AAAA-BBBB-CCCC');
    assert.equal(rightPcRes.ok, true);
    assert.equal(rightPcRes.license.remainingDays, 180);

    console.log('   PASS: 1-PC license key binding, standalone customer PC check, unbind, extend, revoke, and 1M/3M/6M/1Y plans verified.');
  } finally {
    await fsp.rm(baseTmp, { recursive: true, force: true }).catch(() => {});
  }
}

(async () => {
  try {
    await testSourceValidation();
    await test64BitRouterDataParsing();
    await testAutoUpdaterBehavior();
    await testLiveHongguoFetchAndEpisodeDownload();
    await testLicenseSystem();
    console.log('\nALL VERIFICATION TESTS PASSED!');
    process.exit(0);
  } catch (err) {
    console.error('\nVERIFICATION FAILED:', err);
    process.exit(1);
  }
})();
