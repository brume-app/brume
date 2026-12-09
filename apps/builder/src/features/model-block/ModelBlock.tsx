import {
  fieldSchema,
  identifierSchema,
  projectLimits,
  type Field,
  type FieldType,
  type Model,
} from '@brume/shared';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { useState } from 'react';
import { useProjectStore } from '../canvas/projectStoreContext';

/** Supported field types for model fields. */
export const FIELD_TYPES: FieldType[] = [
  'string',
  'number',
  'boolean',
  'date',
  'json',
  'enum',
];

/**
 * Data carried by a model node in the canvas.
 *
 * @remarks
 * The model name is shown in the node title and the field list defines the
 * structure we will eventually align with the shared generator contract.
 */
export type ModelNodeData = {
  model: Model;
  validationIssues?: string[];
};

/**
 * A model block node rendered on the canvas.
 *
 * @remarks
 * The node type is intentionally specific to the canvas feature so the builder
 * can evolve independently from the shared generator schema before the final
 * exchange format is merged.
 */
export type ModelNode = Node<ModelNodeData, 'model'>;

/**
 * Creates a model field with the editor defaults and optional overrides.
 */
export function createField(overrides: Partial<Omit<Field, 'id'>> = {}): Field {
  return {
    id: crypto.randomUUID(),
    name: 'newField',
    type: 'string',
    required: false,
    unique: false,
    ...overrides,
  } as Field;
}

/**
 * Visual editor for a model and its fields.
 *
 * @remarks
 * This is the first editable form for the model block, allowing users to add,
 * remove and configure the fields that the generator will later consume.
 */
export function ModelBlock({ data, id }: NodeProps<ModelNode>) {
  const store = useProjectStore();
  const fields = data.model.fields;
  const validationIssues = data.validationIssues ?? [];
  const [numberDrafts, setNumberDrafts] = useState<Record<string, string>>({});
  const [jsonDrafts, setJsonDrafts] = useState<Record<string, string>>({});
  const [jsonErrors, setJsonErrors] = useState<Record<string, string>>({});
  const [dateDrafts, setDateDrafts] = useState<Record<string, string>>({});
  const [dateErrors, setDateErrors] = useState<Record<string, string>>({});
  const [enumDrafts, setEnumDrafts] = useState<Record<string, string>>({});
  const [enumErrors, setEnumErrors] = useState<Record<string, string>>({});
  const [pendingEnumFields, setPendingEnumFields] = useState<
    Record<string, boolean>
  >({});

  function addField() {
    store.addField(id, createField());
  }

  function removeField(fieldId: string) {
    store.removeField(id, fieldId);
  }

  function updateField(fieldId: string, changes: Partial<Field>) {
    store.updateField(id, fieldId, changes);
  }

  function clearNumberDraft(fieldId: string) {
    setNumberDrafts((drafts) =>
      Object.fromEntries(
        Object.entries(drafts).filter(([key]) => key !== fieldId),
      ),
    );
  }

  function clearJsonDraft(fieldId: string) {
    setJsonDrafts((drafts) =>
      Object.fromEntries(
        Object.entries(drafts).filter(([key]) => key !== fieldId),
      ),
    );
    setJsonErrors((errors) =>
      Object.fromEntries(
        Object.entries(errors).filter(([key]) => key !== fieldId),
      ),
    );
  }

  function clearDateDraft(fieldId: string) {
    setDateDrafts((drafts) =>
      Object.fromEntries(
        Object.entries(drafts).filter(([key]) => key !== fieldId),
      ),
    );
    setDateErrors((errors) =>
      Object.fromEntries(
        Object.entries(errors).filter(([key]) => key !== fieldId),
      ),
    );
  }

  function clearEnumDraft(fieldId: string) {
    setEnumDrafts((drafts) =>
      Object.fromEntries(
        Object.entries(drafts).filter(([key]) => key !== fieldId),
      ),
    );
    setEnumErrors((errors) =>
      Object.fromEntries(
        Object.entries(errors).filter(([key]) => key !== fieldId),
      ),
    );
    setPendingEnumFields((pending) =>
      Object.fromEntries(
        Object.entries(pending).filter(([key]) => key !== fieldId),
      ),
    );
  }

  function parseEnumChoices(value: string): {
    choices: string[];
    error: string | undefined;
  } {
    const choices = value.split(',').map((choice) => choice.trim());
    if (choices.some((choice) => choice === '')) {
      return { choices: [], error: 'Enter at least one non-empty choice.' };
    }
    if (choices.length > projectLimits.enumValues) {
      return {
        choices: [],
        error: `Enter no more than ${projectLimits.enumValues} choices.`,
      };
    }
    if (new Set(choices).size !== choices.length) {
      return { choices: [], error: 'Choices must be unique.' };
    }
    if (choices.some((choice) => !identifierSchema.safeParse(choice).success)) {
      return {
        choices: [],
        error: `Start each choice with a letter, then use letters, numbers, or underscores (max ${projectLimits.identifierLength} characters).`,
      };
    }
    return { choices, error: undefined };
  }

  function saveEnumChoices(field: Field) {
    const value =
      enumDrafts[field.id] ??
      (field.type === 'enum' ? field.enumValues.join(', ') : '');
    const parsed = parseEnumChoices(value);
    if (parsed.error) {
      const error = parsed.error;
      setEnumErrors((errors) => ({ ...errors, [field.id]: error }));
      return;
    }

    if (field.type === 'enum') {
      const currentDefault =
        'defaultValue' in field ? field.defaultValue : undefined;
      updateField(field.id, {
        enumValues: parsed.choices,
        defaultValue:
          currentDefault !== undefined &&
          parsed.choices.includes(currentDefault)
            ? currentDefault
            : undefined,
      } as Partial<Field>);
    } else {
      updateField(field.id, {
        type: 'enum',
        enumValues: parsed.choices,
      } as Partial<Field>);
    }
    clearEnumDraft(field.id);
  }

  function defaultValueText(field: Field) {
    if (field.type === 'boolean') {
      return 'defaultValue' in field && field.defaultValue !== undefined
        ? String(field.defaultValue)
        : 'unset';
    }

    if (field.type === 'json') {
      return 'defaultValue' in field && field.defaultValue !== undefined
        ? (JSON.stringify(field.defaultValue) ?? '')
        : '';
    }

    return 'defaultValue' in field && field.defaultValue !== undefined
      ? String(field.defaultValue)
      : '';
  }

  function updateDefaultValue(field: Field, value: string) {
    if (field.type === 'number') {
      setNumberDrafts((drafts) => ({ ...drafts, [field.id]: value }));
      if (value === '') {
        updateField(field.id, { defaultValue: undefined } as Partial<Field>);
      }
    } else if (field.type === 'boolean') {
      updateField(field.id, {
        defaultValue: value === 'unset' ? undefined : value === 'true',
      } as Partial<Field>);
    } else if (field.type === 'string') {
      updateField(field.id, { defaultValue: value } as Partial<Field>);
    } else if (field.type === 'enum') {
      updateField(field.id, {
        defaultValue: value === '' ? undefined : value,
      } as Partial<Field>);
    } else if (field.type === 'date') {
      setDateDrafts((drafts) => ({ ...drafts, [field.id]: value }));
      setDateErrors((errors) =>
        Object.fromEntries(
          Object.entries(errors).filter(([key]) => key !== field.id),
        ),
      );
    } else {
      setJsonDrafts((drafts) => ({ ...drafts, [field.id]: value }));
      setJsonErrors((errors) =>
        Object.fromEntries(
          Object.entries(errors).filter(([key]) => key !== field.id),
        ),
      );
      if (value === '') {
        updateField(field.id, { defaultValue: undefined } as Partial<Field>);
      }
    }
  }

  function commitNumberDraft(fieldId: string) {
    const value = numberDrafts[fieldId];
    if (value === undefined) return;

    const isCompleteNumber =
      /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value);
    if (isCompleteNumber) {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) {
        updateField(fieldId, { defaultValue: parsed } as Partial<Field>);
      }
    }

    clearNumberDraft(fieldId);
  }

  function commitJsonDraft(fieldId: string) {
    const value = jsonDrafts[fieldId];
    if (value === undefined) return;
    if (value === '') {
      clearJsonDraft(fieldId);
      return;
    }

    let parsedValue: unknown;
    try {
      parsedValue = JSON.parse(value);
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      setJsonErrors((errors) => ({ ...errors, [fieldId]: error.message }));
      return;
    }

    updateField(fieldId, { defaultValue: parsedValue } as Partial<Field>);
    clearJsonDraft(fieldId);
  }

  function commitDateDraft(field: Field) {
    const value = dateDrafts[field.id];
    if (value === undefined) return;
    if (value === '') {
      updateField(field.id, { defaultValue: undefined } as Partial<Field>);
      clearDateDraft(field.id);
      return;
    }

    const result = fieldSchema.safeParse({ ...field, defaultValue: value });
    if (!result.success) {
      setDateErrors((errors) => ({
        ...errors,
        [field.id]: 'Enter "now" or an ISO 8601 date-time.',
      }));
      return;
    }

    updateField(field.id, { defaultValue: value } as Partial<Field>);
    clearDateDraft(field.id);
  }

  return (
    <div
      style={{
        minWidth: '260px',
        border:
          validationIssues.length > 0
            ? '2px solid #dc2626'
            : '1px solid #cbd5e1',
        borderRadius: '12px',
        background: '#ffffff',
        boxShadow: '0 6px 18px rgba(15, 23, 42, 0.08)',
        position: 'relative',
      }}
    >
      <Handle type="target" position={Position.Left} id="target" />
      <Handle type="source" position={Position.Right} id="source" />
      <div style={{ overflow: 'hidden', borderRadius: '11px' }}>
        {validationIssues.length > 0 && (
          <ul
            aria-label="Model validation errors"
            role="status"
            style={{
              margin: 0,
              padding: '8px 12px',
              color: '#b91c1c',
              background: '#fef2f2',
            }}
          >
            {validationIssues.map((message, index) => (
              <li key={`${index}-${message}`}>{message}</li>
            ))}
          </ul>
        )}
        <div
          style={{
            background: '#f8fafc',
            borderBottom: '1px solid #e2e8f0',
            padding: '8px 12px',
            fontWeight: 700,
            color: '#0f172a',
          }}
        >
          <input
            className="nodrag"
            aria-label="Model name"
            value={data.model.name}
            onFocus={() => store.undoManager.stopCapturing()}
            onBlur={() => store.undoManager.stopCapturing()}
            onChange={(event) =>
              store.updateModel(id, { name: event.target.value })
            }
            style={{
              width: '100%',
              border: 0,
              background: 'transparent',
              fontWeight: 700,
            }}
          />
        </div>

        <div style={{ padding: '8px 12px 12px' }}>
          {fields.length === 0 ? (
            <div style={{ color: '#64748b', padding: '8px 0' }}>
              No fields yet
            </div>
          ) : (
            <ul style={{ margin: 0, padding: 0, listStyle: 'none' }}>
              {fields.map((field) => (
                <li
                  key={field.id}
                  style={{
                    display: 'grid',
                    gap: '8px',
                    padding: '8px 0',
                    borderBottom: '1px solid #e2e8f0',
                  }}
                >
                  <label
                    style={{ display: 'grid', gap: '4px', fontSize: '12px' }}
                  >
                    <span>Field name</span>
                    <input
                      className="nodrag"
                      aria-label="Field name"
                      value={field.name}
                      onFocus={() => store.undoManager.stopCapturing()}
                      onBlur={() => store.undoManager.stopCapturing()}
                      onChange={(event) =>
                        updateField(field.id, {
                          name: event.target.value,
                        } as Partial<Field>)
                      }
                      style={{ padding: '6px 8px' }}
                    />
                  </label>

                  <label
                    style={{ display: 'grid', gap: '4px', fontSize: '12px' }}
                  >
                    <span>Field type</span>
                    <select
                      className="nodrag"
                      aria-label="Field type"
                      value={pendingEnumFields[field.id] ? 'enum' : field.type}
                      onChange={(event) => {
                        if (event.target.value === 'enum') {
                          setEnumDrafts((drafts) => ({
                            ...drafts,
                            [field.id]: '',
                          }));
                          setEnumErrors((errors) =>
                            Object.fromEntries(
                              Object.entries(errors).filter(
                                ([key]) => key !== field.id,
                              ),
                            ),
                          );
                          setPendingEnumFields((pending) => ({
                            ...pending,
                            [field.id]: true,
                          }));
                          return;
                        }

                        clearNumberDraft(field.id);
                        clearJsonDraft(field.id);
                        clearDateDraft(field.id);
                        clearEnumDraft(field.id);
                        updateField(field.id, {
                          type: event.target.value as FieldType,
                        } as Partial<Field>);
                      }}
                      style={{ padding: '6px 8px' }}
                    >
                      {FIELD_TYPES.map((type) => (
                        <option key={type} value={type}>
                          {type}
                        </option>
                      ))}
                    </select>
                  </label>

                  {(field.type === 'enum' || pendingEnumFields[field.id]) && (
                    <div style={{ display: 'grid', gap: '8px' }}>
                      <label
                        style={{
                          display: 'grid',
                          gap: '4px',
                          fontSize: '12px',
                        }}
                      >
                        <span>Enum choices (comma-separated)</span>
                        <input
                          className="nodrag"
                          aria-label="Enum choices"
                          value={
                            enumDrafts[field.id] ??
                            (field.type === 'enum'
                              ? field.enumValues.join(', ')
                              : '')
                          }
                          onChange={(event) => {
                            setEnumDrafts((drafts) => ({
                              ...drafts,
                              [field.id]: event.target.value,
                            }));
                            setEnumErrors((errors) =>
                              Object.fromEntries(
                                Object.entries(errors).filter(
                                  ([key]) => key !== field.id,
                                ),
                              ),
                            );
                          }}
                          style={{ padding: '6px 8px' }}
                        />
                      </label>
                      <button
                        className="nodrag"
                        type="button"
                        onClick={() => saveEnumChoices(field)}
                      >
                        {pendingEnumFields[field.id]
                          ? 'Convert to enum'
                          : 'Save enum choices'}
                      </button>
                      {enumErrors[field.id] && (
                        <span role="alert" style={{ color: '#b91c1c' }}>
                          {enumErrors[field.id]}
                        </span>
                      )}
                    </div>
                  )}

                  <label
                    style={{ display: 'grid', gap: '4px', fontSize: '12px' }}
                  >
                    <span>Default</span>
                    {field.type === 'boolean' ? (
                      <select
                        className="nodrag"
                        aria-label="Field default"
                        value={defaultValueText(field)}
                        style={{ padding: '6px 8px' }}
                        onChange={(event) =>
                          updateDefaultValue(field, event.target.value)
                        }
                      >
                        <option value="true">true</option>
                        <option value="false">false</option>
                        <option value="unset">unset</option>
                      </select>
                    ) : field.type === 'enum' ? (
                      <select
                        className="nodrag"
                        aria-label="Field default"
                        value={defaultValueText(field)}
                        style={{ padding: '6px 8px' }}
                        onChange={(event) =>
                          updateDefaultValue(field, event.target.value)
                        }
                      >
                        <option value="">unset</option>
                        {field.enumValues.map((value) => (
                          <option key={value} value={value}>
                            {value}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        className="nodrag"
                        aria-label="Field default"
                        value={
                          field.type === 'number'
                            ? (numberDrafts[field.id] ??
                              defaultValueText(field))
                            : field.type === 'json'
                              ? (jsonDrafts[field.id] ??
                                defaultValueText(field))
                              : field.type === 'date'
                                ? (dateDrafts[field.id] ??
                                  defaultValueText(field))
                                : defaultValueText(field)
                        }
                        onChange={(event) =>
                          updateDefaultValue(field, event.target.value)
                        }
                        onFocus={() => store.undoManager.stopCapturing()}
                        onBlur={() => {
                          store.undoManager.stopCapturing();
                          if (field.type === 'number') {
                            commitNumberDraft(field.id);
                          } else if (field.type === 'json') {
                            commitJsonDraft(field.id);
                          } else if (field.type === 'date') {
                            commitDateDraft(field);
                          }
                        }}
                        style={{ padding: '6px 8px' }}
                      />
                    )}
                    {field.type === 'json' && jsonErrors[field.id] && (
                      <span role="alert" style={{ color: '#b91c1c' }}>
                        Invalid JSON: {jsonErrors[field.id]}
                      </span>
                    )}
                    {field.type === 'date' && dateErrors[field.id] && (
                      <span role="alert" style={{ color: '#b91c1c' }}>
                        {dateErrors[field.id]}
                      </span>
                    )}
                  </label>

                  <div
                    style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}
                  >
                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px',
                      }}
                    >
                      <input
                        className="nodrag"
                        type="checkbox"
                        checked={field.required}
                        onChange={(event) =>
                          updateField(field.id, {
                            required: event.target.checked,
                          })
                        }
                      />
                      Required
                    </label>
                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px',
                      }}
                    >
                      <input
                        className="nodrag"
                        type="checkbox"
                        checked={field.unique}
                        onChange={(event) =>
                          updateField(field.id, {
                            unique: event.target.checked,
                          })
                        }
                      />
                      Unique
                    </label>
                  </div>

                  <button
                    className="nodrag"
                    type="button"
                    onClick={() => removeField(field.id)}
                    style={{ justifySelf: 'start' }}
                  >
                    Remove field
                  </button>
                </li>
              ))}
            </ul>
          )}

          <button
            className="nodrag"
            type="button"
            onClick={addField}
            style={{ marginTop: '8px', width: '100%' }}
          >
            Add field
          </button>
        </div>
      </div>
    </div>
  );
}
