const crypto = require('node:crypto');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');

const ROOT_DIR = path.resolve(__dirname, '..');
const RELEASE_CONFIG_PATH = path.join(ROOT_DIR, 'config', 'release-config.json');
const TOKEN_FILE_PATHS = [
  path.join(ROOT_DIR, '.github-token'),
  path.join(ROOT_DIR, 'Git Token.txt'),
];

async function getGitHubToken() {
  const envToken = (process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '').trim();
  if (envToken) return envToken;
  for (const tokenPath of TOKEN_FILE_PATHS) {
    if (fs.existsSync(tokenPath)) {
      const raw = await fsp.readFile(tokenPath, 'utf8');
      const line = raw.split(/\r?\n/).map((l) => l.trim()).find((l) => l && !l.startsWith('#'));
      if (line) return line;
    }
  }
  return '';
}

async function getRepoConfig() {
  let repo = 'borithyoutub-cloud/BongRithDownload';
  if (fs.existsSync(RELEASE_CONFIG_PATH)) {
    try {
      const cfg = JSON.parse(await fsp.readFile(RELEASE_CONFIG_PATH, 'utf8'));
      if (cfg.githubReleasesRepo) repo = String(cfg.githubReleasesRepo).trim();
    } catch {
      // ignore
    }
  }
  return repo;
}

function gitBlobSha(buf) {
  const header = Buffer.from(`blob ${buf.length}\0`);
  return crypto.createHash('sha1').update(header).update(buf).digest('hex');
}

async function collectFiles(relDir, filterFn) {
  const fullDir = path.join(ROOT_DIR, relDir);
  if (!fs.existsSync(fullDir)) return [];
  const entries = await fsp.readdir(fullDir, { withFileTypes: true });
  const results = [];
  for (const entry of entries) {
    const relPath = path.posix.join(relDir.replace(/\\/g, '/'), entry.name);
    if (filterFn && !filterFn(relPath, entry)) continue;
    if (entry.isDirectory()) {
      results.push(...(await collectFiles(relPath, filterFn)));
    } else if (entry.isFile()) {
      results.push(relPath);
    }
  }
  return results;
}

async function getRemoteSha(repo, remotePath, branch, token) {
  const url = `https://api.github.com/repos/${repo}/contents/${remotePath}?ref=${encodeURIComponent(branch)}`;
  const res = await fetch(url, {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'hongguo-mini-downloader-sync',
    },
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`GET ${remotePath} failed (${res.status}): ${await res.text()}`);
  }
  const data = await res.json();
  return data.sha || null;
}

async function syncFile(repo, relPath, branch, token) {
  const localPath = path.join(ROOT_DIR, relPath);
  const buf = await fsp.readFile(localPath);
  const localSha = gitBlobSha(buf);
  const remoteSha = await getRemoteSha(repo, relPath, branch, token);

  if (remoteSha === localSha) {
    return { relPath, status: 'unchanged' };
  }

  const url = `https://api.github.com/repos/${repo}/contents/${relPath}`;
  const payload = {
    message: `Sync ${relPath} for cloud auto-update`,
    content: buf.toString('base64'),
    branch,
  };
  if (remoteSha) payload.sha = remoteSha;

  const res = await fetch(url, {
    method: 'PUT',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'hongguo-mini-downloader-sync',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(`PUT ${relPath} failed (${res.status}): ${await res.text()}`);
  }
  return { relPath, status: remoteSha ? 'updated' : 'created' };
}

async function main() {
  const token = await getGitHubToken();
  if (!token) throw new Error('Missing GitHub token.');

  const repo = await getRepoConfig();
  const branch = process.env.GITHUB_BRANCH || 'main';

  const files = [
    'package.json',
    'package-lock.json',
    'config/release-config.json',
    ...(await collectFiles('assets')),
    ...(await collectFiles('scripts')),
    ...(await collectFiles('test', (rel) => !rel.includes('.tmp-'))),
    ...(await collectFiles('src', (rel, entry) => !entry.name.startsWith('key-manager'))),
    '.github/workflows/auto-update.yml',
  ].filter((f) => fs.existsSync(path.join(ROOT_DIR, f)));

  console.log(`Syncing ${files.length} files to ${repo} (${branch})...`);
  for (const relPath of files) {
    const res = await syncFile(repo, relPath, branch, token);
    console.log(`  [${res.status}] ${res.relPath}`);
  }
  console.log('Sync complete.');
}

main().catch((err) => {
  console.error('Sync failed:', err.message || err);
  process.exit(1);
});
