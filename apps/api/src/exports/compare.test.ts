import type { Field, Project } from '@brume/shared';
import { blogProject } from '@brume/shared/fixtures';
import { describe, expect, it } from 'vitest';
import { compareProjects, valueIssues } from './compare.js';

const field = (id: string, extra: Partial<Field> = {}) =>
  ({
    id,
    name: id.replace(/\W/g, ''),
    type: 'string',
    required: false,
    unique: false,
    ...extra,
  }) as Field;

/** The blog project with one more field on `User`. */
function withUserField(extra: Partial<Field>, previous = blogProject): Project {
  const project = structuredClone(previous);
  project.models[0].fields.push(field('user-extra', extra));
  return project;
}

/** The path of `user-extra`, after the 2 fields of `User`. */
const extraPath = ['models', 0, 'fields', 2];

describe('compareProjects', () => {
  it('finds nothing to do when the models and fields did not change', () => {
    expect(compareProjects(blogProject, blogProject)).toEqual({
      renamed: false,
      neededValues: [],
      refusals: [],
    });
  });

  it.each([
    ['a model', (project: Project) => (project.models[0].name = 'Author')],
    [
      'a field',
      (project: Project) => (project.models[1].fields[0].name = 'headline'),
    ],
  ])('sees a renamed %s', (_name, rename) => {
    const project = structuredClone(blogProject);
    rename(project);

    expect(compareProjects(blogProject, project).renamed).toBe(true);
  });

  it('needs a value for a new required field without a default', () => {
    expect(
      compareProjects(blogProject, withUserField({ required: true }))
        .neededValues,
    ).toEqual([
      {
        modelId: 'user',
        fieldId: 'user-extra',
        path: extraPath,
        reason: 'new-field',
      },
    ]);
  });

  it.each([
    ['with a default', { required: true, defaultValue: 'x' }],
    ['that is optional', { required: false }],
  ])('needs no value for a new field %s', (_name, extra) => {
    expect(compareProjects(blogProject, withUserField(extra))).toMatchObject({
      neededValues: [],
      refusals: [],
    });
  });

  it('needs no value for the fields of a new model, which has no rows', () => {
    const project = structuredClone(blogProject);
    project.models.push({
      id: 'tag',
      name: 'Tag',
      fields: [field('tag-label', { required: true, unique: true })],
    });

    expect(compareProjects(blogProject, project)).toMatchObject({
      neededValues: [],
      refusals: [],
    });
  });

  it('needs a value for a field that becomes required, even with a default', () => {
    const previous = withUserField({ required: false });
    const project = withUserField({ required: true, defaultValue: 'x' });

    expect(compareProjects(previous, project).neededValues).toEqual([
      expect.objectContaining({
        fieldId: 'user-extra',
        reason: 'now-required',
      }),
    ]);
  });

  it('needs no value for a field that becomes required and unique', () => {
    const previous = withUserField({ required: false });
    const project = withUserField({ required: true, unique: true });

    expect(compareProjects(previous, project)).toMatchObject({
      neededValues: [],
      refusals: [],
    });
  });

  it('needs a value for a required field whose type change creates the column again', () => {
    const previous = withUserField({ type: 'number', required: true });
    const project = withUserField({ type: 'boolean', required: true });

    expect(compareProjects(previous, project).neededValues).toEqual([
      expect.objectContaining({ fieldId: 'user-extra', reason: 'type-change' }),
    ]);
  });

  it('needs no value when the type changes in place, to string', () => {
    const previous = withUserField({ type: 'number', required: true });
    const project = withUserField({ type: 'string', required: true });

    expect(compareProjects(previous, project).neededValues).toEqual([]);
  });

  it.each([
    ['required', { required: true, unique: true }],
    ['with a default', { unique: true, defaultValue: 'x' }],
  ])('refuses a new unique field %s on a model with rows', (_name, extra) => {
    expect(compareProjects(blogProject, withUserField(extra))).toEqual({
      renamed: false,
      neededValues: [],
      refusals: [
        {
          path: extraPath,
          message:
            'A new unique field on a model with rows must be optional, without a default: one value cannot fill every existing row',
        },
      ],
    });
  });

  it('accepts a new unique field that is optional, without a default', () => {
    expect(
      compareProjects(blogProject, withUserField({ unique: true })),
    ).toMatchObject({ neededValues: [], refusals: [] });
  });
});

describe('valueIssues', () => {
  const project = withUserField({ type: 'number', required: true });
  const { neededValues } = compareProjects(blogProject, project);

  it('accepts a value of the type of the field', () => {
    expect(valueIssues(project, neededValues, { 'user-extra': 4.5 })).toEqual(
      [],
    );
  });

  it('reports a missing value', () => {
    expect(valueIssues(project, neededValues, {})).toEqual([
      {
        path: extraPath,
        message: 'The existing rows need a value for this new required field',
      },
    ]);
  });

  it('reports a value of another type', () => {
    expect(
      valueIssues(project, neededValues, { 'user-extra': 'four' }),
    ).toEqual([
      {
        path: extraPath,
        message: expect.stringMatching(
          /^The value for the existing rows is not valid for this field: /,
        ),
      },
    ]);
  });

  it('reports an enum value the field does not have', () => {
    const withEnum = withUserField({
      type: 'enum',
      required: true,
      enumValues: ['A', 'B'],
    });
    const needed = compareProjects(blogProject, withEnum).neededValues;

    expect(valueIssues(withEnum, needed, { 'user-extra': 'C' })).toHaveLength(
      1,
    );
    expect(valueIssues(withEnum, needed, { 'user-extra': 'B' })).toEqual([]);
  });
});
