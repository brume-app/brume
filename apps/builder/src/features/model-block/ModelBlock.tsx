import type { Field, FieldType, Model } from '@brume/shared';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { useReactFlow } from '@xyflow/react';

export type { Field as ModelField, FieldType } from '@brume/shared';

/** Field types available in the model editor. */
export const FIELD_TYPES = [
  'string',
  'number',
  'boolean',
  'date',
  'json',
  'enum',
] as const satisfies readonly FieldType[];

type StringField = Extract<Field, { type: 'string' }>;

/** Builder-only validation settings that are not part of the exchange format. */
export type ModelValidation = {
  min?: number;
  max?: number;
  regex?: string;
};

type ModelEditorState = {
  softDelete?: boolean;
  validationByFieldId?: Record<string, ModelValidation>;
};

/** Shared model data with optional builder-only editing state. */
export type ModelNodeData = Model & {
  editor?: ModelEditorState;
  validationIssues?: string[];
};

/** A model block node rendered on the canvas. */
export type ModelNode = Node<ModelNodeData, 'model'>;

/** Creates a model field with the shared string-field shape. */
export function createField(
  overrides: Partial<Omit<StringField, 'id'>> = {},
): StringField {
  return {
    id: crypto.randomUUID(),
    name: 'newField',
    type: 'string',
    required: false,
    unique: false,
    ...overrides,
  };
}

function changeFieldType(field: Field, type: FieldType): Field {
  const shared = {
    id: field.id,
    name: field.name,
    required: field.required,
    unique: field.unique,
  };

  switch (type) {
    case 'string':
    case 'number':
    case 'boolean':
    case 'date':
    case 'json':
      return { ...shared, type };
    case 'enum':
      return { ...shared, type, enumValues: ['VALUE'] };
  }
}

function fieldDefaultValue(field: Field): string {
  if (field.defaultValue === undefined) {
    return '';
  }

  if (field.type === 'json') {
    return JSON.stringify(field.defaultValue) ?? '';
  }

  return String(field.defaultValue);
}

function updateDefaultValue(field: Field, value: string): Field {
  const shared = {
    id: field.id,
    name: field.name,
    required: field.required,
    unique: field.unique,
  };

  switch (field.type) {
    case 'string':
      return value === ''
        ? { ...shared, type: field.type }
        : { ...shared, type: field.type, defaultValue: value };
    case 'number': {
      if (value === '') return { ...shared, type: field.type };
      const numberValue = Number(value);
      return Number.isFinite(numberValue)
        ? { ...shared, type: field.type, defaultValue: numberValue }
        : field;
    }
    case 'boolean':
      return value === ''
        ? { ...shared, type: field.type }
        : { ...shared, type: field.type, defaultValue: value === 'true' };
    case 'date':
      return value === ''
        ? { ...shared, type: field.type }
        : { ...shared, type: field.type, defaultValue: value };
    case 'json':
      if (value === '') return { ...shared, type: field.type };
      try {
        return {
          ...shared,
          type: field.type,
          defaultValue: JSON.parse(value) as Exclude<
            Extract<Field, { type: 'json' }>['defaultValue'],
            undefined
          >,
        };
      } catch {
        return field;
      }
    case 'enum':
      return value === ''
        ? { ...field, defaultValue: undefined }
        : { ...field, defaultValue: value };
  }
}

function updateEnumValues(
  field: Extract<Field, { type: 'enum' }>,
  value: string,
) {
  const enumValues = value
    .split(',')
    .map((enumValue) => enumValue.trim())
    .filter(Boolean);

  return {
    ...field,
    enumValues,
    defaultValue: enumValues.includes(field.defaultValue ?? '')
      ? field.defaultValue
      : undefined,
  };
}

/** Editable model block whose data matches the shared project format. */
export function ModelBlock({ data, id }: NodeProps<ModelNode>) {
  const { updateNodeData } = useReactFlow<ModelNode>();
  const hasValidationIssues = (data.validationIssues?.length ?? 0) > 0;

  function updateFields(update: (currentFields: Field[]) => Field[]) {
    updateNodeData(id, (node) => ({
      fields: update(node.data.fields),
    }));
  }

  function updateField(fieldId: string, update: (field: Field) => Field) {
    updateFields((currentFields) =>
      currentFields.map((field) =>
        field.id === fieldId ? update(field) : field,
      ),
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
    updateNodeData(id, (node) => ({
      editor: {
        ...node.data.editor,
        validationByFieldId: {
          ...node.data.editor?.validationByFieldId,
          [fieldId]: {
            ...node.data.editor?.validationByFieldId?.[fieldId],
            [key]: value,
          },
        },
      },
    }));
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
            value={data.name}
            onChange={(event) =>
              updateNodeData(id, { name: event.target.value })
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
              checked={data.editor?.softDelete ?? false}
              onChange={(event) =>
                updateNodeData(id, (node) => ({
                  editor: {
                    ...node.data.editor,
                    softDelete: event.target.checked,
                  },
                }))
              }
            />
            Soft delete
          </label>
        </div>

        {hasValidationIssues && (
          <ul
            aria-label="Model validation errors"
            role="alert"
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
          {data.fields.length === 0 ? (
            <div style={{ color: '#64748b', padding: '8px 0' }}>
              No fields yet
            </div>
          ) : (
            <ul style={{ margin: 0, padding: 0, listStyle: 'none' }}>
              {data.fields.map((field) => (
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
                        updateField(field.id, (currentField) => ({
                          ...currentField,
                          name: event.target.value,
                        }))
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
                        updateField(field.id, (currentField) =>
                          changeFieldType(
                            currentField,
                            event.target.value as FieldType,
                          ),
                        )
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

                  {field.type === 'enum' && (
                    <label
                      style={{ display: 'grid', gap: '4px', fontSize: '12px' }}
                    >
                      <span>Enum values</span>
                      <input
                        aria-label="Enum values"
                        className="nodrag"
                        value={field.enumValues.join(', ')}
                        onChange={(event) =>
                          updateField(field.id, (currentField) =>
                            currentField.type === 'enum'
                              ? updateEnumValues(
                                  currentField,
                                  event.target.value,
                                )
                              : currentField,
                          )
                        }
                        style={{ padding: '6px 8px' }}
                      />
                    </label>
                  )}

                  <label
                    style={{ display: 'grid', gap: '4px', fontSize: '12px' }}
                  >
                    <span>Default</span>
                    {field.type === 'boolean' ? (
                      <select
                        aria-label="Field default"
                        className="nodrag"
                        value={fieldDefaultValue(field)}
                        onChange={(event) =>
                          updateField(field.id, (currentField) =>
                            updateDefaultValue(
                              currentField,
                              event.target.value,
                            ),
                          )
                        }
                        style={{ padding: '6px 8px' }}
                      >
                        <option value="">No default</option>
                        <option value="true">true</option>
                        <option value="false">false</option>
                      </select>
                    ) : field.type === 'enum' ? (
                      <select
                        aria-label="Field default"
                        className="nodrag"
                        value={fieldDefaultValue(field)}
                        onChange={(event) =>
                          updateField(field.id, (currentField) =>
                            updateDefaultValue(
                              currentField,
                              event.target.value,
                            ),
                          )
                        }
                        style={{ padding: '6px 8px' }}
                      >
                        <option value="">No default</option>
                        {field.enumValues.map((enumValue) => (
                          <option key={enumValue} value={enumValue}>
                            {enumValue}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        className="nodrag"
                        aria-label="Field default"
                        value={fieldDefaultValue(field)}
                        onChange={(event) =>
                          updateField(field.id, (currentField) =>
                            updateDefaultValue(
                              currentField,
                              event.target.value,
                            ),
                          )
                        }
                        style={{ padding: '6px 8px' }}
                      />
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
                          updateField(field.id, (currentField) => ({
                            ...currentField,
                            required: event.target.checked,
                          }))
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
                          updateField(field.id, (currentField) => ({
                            ...currentField,
                            unique: event.target.checked,
                          }))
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
                            data.editor?.validationByFieldId?.[field.id]?.min ??
                            ''
                          }
                          onChange={(event) =>
                            updateValidation(
                              field.id,
                              'min',
                              event.target.value === ''
                                ? undefined
                                : Number(event.target.value),
                            )
                          }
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
                            data.editor?.validationByFieldId?.[field.id]?.max ??
                            ''
                          }
                          onChange={(event) =>
                            updateValidation(
                              field.id,
                              'max',
                              event.target.value === ''
                                ? undefined
                                : Number(event.target.value),
                            )
                          }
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
                            value={
                              data.editor?.validationByFieldId?.[field.id]
                                ?.regex ?? ''
                            }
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
