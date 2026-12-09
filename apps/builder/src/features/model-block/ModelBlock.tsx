import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { useReactFlow } from '@xyflow/react';
import { useState } from 'react';

/** Supported field types for model fields. */
export const FIELD_TYPES = [
  'string',
  'number',
  'boolean',
  'date',
  'json',
  'enum',
] as const;

/** A field type supported by the model editor. */
export type FieldType = (typeof FIELD_TYPES)[number];

/**
 * A single field defined inside a model.
 *
 * @remarks
 * The field shape matches the canvas editor contract until the shared exchange
 * format is finalized by the generator work.
 */
export type ModelField = {
  id: string;
  name: string;
  type: FieldType;
  required: boolean;
  unique: boolean;
  defaultValue: string;
  validation?: {
    min?: number;
    max?: number;
    regex?: string;
  };
};

/**
 * Data carried by a model node in the canvas.
 *
 * @remarks
 * The model name is shown in the node title and the field list defines the
 * structure we will eventually align with the shared generator contract.
 */
export type ModelNodeData = {
  label: string;
  fields: ModelField[];
  softDelete?: boolean;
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
export function createField(
  overrides: Partial<Omit<ModelField, 'id'>> = {},
): ModelField {
  return {
    id: crypto.randomUUID(),
    name: 'newField',
    type: 'string',
    required: false,
    unique: false,
    defaultValue: '',
    ...overrides,
  };
}

/**
 * Visual editor for a model and its fields.
 *
 * @remarks
 * This is the first editable form for the model block, allowing users to add,
 * remove and configure the fields that the generator will later consume.
 */
export function ModelBlock({ data, id }: NodeProps<ModelNode>) {
  const { updateNodeData } = useReactFlow<ModelNode>();
  const fields = data.fields;
  const hasValidationIssues = (data.validationIssues?.length ?? 0) > 0;
  const [numberValidationDrafts, setNumberValidationDrafts] = useState<
    Record<string, { min?: string; max?: string }>
  >({});

  function clearNumberValidationDraft(
    fieldId: string,
    key?: 'min' | 'max',
  ) {
    setNumberValidationDrafts((drafts) => {
      const current = drafts[fieldId];
      if (!current) return drafts;
      if (!key) {
        const { [fieldId]: _, ...rest } = drafts;
        return rest;
      }
      const { [key]: _removed, ...remaining } = current;
      if (Object.keys(remaining).length === 0) {
        const { [fieldId]: __, ...rest } = drafts;
        return rest;
      }
      return { ...drafts, [fieldId]: remaining };
    });
  }

  function updateFields(update: (currentFields: ModelField[]) => ModelField[]) {
    updateNodeData(id, (node) => ({
      fields: update(node.data.fields),
    }));
  }

  function updateField(fieldId: string, changes: Partial<ModelField>) {
    updateFields((currentFields) =>
      currentFields.map((field) => {
        if (field.id !== fieldId) return field;

        const nextField = { ...field, ...changes };
        if (changes.type) {
          if (changes.type === 'string') {
            nextField.validation = {
              min: field.validation?.min,
              max: field.validation?.max,
              regex: field.validation?.regex,
            };
          } else if (changes.type === 'number') {
            nextField.validation = {
              min: field.validation?.min,
              max: field.validation?.max,
            };
          } else {
            nextField.validation = undefined;
          }
          if (changes.type !== field.type) nextField.defaultValue = '';
        }

        return nextField;
      }),
    );
  }

  function addField() {
    updateFields((currentFields) => [...currentFields, createField()]);
  }

  function removeField(fieldId: string) {
    updateFields((currentFields) =>
      currentFields.filter((field) => field.id !== fieldId),
    );
  }

  function updateValidation(
    fieldId: string,
    key: 'min' | 'max' | 'regex',
    value: number | string | undefined,
  ) {
    if (key === 'min' || key === 'max') {
      if (value !== undefined) {
        clearNumberValidationDraft(fieldId, key);
        updateFields((currentFields) =>
          currentFields.map((field) =>
            field.id === fieldId
              ? {
                  ...field,
                  validation: { ...field.validation, [key]: value },
                }
              : field,
          ),
        );
      } else {
        setNumberValidationDrafts((drafts) => ({
          ...drafts,
          [fieldId]: { ...drafts[fieldId], [key]: undefined },
        }));
      }
    } else {
      updateFields((currentFields) =>
        currentFields.map((field) =>
          field.id === fieldId
            ? {
                ...field,
                validation: { ...field.validation, [key]: value },
              }
            : field,
        ),
      );
    }
  }

  return (
    <div
      style={{
        minWidth: '260px',
        border: hasValidationIssues ? '2px solid #dc2626' : '1px solid #cbd5e1',
        borderRadius: '12px',
        background: '#ffffff',
        boxShadow: hasValidationIssues
          ? '0 0 0 2px rgba(220, 38, 38, 0.16)'
          : '0 6px 18px rgba(15, 23, 42, 0.08)',
        position: 'relative',
      }}
    >
      <Handle type="target" position={Position.Left} id="target" />
      <Handle type="source" position={Position.Right} id="source" />
      <div style={{ overflow: 'hidden', borderRadius: '11px' }}>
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
            value={data.label}
            onChange={(event) =>
              updateNodeData(id, { label: event.target.value })
            }
            style={{
              width: '100%',
              padding: 0,
              border: 0,
              background: 'transparent',
              color: 'inherit',
              font: 'inherit',
            }}
          />
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '12px',
              fontWeight: 400,
            }}
          >
            <input
              className="nodrag"
              type="checkbox"
              aria-label="Soft delete"
              checked={data.softDelete ?? false}
              onChange={(event) =>
                updateNodeData(id, { softDelete: event.target.checked })
              }
            />
            Soft delete
          </label>
        </div>

        {hasValidationIssues && (
          <ul
            aria-label="Model validation errors"
            role="status"
            style={{
              color: '#b91c1c',
              margin: '0 12px 8px',
              paddingLeft: '18px',
            }}
          >
            {data.validationIssues?.map((message, index) => (
              <li key={`${index}-${message}`}>{message}</li>
            ))}
          </ul>
        )}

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
                      onChange={(event) =>
                        updateField(field.id, { name: event.target.value })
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
                      value={field.type}
                      onChange={(event) =>
                        updateField(field.id, {
                          type: event.target.value as FieldType,
                        })
                      }
                      style={{ padding: '6px 8px' }}
                    >
                      {FIELD_TYPES.map((type) => (
                        <option key={type} value={type}>
                          {type}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label
                    style={{ display: 'grid', gap: '4px', fontSize: '12px' }}
                  >
                    <span>Default</span>
                    <input
                      className="nodrag"
                      aria-label="Field default"
                      value={field.defaultValue}
                      onChange={(event) =>
                        updateField(field.id, {
                          defaultValue: event.target.value,
                        })
                      }
                      style={{ padding: '6px 8px' }}
                    />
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

                  {(field.type === 'string' || field.type === 'number') && (
                    <fieldset
                      style={{
                        display: 'grid',
                        gap: '8px',
                        border: '1px solid #e2e8f0',
                        padding: '8px',
                      }}
                    >
                      <legend>Validation</legend>
                      <label
                        style={{
                          display: 'grid',
                          gap: '4px',
                          fontSize: '12px',
                        }}
                      >
                        <span>
                          {field.type === 'string'
                            ? 'Minimum length'
                            : 'Minimum value'}
                        </span>
                        <input
                          className="nodrag"
                          type="number"
                          aria-label={
                            field.type === 'string'
                              ? 'Minimum length'
                              : 'Minimum value'
                          }
                          min={field.type === 'string' ? 0 : undefined}
                          step={field.type === 'string' ? 1 : 'any'}
                          value={
                            field.type === 'number'
                              ? numberValidationDrafts[field.id]?.min ??
                                field.validation?.min ??
                                ''
                              : field.validation?.min ?? ''
                          }
                          onChange={(event) => {
                            if (field.type === 'number') {
                              const value = event.target.value;
                              setNumberValidationDrafts((drafts) => ({
                                ...drafts,
                                [field.id]: {
                                  ...drafts[field.id],
                                  min: value === '' ? undefined : value,
                                },
                              }));
                            } else {
                              updateValidation(
                                field.id,
                                'min',
                                event.target.value === ''
                                  ? undefined
                                  : Number(event.target.value),
                              );
                            }
                          }}
                          onBlur={() => {
                            if (field.type === 'number') {
                              const value = numberValidationDrafts[field.id]?.min;
                              if (value !== undefined && value !== '') {
                                const parsed = Number(value);
                                if (Number.isFinite(parsed)) {
                                  updateValidation(field.id, 'min', parsed);
                                } else {
                                  clearNumberValidationDraft(field.id, 'min');
                                }
                              }
                            }
                          }}
                          style={{ padding: '6px 8px' }}
                        />
                      </label>
                      <label
                        style={{
                          display: 'grid',
                          gap: '4px',
                          fontSize: '12px',
                        }}
                      >
                        <span>
                          {field.type === 'string'
                            ? 'Maximum length'
                            : 'Maximum value'}
                        </span>
                        <input
                          className="nodrag"
                          type="number"
                          aria-label={
                            field.type === 'string'
                              ? 'Maximum length'
                              : 'Maximum value'
                          }
                          min={field.type === 'string' ? 0 : undefined}
                          step={field.type === 'string' ? 1 : 'any'}
                          value={
                            field.type === 'number'
                              ? numberValidationDrafts[field.id]?.max ??
                                field.validation?.max ??
                                ''
                              : field.validation?.max ?? ''
                          }
                          onChange={(event) => {
                            if (field.type === 'number') {
                              const value = event.target.value;
                              setNumberValidationDrafts((drafts) => ({
                                ...drafts,
                                [field.id]: {
                                  ...drafts[field.id],
                                  max: value === '' ? undefined : value,
                                },
                              }));
                            } else {
                              updateValidation(
                                field.id,
                                'max',
                                event.target.value === ''
                                  ? undefined
                                  : Number(event.target.value),
                              );
                            }
                          }}
                          onBlur={() => {
                            if (field.type === 'number') {
                              const value = numberValidationDrafts[field.id]?.max;
                              if (value !== undefined && value !== '') {
                                const parsed = Number(value);
                                if (Number.isFinite(parsed)) {
                                  updateValidation(field.id, 'max', parsed);
                                } else {
                                  clearNumberValidationDraft(field.id, 'max');
                                }
                              }
                            }
                          }}
                          style={{ padding: '6px 8px' }}
                        />
                      </label>
                      {field.type === 'string' && (
                        <label
                          style={{
                            display: 'grid',
                            gap: '4px',
                            fontSize: '12px',
                          }}
                        >
                          <span>Regular expression</span>
                          <input
                            className="nodrag"
                            aria-label="Regular expression"
                            value={field.validation?.regex ?? ''}
                            onChange={(event) =>
                              updateValidation(
                                field.id,
                                'regex',
                                event.target.value || undefined,
                              )
                            }
                            style={{ padding: '6px 8px' }}
                          />
                        </label>
                      )}
                    </fieldset>
                  )}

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
