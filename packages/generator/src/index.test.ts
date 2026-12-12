import { blogProject, shopProject } from '@brume/shared/fixtures';
import { describe, expect, it, vi } from 'vitest';
import { validate as validateFromSubpath } from '@brume/generator/validate';
import { generate, validate as validateFromEntry } from './index';
import { validate } from './validate';

vi.mock('./validate', { spy: true });

describe('generate', () => {
  it.each([
    ['blog', blogProject],
    ['shop', shopProject],
  ])(
    'outputs the Prisma, server, Docker and CI files of the %s sample project, sorted by path',
    async (_name, project) => {
      const result = await generate(project);

      expect(result.ok && result.files.map((file) => file.path)).toEqual([
        '.dockerignore',
        '.env.example',
        '.github/workflows/ci.yml',
        '.gitignore',
        'Dockerfile',
        'docker-compose.yml',
        'package.json',
        'prisma.config.ts',
        'prisma/schema.prisma',
        'src/server.ts',
        'tsconfig.json',
      ]);
    },
  );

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

    expect(issues).toEqual([
      {
        path: ['models', 3, 'name'],
        message: 'This model is named "User", like the model User',
      },
      {
        path: ['models', 3, 'name'],
        message:
          'Prisma would name the primary key of this model "User_pkey", like the primary key of the model User',
      },
    ]);
    expect(await generate(project)).toEqual({ ok: false, issues });
  });

  it('is also exported alone, so the builder can load generate on demand', () => {
    expect(validateFromSubpath).toBe(validateFromEntry);
  });
});
