const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');

const ROOT_DIR = path.resolve(__dirname, '..');
const RELEASE_CONFIG_PATH = path.join(ROOT_DIR, 'config', 'release-config.json');
const TOKEN_FILE_PATHS = [
  path.join(ROOT_DIR, '.github-token'),
  path.join(ROOT_DIR, 'Git Token.txt'),
];
const GITHUB_UPLOAD_DIR = path.join(ROOT_DIR, 'release', 'github-upload');

async function getGitHubToken() {
  const envToken = (process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '').trim();
  if (envToken) return envToken;

  for (const tokenPath of TOKEN_FILE_PATHS) {
    if (fs.existsSync(tokenPath)) {
      const raw = await fsp.readFile(tokenPath, 'utf8');
      const line = raw
        .split(/\r?\n/)
        .map((l) => l.trim())
        .find((l) => l && !l.startsWith('#'));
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
      // fallback to default
    }
  }
  return repo;
}

async function getRemoteFileSha(repo, remotePath, branch, token) {
  const url = `https://api.github.com/repos/${repo}/contents/${remotePath}?ref=${encodeURIComponent(branch)}`;
  const res = await fetch(url, {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'hongguo-mini-downloader-updater',
    },
  });

  if (res.status === 404) return null;
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`GitHub GET ${remotePath} failed (${res.status}): ${body}`);
  }
  const data = await res.json();
  return data.sha || null;
}

async function uploadFileToGitHub(repo, localPath, remotePath, branch, token, commitMessage) {
  const contentBuffer = await fsp.readFile(localPath);
  const contentBase64 = contentBuffer.toString('base64');
  const existingSha = await getRemoteFileSha(repo, remotePath, branch, token);

  const url = `https://api.github.com/repos/${repo}/contents/${remotePath}`;
  const payload = {
    message: commitMessage,
    content: contentBase64,
    branch,
  };
  if (existingSha) {
    payload.sha = existingSha;
  }

  const res = await fetch(url, {
    method: 'PUT',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'hongguo-mini-downloader-updater',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`GitHub PUT ${remotePath} failed (${res.status}): ${body}`);
  }

  const data = await res.json();
  return {
    remotePath,
    commitSha: data.commit && data.commit.sha,
    htmlUrl: data.content && data.content.html_url,
  };
}

async function main() {
  const token = await getGitHubToken();
  if (!token) {
    console.error(
      'ERROR: Missing GitHub token.\n' +
        `Set GITHUB_TOKEN environment variable or paste your Personal Access Token into:\n  ${TOKEN_FILE_PATHS[0]}`
    );
    process.exit(2);
  }

  if (!fs.existsSync(GITHUB_UPLOAD_DIR)) {
    throw new Error(`Upload directory not found: ${GITHUB_UPLOAD_DIR}. Run build-release.js first.`);
  }

  const repo = await getRepoConfig();
  const branch = process.env.GITHUB_BRANCH || 'main';

  let version = 'unknown';
  const manifestPath = path.join(GITHUB_UPLOAD_DIR, 'update.json');
  if (fs.existsSync(manifestPath)) {
    try {
      const manifest = JSON.parse(await fsp.readFile(manifestPath, 'utf8'));
      if (manifest.version) version = manifest.version;
    } catch {
      // ignore
    }
  }

  const filesToUpload = ['Hongguo-App-Update.zip', 'update.json'];
  console.log(`Uploading release v${version} to ${repo} (branch: ${branch})...`);

  for (const fileName of filesToUpload) {
    const localPath = path.join(GITHUB_UPLOAD_DIR, fileName);
    if (!fs.existsSync(localPath)) {
      throw new Error(`Missing required upload file: ${localPath}`);
    }
    const remotePath = `github-upload/${fileName}`;
    const result = await uploadFileToGitHub(
      repo,
      localPath,
      remotePath,
      branch,
      token,
      `Auto-update ${fileName} (v${version})`
    );
    console.log(`  Uploaded ${result.remotePath} -> commit ${result.commitSha}`);
  }

  console.log('GitHub auto-update upload completed successfully.');
}

main().catch((err) => {
  console.error('GitHub upload failed:', err.message || err);
  process.exit(1);
});
