import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { ciFiles } from './ciFiles';
import { dockerFiles } from './dockerFiles';

interface Step {
  uses?: string;
  run?: string;
  if?: string;
  with?: Record<string, unknown>;
}

interface Job {
  'runs-on': string;
  'timeout-minutes'?: number;
  steps: Step[];
}

interface Workflow {
  on: Record<string, unknown>;
  concurrency: Record<string, string>;
  permissions: Record<string, string>;
  jobs: Record<string, Job>;
}

/** The content of the generated workflow. */
function workflowContent(): string {
  const file = ciFiles().find((f) => f.path === '.github/workflows/ci.yml');
  if (!file) {
    throw new Error('No generated file at .github/workflows/ci.yml');
  }
  return file.content;
}

/** The generated workflow, parsed. */
function workflow(): Workflow {
  return parse(workflowContent()) as Workflow;
}

/** The job named `name` of the generated workflow. */
function job(name: string): Job {
  const found = workflow().jobs[name];
  if (!found) {
    throw new Error(`No job ${name} in the generated workflow`);
  }
  return found;
}

/** The images of the `FROM` lines of the generated Dockerfile, without flags or stage names. */
function dockerfileImages(): string[] {
  const file = dockerFiles().find((f) => f.path === 'Dockerfile');
  if (!file) {
    throw new Error('No generated file at Dockerfile');
  }
  return [...file.content.matchAll(/^\s*FROM\s+(?:--\S+\s+)*(\S+)/gim)].map(
    ([, image = '']) => image,
  );
}

/** The commands of a job, in order. */
function commands(name: string): string[] {
  return job(name).steps.flatMap((step) => (step.run ? [step.run] : []));
}

describe('ciFiles', () => {
  it('outputs only the CI workflow', () => {
    expect(ciFiles().map((file) => file.path)).toEqual([
      '.github/workflows/ci.yml',
    ]);
  });

  it('matches the sample workflow', async () => {
    await expect(workflowContent()).toMatchFileSnapshot('__snapshots__/ci.yml');
  });

  it('runs on pull requests and on pushes to main, with read-only permissions', () => {
    const { on, permissions } = workflow();

    expect(on).toEqual({ pull_request: null, push: { branches: ['main'] } });
    expect(permissions).toEqual({ contents: 'read' });
  });

  it('cancels a run in progress only on pull requests, and gives each push to main its own group', () => {
    expect(workflow().concurrency).toEqual({
      group:
        "ci-${{ github.event_name == 'pull_request' && github.ref || github.run_id }}",
      'cancel-in-progress': "${{ github.event_name == 'pull_request' }}",
    });
  });

  it('gives every job a runner and a timeout', () => {
    for (const {
      'runs-on': runsOn,
      'timeout-minutes': timeout,
    } of Object.values(workflow().jobs)) {
      expect(runsOn).toBe('ubuntu-latest');
      expect(timeout).toBeGreaterThan(0);
    }
  });

  it('pins every action to a full commit SHA with its version in a comment', () => {
    const uses = [...workflowContent().matchAll(/uses: (.+)$/gm)].map(
      ([, action = '']) => action,
    );

    expect(uses.length).toBeGreaterThan(0);
    for (const action of uses) {
      expect(action).toMatch(/^[\w-]+\/[\w-]+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/);
    }
  });

  it('builds with the Node version of the Dockerfile, after generating the Prisma client', () => {
    const setupNode = job('build').steps.find((step) =>
      step.uses?.startsWith('actions/setup-node@'),
    );

    const images = dockerfileImages();

    expect(
      setupNode,
      'No actions/setup-node step in the build job',
    ).toBeDefined();
    expect(images.length).toBeGreaterThan(0);
    for (const image of images) {
      expect(image).toMatch(/node:[^\s-]+/);
      expect(setupNode?.with).toEqual({
        'node-version': /node:([^\s-]+)/.exec(image)?.[1],
      });
    }
    expect(commands('build')).toEqual([
      'npm install',
      'npx prisma generate',
      'npm run build',
    ]);
  });

  it('starts the stack, checks /health, then always stops the stack', () => {
    const { steps } = job('docker');

    expect(commands('docker')).toEqual([
      'docker compose up --build --wait',
      'curl --fail --silent --show-error http://127.0.0.1:3000/health',
      'docker compose logs',
      'docker compose down --volumes',
    ]);
    expect(steps.at(-1)).toMatchObject({
      if: 'always()',
      run: 'docker compose down --volumes',
    });
  });
});
