export function githubRepository(value) {
  const match = typeof value === 'string' && value.trim().match(
    /^https:\/\/github\.com\/([a-z\d-]{1,39})\/([a-z\d_.-]{1,100})\/?(?:[?#].*)?$/i,
  );
  if (!match) return null;
  const [, owner, name] = match;
  const repo = name.replace(/\.git$/i, '');
  if (!repo || repo === '.' || repo === '..') return null;
  return `${owner}/${repo}`;
}

export async function githubArchive(repo, signal) {
  const options = { signal, redirect: 'manual', headers: { 'User-Agent': 'GitGuild-local-audit' } };
  const github = await fetch(`https://github.com/${repo}/archive/HEAD.zip`, options);
  if (github.status !== 302) return github;

  const location = github.headers.get('location');
  await github.body?.cancel();
  const archive = location ? new URL(location) : null;
  if (archive?.origin !== 'https://codeload.github.com' || archive.username || archive.password) {
    throw new Error('Alamat unduhan GitHub kurang valid.');
  }
  return fetch(archive, options);
}
