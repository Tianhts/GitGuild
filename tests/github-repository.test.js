import assert from 'node:assert/strict';
import test from 'node:test';
import { githubRepository } from '../tools/local-audit/github.js';

test('GitHub URLs select the same repository with copied page parameters or a Git suffix', () => {
  assert.equal(githubRepository(' https://github.com/Owner/Project/ '), 'Owner/Project');
  assert.equal(githubRepository('https://github.com/Owner/Project?tab=readme-ov-file#setup'), 'Owner/Project');
  assert.equal(githubRepository('https://github.com/Owner/Project.git'), 'Owner/Project');
});

test('only HTTPS repository page links can start a GitHub audit', () => {
  for (const input of [
    'http://github.com/Owner/Project',
    'https://example.invalid/Owner/Project',
    'https://github.com/Owner/Project/tree/main',
    'https://github.com/Owner/..',
    {},
  ]) {
    assert.equal(githubRepository(input), null);
  }
});
