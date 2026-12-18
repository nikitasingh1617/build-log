#!/usr/bin/env node
'use strict';
// Phoenix local workspace helper. It accepts only a constrained phoenix://setup URL.
// No credentials are accepted or stored. All Git operations use argv (never a shell).
const { spawn } = require('node:child_process');
const { URL } = require('node:url');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const readline = require('node:readline');

function ask(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise(resolve => rl.question(question, answer => { rl.close(); resolve(answer.trim()); }));
}
function run(command, args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: 'inherit', shell: false, windowsHide: false });
    child.once('error', reject);
    child.once('exit', code => code === 0 ? resolve() : reject(new Error(`${command} exited with code ${code}`)));
  });
}
function githubRepo(value) {
  let u;
  try { u = new URL(value); } catch { throw new Error('Invalid repository URL.'); }
  if (u.protocol !== 'https:' || u.hostname.toLowerCase() !== 'github.com' || u.username || u.password || u.port || u.search || u.hash) throw new Error('Only credential-free HTTPS GitHub repository URLs are allowed.');
  const match = u.pathname.match(/^\/([A-Za-z0-9-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/);
  if (!match) throw new Error('Repository URL is not in the expected GitHub format.');
  return `https://github.com/${match[1]}/${match[2]}.git`;
}
function branchName(value) {
  if (!/^[A-Za-z0-9][A-Za-z0-9._/-]{0,119}$/.test(value) || value.includes('..') || value.endsWith('/') || value.endsWith('.') || value.includes('//') || value.startsWith('-') || value.includes('@{')) throw new Error('Unsafe Git branch name.');
  return value;
}
async function main() {
  const raw = process.argv[2];
  if (!raw || raw.length > 4096) throw new Error('Missing or oversized Phoenix setup request.');
  const u = new URL(raw);
  if (u.protocol !== 'phoenix:' || u.hostname !== 'setup' || u.pathname !== '/') throw new Error('Unsupported Phoenix helper request.');
  const repoUrl = githubRepo(u.searchParams.get('repo') || '');
  const upstreamUrl = githubRepo(u.searchParams.get('upstream') || '');
  const branch = branchName(u.searchParams.get('branch') || '');
  const targetBranch = branchName(u.searchParams.get('target') || 'main');
  const repoName = new URL(repoUrl).pathname.split('/')[2].replace(/\.git$/, '');
  const root = path.join(os.homedir(), 'PhoenixWorkspaces');
  const destination = path.join(root, repoName);
  if (!destination.startsWith(root + path.sep)) throw new Error('Invalid workspace destination.');
  console.log('\nPhoenix will prepare this local workspace:');
  console.log(`  Fork:   ${repoUrl}`);
  console.log(`  Upstream: ${upstreamUrl}`);
  console.log(`  Branch: ${branch}`);
  console.log(`  Target: ${targetBranch}`);
  console.log(`  Folder: ${destination}`);
  console.log('\nNo GitHub token is requested or handled by this helper. Git authentication is provided by your installed Git Credential Manager.');
  if ((await ask('\nContinue? [y/N] ')).toLowerCase() !== 'y') return;
  if (fs.existsSync(destination)) throw new Error(`The destination already exists. Nothing was changed: ${destination}`);
  fs.mkdirSync(root, { recursive: true });
  await run('git', ['clone', '--origin', 'origin', '--', repoUrl, destination], root);
  try {
    await run('git', ['remote', 'add', 'upstream', upstreamUrl], destination);
    await run('git', ['fetch', '--no-tags', 'upstream', targetBranch], destination);
    // Prefer a branch already prepared on the fork; otherwise branch from upstream target.
    const remoteBranch = await new Promise(resolve => {
      const child = spawn('git', ['ls-remote', '--heads', 'origin', branch], { cwd: destination, stdio: ['ignore', 'pipe', 'ignore'], shell: false });
      let out = ''; child.stdout.on('data', d => out += d); child.on('close', code => resolve(code === 0 && out.trim().length > 0));
    });
    if (remoteBranch) {
      await run('git', ['switch', '--track', '-c', branch, `origin/${branch}`], destination);
    } else {
      await run('git', ['switch', '-c', branch, `upstream/${targetBranch}`], destination);
    }
    await run('code', ['.'], destination);
    console.log('\nPhoenix workspace is ready.');
  } catch (error) {
    console.error('\nSetup stopped. The cloned folder was kept for recovery; inspect it before retrying.');
    throw error;
  }
}
main().catch(error => { console.error(`\nPhoenix helper: ${error.message}`); process.exitCode = 1; });
