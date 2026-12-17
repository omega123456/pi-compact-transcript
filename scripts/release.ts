import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { stdin, stdout } from 'node:process';
import { createInterface, type Interface } from 'node:readline/promises';
import {
  BUMP_KINDS,
  bumpVersion,
  formatVersion,
  parseVersion,
  readPackageVersion,
  releaseNotes,
  replacePackageVersion,
  resolveNextVersion,
  type Version,
} from './release-version.ts';

const REPO_ROOT = path.join(import.meta.dirname, '..');
const RELEASE_BRANCH = 'main';
const REMOTE = 'origin';
const PACKAGE_JSON_FILE = 'package.json';
const RELEASE_NOTES_FILE = '.github/release-notes.md';
const RELEASE_FILES = [PACKAGE_JSON_FILE, RELEASE_NOTES_FILE];
const RELEASE_FILES_TEXT = RELEASE_FILES.join(' and ');
const CONFIRMATION_ANSWER = 'y';

class ReleaseAborted extends Error {}

type Ask = (question: string) => Promise<string>;

interface FileSnapshot {
  readonly file: string;
  readonly contents: string | null;
}

function askingFrom(reader: Interface): Ask {
  const lines = reader[Symbol.asyncIterator]();
  return async (question) => {
    reader.setPrompt(question);
    reader.prompt();
    const next = await lines.next();
    if (next.done) {
      throw new ReleaseAborted('Input ended before the release finished.');
    }
    return next.value;
  };
}

function absolute(file: string): string {
  return path.join(REPO_ROOT, file);
}

function git(args: readonly string[]): string {
  return execFileSync('git', args, {
    cwd: REPO_ROOT,
    encoding: 'utf8',
  }).trimEnd();
}

function runVisibly(command: string, args: readonly string[]): void {
  execFileSync(command, args, { cwd: REPO_ROOT, stdio: 'inherit' });
}

function tagExists(tag: string): boolean {
  try {
    git(['rev-parse', '--quiet', '--verify', `refs/tags/${tag}`]);
    return true;
  } catch {
    return false;
  }
}

function ensureReleaseBranch(): void {
  const branch = git(['branch', '--show-current']);
  if (branch !== RELEASE_BRANCH) {
    throw new ReleaseAborted(
      `Releases are cut from ${RELEASE_BRANCH}, not ${branch}.`,
    );
  }
}

function ensureCleanWorkingTree(): void {
  const changes = git(['status', '--porcelain']);
  if (changes !== '') {
    throw new ReleaseAborted(
      `Commit or stash these changes first:\n${changes}`,
    );
  }
}

function ensureUpToDateWithRemote(): void {
  runVisibly('git', ['fetch', '--tags', REMOTE]);
  const upstream = `${REMOTE}/${RELEASE_BRANCH}`;
  const missingCommits = git(['rev-list', '--count', `HEAD..${upstream}`]);
  if (missingCommits !== '0') {
    throw new ReleaseAborted(
      `${RELEASE_BRANCH} is behind ${upstream}; pull first.`,
    );
  }
  const unpushedCommits = git(['log', '--oneline', `${upstream}..HEAD`]);
  if (unpushedCommits !== '') {
    console.log(
      `These unpushed commits ship with the release:\n${unpushedCommits}\n`,
    );
  }
}

function readCurrentVersion(): Version {
  const packageVersion = readPackageVersion(
    readFileSync(absolute(PACKAGE_JSON_FILE), 'utf8'),
  );
  const current = parseVersion(packageVersion ?? '');
  if (current === null) {
    throw new ReleaseAborted(
      `package.json version "${packageVersion}" is not MAJOR.MINOR.PATCH.`,
    );
  }
  return current;
}

function bumpMenu(current: Version): string {
  return BUMP_KINDS.map(
    (kind) => `  ${kind} → ${formatVersion(bumpVersion(current, kind))}`,
  ).join('\n');
}

async function askNextVersion(ask: Ask, current: Version): Promise<string> {
  const currentText = formatVersion(current);
  console.log(`Current version: ${currentText}\n${bumpMenu(current)}\n`);
  const answer = await ask(
    'Bump (major, minor, patch or an exact MAJOR.MINOR.PATCH): ',
  );
  const next = resolveNextVersion(current, answer);
  if (next === null) {
    throw new ReleaseAborted(
      `Choose major, minor, patch, or a version higher than ${currentText}.`,
    );
  }
  const nextText = formatVersion(next);
  if (tagExists(nextText)) {
    throw new ReleaseAborted(`Tag ${nextText} already exists.`);
  }
  return nextText;
}

async function askHighlights(ask: Ask): Promise<string> {
  console.log(
    '\nRelease notes: type Markdown lines, finish with an empty line.',
  );
  console.log('An empty first line publishes only the install instructions.\n');
  const lines: string[] = [];
  let line = await ask('> ');
  while (line !== '') {
    lines.push(line);
    line = await ask('> ');
  }
  return lines.join('\n');
}

function snapshot(file: string): FileSnapshot {
  const filePath = absolute(file);
  const contents = existsSync(filePath) ? readFileSync(filePath, 'utf8') : null;
  return { file: file, contents: contents };
}

function restore(fileSnapshot: FileSnapshot): void {
  const filePath = absolute(fileSnapshot.file);
  if (fileSnapshot.contents === null) {
    rmSync(filePath, { force: true });
    return;
  }
  writeFileSync(filePath, fileSnapshot.contents);
}

function writeReleaseFiles(version: string, highlights: string): void {
  const packageJsonPath = absolute(PACKAGE_JSON_FILE);
  const packageJson = readFileSync(packageJsonPath, 'utf8');
  writeFileSync(packageJsonPath, replacePackageVersion(packageJson, version));
  writeFileSync(
    absolute(RELEASE_NOTES_FILE),
    releaseNotes(highlights, version),
  );
}

function runVerification(): void {
  runVisibly('npm', ['test']);
  runVisibly('npm', ['pack', '--dry-run', '--ignore-scripts']);
}

function restoreAll(snapshots: readonly FileSnapshot[]): void {
  snapshots.forEach(restore);
}

function prepareRelease(
  version: string,
  highlights: string,
  snapshots: readonly FileSnapshot[],
): void {
  try {
    writeReleaseFiles(version, highlights);
    runVerification();
  } catch (error) {
    restoreAll(snapshots);
    throw new ReleaseAborted(
      `Verification failed. Restored ${RELEASE_FILES_TEXT}. Nothing was committed, tagged or pushed.`,
      { cause: error },
    );
  }
}

async function approvesPublishing(ask: Ask, version: string): Promise<boolean> {
  console.log(`\n${readFileSync(absolute(RELEASE_NOTES_FILE), 'utf8')}`);
  const answer = await ask(`Commit, tag and push ${version}? [y/N] `);
  const normalizedAnswer = answer.trim().toLowerCase();
  return normalizedAnswer === CONFIRMATION_ANSWER;
}

function publish(version: string): void {
  runVisibly('git', ['add', ...RELEASE_FILES]);
  runVisibly('git', [
    'commit',
    '--message',
    `chore: bump version to ${version}`,
  ]);
  runVisibly('git', ['tag', version]);
  runVisibly('git', ['push', '--atomic', REMOTE, RELEASE_BRANCH, `refs/tags/${version}`]);
  console.log(
    `\nPushed ${version}. The Release workflow will stage the npm package for approval and publish the GitHub release.`,
  );
}

async function release(ask: Ask): Promise<void> {
  ensureReleaseBranch();
  ensureCleanWorkingTree();
  ensureUpToDateWithRemote();
  const version = await askNextVersion(ask, readCurrentVersion());
  const highlights = await askHighlights(ask);
  const snapshots = RELEASE_FILES.map(snapshot);
  prepareRelease(version, highlights, snapshots);
  let approved = false;
  try {
    approved = await approvesPublishing(ask, version);
  } finally {
    if (!approved) restoreAll(snapshots);
  }
  if (!approved) {
    throw new ReleaseAborted(
      `Stopped before publishing. Restored ${RELEASE_FILES_TEXT}.`,
    );
  }
  publish(version);
}

function reportFailure(error: unknown): void {
  process.exitCode = 1;
  if (error instanceof ReleaseAborted) {
    console.error(`\n[release] ${error.message}`);
    return;
  }
  console.error('\n[release]', error);
}

const reader = createInterface({
  input: stdin,
  output: stdout,
  terminal: false,
});
await release(askingFrom(reader))
  .catch(reportFailure)
  .finally(() => reader.close());
