import { $ } from 'bun';
import { parseArgs } from 'util';

type TTarget = 'server' | 'desktop';

type TRange = { from: string; to: string };

type TPullRequest = {
  number: number;
  title: string;
  body: string;
  author: { login: string };
  commits: { messageHeadline: string }[];
};

type TChatCompletion = {
  choices: { message: { content: string } }[];
};

const MAIN_REPO = 'Sharkord/sharkord';
const API_URL = 'https://opencode.ai/inference/openai/v1/chat/completions';
const DEFAULT_MODEL = 'claude-haiku-5-5';
const MAX_PR_BODY_LENGTH = 3000;
const MAX_SDK_DIFF_LENGTH = 100_000;

const PLUGIN_SDK_MANIFEST = 'packages/shared/src/plugins/manifest.ts';

const PLUGIN_SDK_PATHS = [
  ':(top)packages/plugin-sdk/src',
  ':(top)packages/shared/src/plugins',
  ':(top,exclude)**/__tests__/**'
];

const PROMPT = `Write the release notes for the next Sharkord release, from the commits and pull requests below.

Follow this template. Keep the sections in this order and leave out the empty ones:

## Features

- Added new feature X (#123)

## Security

- Fixed a vulnerability where X Y Z (a3acb15)

## Fixes

- Fixed a bug where X Y Z (#127)

## Plugin SDK

- Added \`someApi\` to let plugins do X (#128)

## Others

- Did XXX (#125)
- Moved YYY (#126)

Special thanks to @contributor1, @contributor2 and @contributor3 for their contributions <3

Rules:

- One bullet per change, written for users, not developers. Merge commits that belong to the same change into one bullet.
- End every bullet with its PR number. Changes without a PR get their short commit hash instead.
- Leave out changes users never see: tests, CI, refactors, version bumps, test ids, seed data.
- Thank the authors of the included PRs. @diogomartino is the maintainer, never include them in the thanks even if they contributed, and never include bots. Leave the line out when nobody is left.
- The previous release notes are a reference for style and tone only, never copy their content.
- If the commit or pr name does not give enough context, look into the code changes themselves to understand what was done and summarize it for users.
- Answer with the markdown of the release notes only: no preamble, no code fences, no title, no alpha notice, no downloads or docker section, those are added for you.`;

const ALPHA_NOTICE = `> [!IMPORTANT]
> Sharkord is still in alpha. Updates might break things. It's **HIGHLY RECOMMENDED** to backup your data before updating so you can roll back if something goes wrong. If you encounter any issues, please report them on GitHub.`;

const SDK_NOTICE = `> [!CAUTION]
> The plugin SDK version changed in this release. All existing plugins need to be updated to work with this version.`;

const FALLBACK_NOTES = '## Changes\n\n(TODO)';

// releases live in their own repo per target, desktop git tags carry a prefix
const TARGETS: Record<
  TTarget,
  {
    repo: string;
    tagPrefix: string;
    scope: string;
    wrap: (version: string, notes: string, sdkChanged: boolean) => string;
  }
> = {
  server: {
    repo: MAIN_REPO,
    tagPrefix: '',
    scope: `Leave out changes that only affect the desktop app (apps/desktop), they get their own release notes.

Changes to the plugin SDK go under ## Plugin SDK only, never under the other sections. A PR that changes the SDK is usually squashed into one commit that hides most of what it did, so build this section from the plugin SDK changes at the end (the PR's own commits and the diff of the SDK): list every change a plugin author can see, such as new APIs, slots, hooks, events and components, and every renamed or removed API. Name the APIs in backticks and call out breaking changes.`,
    wrap: (version, notes, sdkChanged) => `${ALPHA_NOTICE}
${sdkChanged ? `\n${SDK_NOTICE}\n` : ''}
${notes}

## Docker Image

\`\`\`bash
docker pull sharkord/sharkord:${version}
\`\`\``
  },
  desktop: {
    repo: 'Sharkord/sharkord-desktop',
    tagPrefix: 'desktop-',
    scope: `Only include changes specific to the desktop app (apps/desktop), leave everything else out, and leave out the Plugin SDK section.

These notes are published in the Sharkord/sharkord-desktop repo, so a bare #123 would link to the wrong repo: every PR reference must be a full link to the main repo, e.g. ([#996](https://github.com/${MAIN_REPO}/pull/996)).`,
    wrap: (version, notes) => {
      const number = version.replace(/^v/, '');
      const url = `https://github.com/Sharkord/sharkord-desktop/releases/download/${version}/Sharkord-${number}`;

      return `## Downloads

[Windows x64](${url}-win-x64.exe)
[Windows x64 (MSI)](${url}-win-x64.msi)
[Mac x64](${url}-mac-x64.dmg)
[Mac arm64](${url}-mac-arm64.zip)
[Linux x86_64](${url}-linux-x86_64.AppImage)

${notes}`;
    }
  }
};

const usage =
  'usage: bun src/release-notes.ts <server|desktop> --version <release tag, e.g. v0.0.35>';

const { values, positionals } = parseArgs({
  args: Bun.argv.slice(2),
  allowPositionals: true,
  options: {
    version: { type: 'string' }
  }
});

const target = positionals[0] as TTarget;
const config = TARGETS[target];
const version = values.version;

if (!config || !version) {
  console.error(usage);
  process.exit(1);
}

const getRange = async (): Promise<TRange> => {
  const releases: { tagName: string }[] =
    await $`gh release list --repo ${config.repo} --exclude-drafts --limit 100 --json tagName`.json();
  const tags = releases.map(({ tagName }) => tagName);
  const index = tags.indexOf(version);

  if (index === -1) {
    const [latest] = tags;

    if (!latest) {
      throw new Error(`no published release found in ${config.repo}`);
    }

    return { from: latest, to: 'HEAD' };
  }

  const from = tags[index + 1];

  if (!from) {
    throw new Error(`no release before ${version} found in ${config.repo}`);
  }

  return { from, to: `${config.tagPrefix}${version}` };
};
const getPullRequest = async (prNumber: string) => {
  const result =
    await $`gh pr view ${prNumber} --repo ${MAIN_REPO} --json number,title,body,author,commits`
      .quiet()
      .nothrow();

  if (result.exitCode !== 0) return undefined;

  const { number, title, body, author, commits }: TPullRequest = result.json();
  const headlines = commits
    .map(({ messageHeadline }) => messageHeadline)
    .filter((headline) => !headline.startsWith('Merge '));

  return `### #${number} ${title} (@${author.login})

${body.slice(0, MAX_PR_BODY_LENGTH)}

Commits:
${headlines.map((headline) => `- ${headline}`).join('\n')}`;
};

const getPluginSdkChanges = async (range: string) => {
  const log =
    await $`git log --no-merges --format=%h%x20%s ${range} -- ${PLUGIN_SDK_PATHS}`.text();
  const commits = log.split('\n').filter(Boolean);

  const diffs = await Promise.all(
    commits.map(async (commit) => {
      const [hash] = commit.split(' ');
      const diff =
        await $`git show --format= ${hash} -- ${PLUGIN_SDK_PATHS}`.text();

      return `### ${commit}\n\n${diff.slice(0, MAX_SDK_DIFF_LENGTH)}`;
    })
  );

  return diffs.join('\n\n');
};

const getSdkVersion = async (ref: string) => {
  const result = await $`git show ${ref}:${PLUGIN_SDK_MANIFEST}`
    .quiet()
    .nothrow();
  const source = result.text();
  const [, sdkVersion] = source.match(/PLUGIN_SDK_VERSION = (\d+)/) ?? [];

  return sdkVersion;
};

const hasSdkVersionChanged = async ({ from, to }: TRange) => {
  const [before, after] = await Promise.all([
    getSdkVersion(`${config.tagPrefix}${from}`),
    getSdkVersion(to)
  ]);

  return !!before && !!after && before !== after;
};

const buildPrompt = async ({ from, to }: TRange) => {
  const range = `${config.tagPrefix}${from}..${to}`;

  console.error(`generating ${target} release notes for ${range}`);

  const [commits, reference, pluginSdkChanges] = await Promise.all([
    $`git log --no-merges --format=%n###%x20%h%x20%s --dirstat=files,10 ${range}`.text(),
    $`gh release view ${from} --repo ${config.repo} --json body --jq .body`.text(),
    target === 'server' ? getPluginSdkChanges(range) : ''
  ]);

  const prNumbers = new Set(
    Array.from(commits.matchAll(/\(#(\d+)\)$/gm), ([, prNumber]) => prNumber!)
  );
  const pullRequests = await Promise.all(Array.from(prNumbers, getPullRequest));

  return [
    PROMPT,
    config.scope,
    `Previous release notes (${from}):\n\n${reference}`,
    `Commits since ${from}, with the directories each one touched:\n${commits}`,
    `Pull requests:\n\n${pullRequests.filter(Boolean).join('\n\n')}`,
    pluginSdkChanges && `Plugin SDK changes:\n\n${pluginSdkChanges}`
  ]
    .filter(Boolean)
    .join('\n\n');
};

const generate = async (prompt: string) => {
  const { OPENCODE_API_KEY, RELEASE_NOTES_MODEL } = process.env;

  if (!OPENCODE_API_KEY) {
    throw new Error('OPENCODE_API_KEY must be set');
  }

  const response = await fetch(API_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${OPENCODE_API_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: RELEASE_NOTES_MODEL || DEFAULT_MODEL,
      messages: [{ role: 'user', content: prompt }]
    }),
    signal: AbortSignal.timeout(5 * 60 * 1000) // 5 minutes timeout for the request
  });

  if (!response.ok) {
    throw new Error(
      `opencode zen answered ${response.status}: ${await response.text()}`
    );
  }

  const { choices } = (await response.json()) as TChatCompletion;
  const [choice] = choices;

  if (!choice?.message.content) {
    throw new Error('opencode zen answered without content');
  }

  return choice.message.content.trim();
};

const generateOrFallback = async (range: TRange) => {
  try {
    const prompt = await buildPrompt(range);

    return await generate(prompt);
  } catch (error) {
    console.error(error);

    return FALLBACK_NOTES;
  }
};

const getNotes = async () => {
  try {
    const range = await getRange();

    return await Promise.all([
      generateOrFallback(range),
      hasSdkVersionChanged(range)
    ]);
  } catch (error) {
    console.error(error);

    return [FALLBACK_NOTES, false] as const;
  }
};

const [notes, sdkChanged] = await getNotes();

console.log(config.wrap(version, notes, sdkChanged));
