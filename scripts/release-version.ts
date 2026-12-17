const SEMVER_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const TOP_LEVEL_VERSION_VALUE = /(?<=^ {2}"version": ")[^"]*/m;
const INSTALL_SOURCE = 'npm:@omega123/pi-compact-transcript';

export interface Version {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
}

const BUMPS = {
  major: (version: Version): Version => ({
    major: version.major + 1,
    minor: 0,
    patch: 0,
  }),
  minor: (version: Version): Version => ({
    major: version.major,
    minor: version.minor + 1,
    patch: 0,
  }),
  patch: (version: Version): Version => ({
    major: version.major,
    minor: version.minor,
    patch: version.patch + 1,
  }),
};

export type BumpKind = keyof typeof BUMPS;

export const BUMP_KINDS: readonly BumpKind[] = ['major', 'minor', 'patch'];

function isBumpKind(choice: string): choice is BumpKind {
  return Object.hasOwn(BUMPS, choice);
}

export function parseVersion(text: string): Version | null {
  const match = SEMVER_PATTERN.exec(text.trim());
  if (match === null) {
    return null;
  }
  const [, major, minor, patch] = match;
  return { major: Number(major), minor: Number(minor), patch: Number(patch) };
}

export function formatVersion(version: Version): string {
  return `${version.major}.${version.minor}.${version.patch}`;
}

export function bumpVersion(version: Version, kind: BumpKind): Version {
  return BUMPS[kind](version);
}

export function resolveNextVersion(
  current: Version,
  answer: string,
): Version | null {
  const choice = answer.trim();
  if (isBumpKind(choice)) {
    return bumpVersion(current, choice);
  }
  const next = parseVersion(choice);
  if (!next) return null;
  for (const part of BUMP_KINDS) {
    if (next[part] > current[part]) return next;
    if (next[part] < current[part]) return null;
  }
  return null;
}

export function readPackageVersion(packageJson: string): string | null {
  const match = TOP_LEVEL_VERSION_VALUE.exec(packageJson);
  return match === null ? null : match[0];
}

export function replacePackageVersion(
  packageJson: string,
  version: string,
): string {
  if (readPackageVersion(packageJson) === null) {
    throw new Error('package.json has no top-level "version" field');
  }
  return packageJson.replace(TOP_LEVEL_VERSION_VALUE, version);
}

export function installLine(version: string): string {
  return `Install with \`pi install ${INSTALL_SOURCE}@${version}\`.`;
}

export function releaseNotes(highlights: string, version: string): string {
  const trimmedHighlights = highlights.trim();
  if (trimmedHighlights === '') {
    return `${installLine(version)}\n`;
  }
  return `${trimmedHighlights}\n\n${installLine(version)}\n`;
}
