import { blogProject, shopProject } from '@brume/shared/fixtures';
import { describe, expect, it, vi } from 'vitest';
import { generate, validate as validateFromEntry } from './index';
import { validate } from './validate';

vi.mock('./validate', { spy: true });

describe('generate', () => {
  it.each([
    ['blog', blogProject],
    ['shop', shopProject],
  ])('generates the %s sample project', async (_name, project) => {
    const result = await generate(project);

    expect(result.ok).toBe(true);
  });

  it('outputs the Prisma, server and Docker files, sorted by path', async () => {
    const result = await generate(blogProject);

    expect(result.ok && result.files.map((file) => file.path)).toEqual([
      '.dockerignore',
      '.env.example',
      '.gitignore',
      'Dockerfile',
      'docker-compose.yml',
      'package.json',
      'prisma.config.ts',
      'prisma/schema.prisma',
      'src/server.ts',
      'tsconfig.json',
    ]);
  });

  it('returns the issues instead of files when the project is invalid', async () => {
    const issues = [
      { path: ['models', 0, 'name'], message: 'Duplicate model name' },
    ];
    vi.mocked(validate).mockReturnValueOnce(issues);

    const result = await generate(blogProject);

    expect(result).toEqual({ ok: false, issues });
  });
});

describe('validate', () => {
  it('is exported from the package entry and finds the issues generate returns', async () => {
    const project = {
      ...blogProject,
      models: [
        ...blogProject.models,
        { id: 'user-2', name: 'User', fields: [] },
      ],
    };

    const issues = validateFromEntry(project);

    expect(issues).not.toEqual([]);
    expect(await generate(project)).toEqual({ ok: false, issues });
  });
});
