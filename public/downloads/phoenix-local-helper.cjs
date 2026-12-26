#!/usr/bin/env node
'use strict';
// Phoenix local workspace helper. It accepts only a constrained phoenix://setup URL.
// No credentials are accepted or stored. All Git operations use argv (never a shell).
const { spawn, execFile } = require('node:child_process');
const { URL } = require('node:url');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const readline = require('node:readline');

function writeLog(message) {
  try {
    const base = process.env.LOCALAPPDATA || os.homedir();
    const dir = path.join(base, 'Phoenix', 'logs');
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(path.join(dir, 'launcher.log'), `[${new Date().toISOString()}] ${message}\n`, 'utf8');
  } catch { /* Logging must never interrupt workspace setup. */ }
}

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
function capture(command, args, cwd) {
  return new Promise((resolve, reject) => {
    execFile(command, args, { cwd, windowsHide: true }, (error, stdout, stderr) => {
      if (error) return reject(new Error((stderr || error.message).trim()));
      resolve(String(stdout || '').trim());
    });
  });
}
function findVsCodeExe() {
  const candidates = [
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs', 'Microsoft VS Code', 'Code.exe'),
    process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft VS Code', 'Code.exe'),
    process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft VS Code', 'Code.exe'),
  ].filter(Boolean);
  const found = candidates.find(candidate => fs.existsSync(candidate));
  if (found) return found;
  throw new Error('Could not find Code.exe. VS Code is installed, but its application path was not found.');
}
function openVsCode(folder) {
  const executable = findVsCodeExe();
  writeLog(`Opening VS Code. executable=${executable}; workspace=${folder}`);
  return new Promise((resolve, reject) => {
    let settled = false;
    const child = spawn(executable, ['--new-window', folder], {
      cwd: folder,
      stdio: 'ignore',
      shell: false,
      detached: false,
      windowsHide: false,
    });
    child.once('error', error => {
      writeLog(`VS Code launch error: ${error.message}`);
      if (!settled) { settled = true; reject(error); }
    });
    child.once('spawn', () => {
      writeLog(`VS Code process started; pid=${child.pid || 'unknown'}`);
      if (!settled) { settled = true; resolve(); }
    });
    child.once('exit', (code, signal) => {
      writeLog(`VS Code launcher process exited; code=${code}; signal=${signal || 'none'}`);
    });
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
  if (fs.existsSync(destination)) {
    const stat = fs.statSync(destination);
    if (!stat.isDirectory()) throw new Error(`The workspace path exists but is not a folder: ${destination}`);
    const topLevel = await capture('git', ['rev-parse', '--show-toplevel'], destination).catch(() => '');
    if (!topLevel || path.resolve(topLevel).toLowerCase() !== path.resolve(destination).toLowerCase()) {
      throw new Error(`A folder already exists at the workspace path, but it is not the expected Git workspace. Nothing was changed: ${destination}`);
    }
    const existingOrigin = await capture('git', ['remote', 'get-url', 'origin'], destination).catch(() => '');
    if (!existingOrigin || githubRepo(existingOrigin) !== repoUrl) {
      throw new Error(`The existing workspace has a different or missing origin remote. Nothing was changed: ${destination}`);
    }
    const existingUpstream = await capture('git', ['remote', 'get-url', 'upstream'], destination).catch(() => '');
    if (existingUpstream && githubRepo(existingUpstream) !== upstreamUrl) {
      throw new Error(`The existing workspace has a different upstream remote. Nothing was changed: ${destination}`);
    }
    if (!existingUpstream) await run('git', ['remote', 'add', 'upstream', upstreamUrl], destination);
    const currentBranch = await capture('git', ['branch', '--show-current'], destination).catch(() => '(detached HEAD)');
    console.log(`\nExisting Phoenix workspace found and verified.`);
    console.log(`  Folder: ${destination}`);
    console.log(`  Current branch: ${currentBranch || '(detached HEAD)'}`);
    console.log('  Your existing files and Git changes will be preserved.');
    if ((await ask('\nContinue in this workspace and open it in VS Code? [Y/n] ')).toLowerCase() === 'n') return;
    await openVsCode(destination);
    console.log('\nOpened your existing Phoenix workspace in VS Code.');
    return;
  }
  fs.mkdirSync(root, { recursive: true });
  await run('git', ['clone', '--origin', 'origin', '--', repoUrl, destination], root);
  try {
    await run('git', ['remote', 'add', 'upstream', upstreamUrl], destination);
    await run('git', ['fetch', '--no-tags', 'upstream', `+refs/heads/${targetBranch}:refs/remotes/upstream/${targetBranch}`], destination);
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
    await openVsCode(destination);
    console.log('\nPhoenix workspace is ready.');
  } catch (error) {
    console.error('\nSetup stopped. The cloned folder was kept for recovery; inspect it before retrying.');
    throw error;
  }
}
main().catch(error => { writeLog(`Helper error: ${error && error.stack ? error.stack : error}`); console.error(`\nPhoenix helper: ${error.message}`); process.exitCode = 1; });
