import { execFileSync } from 'node:child_process'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'
import { localAudit } from './tools/local-audit/server.js'

const commitPattern = /^[0-9a-f]{40}$/i
const repositoryPattern = /^[a-z0-9_.-]+\/[a-z0-9_.-]+$/i

function buildIdentity() {
  const { CF_PAGES_COMMIT_SHA, GITHUB_SHA, GITHUB_REPOSITORY } = process.env
  let sha = [CF_PAGES_COMMIT_SHA, GITHUB_SHA].find(value => commitPattern.test(value))

  if (!sha) {
    try {
      sha = execFileSync('git', ['rev-parse', 'HEAD'], {
        cwd: import.meta.dirname,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim()
    } catch {
      return null
    }
  }

  return commitPattern.test(sha) ? {
    sha: sha.toLowerCase(),
    repository: repositoryPattern.test(GITHUB_REPOSITORY) ? GITHUB_REPOSITORY : 'Tianhts/GitGuild',
  } : null
}

export default defineConfig(({ command }) => {
  const deployment = command === 'build' ? buildIdentity() : null

  return {
    base: './',
    define: { __DEVRADAR_BUILD__: JSON.stringify(deployment) },
    plugins: [
      vue(),
      localAudit(),
      {
        name: 'deployment-version',
        apply: 'build',
        generateBundle() {
          this.emitFile({
            type: 'asset',
            fileName: 'version.json',
            source: JSON.stringify(deployment) + '\n',
          })
        },
      },
    ],
  }
})
