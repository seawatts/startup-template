import { expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

// scripts/agent-secrets.sh against a fake `infisical` that echoes its
// arguments, so no test ever reaches Infisical or sees a real key.
const script = resolve(import.meta.dir, '../agent-secrets.sh');

async function run(auth: string, args: string[], loggedIn = true) {
  const directory = await mkdtemp(join(tmpdir(), 'agent-secrets-test-'));
  try {
    await Bun.write(
      join(directory, 'infisical'),
      `#!/bin/bash
if [ "$1" = login ]; then exit ${loggedIn ? 0 : 1}; fi
if [ "$1" = export ]; then
  echo 'export SYNTHETIC_KEY=synthetic-value-never-display'
  echo 'export OTHER_KEY=another-synthetic-value'
  exit 0
fi
printf 'inherited=%s\\n' "\${INFISICAL_TOKEN-unset}"
printf '%s\\n' "$@"
`,
    );
    await Bun.$`chmod 700 ${join(directory, 'infisical')}`;
    const child = Bun.spawn(['/bin/bash', script, ...args], {
      env: {
        INFISICAL_TOKEN: 'synthetic-inherited-token',
        PATH: `${directory}:/usr/bin:/bin`,
        SEAWATTS_AGENTS_AUTH: auth,
        SEAWATTS_AGENTS_INFISICAL_PROJECT: 'synthetic-project',
      },
      stderr: 'pipe',
      stdout: 'pipe',
    });
    const [stdout, stderr, code] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    return { code, stderr, stdout };
  } finally {
    await rm(directory, { force: true, recursive: true });
  }
}

test('names lists key names and never their values', async () => {
  const result = await run('proxy', ['names']);
  expect(result.code).toBe(0);
  expect(result.stdout.trim()).toBe('SYNTHETIC_KEY,OTHER_KEY');
  expect(result.stdout).not.toContain('synthetic-value');
});

test('proxy auth sends the placeholder token and keeps the project scope', async () => {
  const result = await run('proxy', ['run', '--', 'true']);
  expect(result.code).toBe(0);
  expect(result.stdout).toContain('--token=proxy-injected');
  expect(result.stdout).toContain('--projectId=synthetic-project');
  expect(result.stdout).toContain('--env=prod');
  expect(result.stdout).toContain('--path=/');
});

test('local auth uses the CLI login, not an inherited or proxy token', async () => {
  const result = await run('local', ['run', '--', 'true']);
  expect(result.code).toBe(0);
  expect(result.stdout).toContain('inherited=unset');
  expect(result.stdout).not.toContain('--token=');
});

test('local auth refuses without a login and never falls back to the proxy', async () => {
  const result = await run('local', ['names'], false);
  expect(result.code).toBe(1);
  expect(result.stdout).toBe('');
  expect(result.stderr).toContain('sign in locally');
});

test('unknown auth and commands that would print or keep the keys are refused', async () => {
  expect((await run('unknown', ['names'])).code).toBe(2);
  for (const command of [['env'], ['printenv'], ['bash'], ['sh', '-i']]) {
    const result = await run('proxy', ['run', '--', ...command]);
    expect(result.code).toBe(2);
    expect(result.stdout).toBe('');
  }
  const oneCommand = await run('proxy', ['run', '--', 'bash', '-c', 'true']);
  expect(oneCommand.code).toBe(0);
});
