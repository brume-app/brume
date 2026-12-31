import {
  fieldSchema,
  identifierSchema,
  projectLimits,
  type Field,
  type FieldType,
  type Model,
} from '@brume/shared';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { useEffect, useRef, useState } from 'react';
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
 * The node carries the shared exchange-format model without a canvas-specific
 * field representation.
 */
export type ModelNodeData = {
  model: Model;
  validationIssues?: string[];
};

/**
 * A model block node rendered on the canvas.
 *
 * @remarks
 * The node type is canvas-specific; its model data follows the shared project
 * schema.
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
const COMPLETE_NUMBER_PATTERN =
  /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/;

function hasFiniteJsonNumbers(value: unknown): boolean {
  if (typeof value === 'number') return Number.isFinite(value);
  if (Array.isArray(value)) return value.every(hasFiniteJsonNumbers);
  if (value !== null && typeof value === 'object') {
    return Object.values(value).every(hasFiniteJsonNumbers);
  }
  return true;
}

export function ModelBlock({ data, id }: NodeProps<ModelNode>) {
  const store = useProjectStore();
  const fields = data.model.fields;
  const hasValidationIssues = (data.validationIssues?.length ?? 0) > 0;
  const [modelNameDraft, setModelNameDraft] = useState<string | undefined>();
  const [modelNameError, setModelNameError] = useState<string | undefined>();
  const [numberDrafts, setNumberDrafts] = useState<Record<string, string>>({});
  const [numberErrors, setNumberErrors] = useState<Record<string, string>>({});
  const [validationDrafts, setValidationDrafts] = useState<
    Record<string, string>
  >({});
  const [jsonDrafts, setJsonDrafts] = useState<Record<string, string>>({});
  const [jsonErrors, setJsonErrors] = useState<Record<string, string>>({});
  const [dateDrafts, setDateDrafts] = useState<Record<string, string>>({});
  const [dateErrors, setDateErrors] = useState<Record<string, string>>({});
  const [enumDrafts, setEnumDrafts] = useState<Record<string, string>>({});
  const [enumErrors, setEnumErrors] = useState<Record<string, string>>({});
  const [pendingEnumFields, setPendingEnumFields] = useState<
    Record<string, boolean>
  >({});
  const storedDefaults = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    const current = new Map<string, string>();
    for (const field of fields) {
      if (field.type === 'date') {
        current.set(field.id, `date:${field.defaultValue ?? ''}`);
      } else if (field.type === 'json') {
        current.set(
          field.id,
          `json:${JSON.stringify(field.defaultValue) ?? ''}`,
        );
      }
    }

    const previous = storedDefaults.current;
    const changed = new Set(
      [...previous.keys()].filter(
        (fieldId) => current.get(fieldId) !== previous.get(fieldId),
      ),
    );
    for (const [fieldId, value] of current) {
      if (previous.has(fieldId) && previous.get(fieldId) !== value) {
        changed.add(fieldId);
      }
    }
    if (changed.size > 0) {
      setDateDrafts((drafts) =>
        Object.fromEntries(
          Object.entries(drafts).filter(([fieldId]) => !changed.has(fieldId)),
        ),
      );
      setDateErrors((errors) =>
        Object.fromEntries(
          Object.entries(errors).filter(([fieldId]) => !changed.has(fieldId)),
        ),
      );
      setJsonDrafts((drafts) =>
        Object.fromEntries(
          Object.entries(drafts).filter(([fieldId]) => !changed.has(fieldId)),
        ),
      );
      setJsonErrors((errors) =>
        Object.fromEntries(
          Object.entries(errors).filter(([fieldId]) => !changed.has(fieldId)),
        ),
      );
    }
    storedDefaults.current = current;
  }, [fields]);

  function addField() {
    store.addField(id, createField());
  }

  function removeField(fieldId: string) {
    store.removeField(id, fieldId);
  }

  function updateField(fieldId: string, changes: Partial<Field>) {
    store.updateField(id, fieldId, changes);
  }

  function updateModelName(value: string) {
    const result = identifierSchema.safeParse(value);
    if (!result.success) {
      setModelNameDraft(value);
      setModelNameError(
        `Use a valid identifier (letters, numbers, or underscores; max ${projectLimits.identifierLength} characters).`,
      );
      return;
    }

    setModelNameDraft(undefined);
    setModelNameError(undefined);
    store.updateModel(id, { name: value });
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
      setNumberErrors((errors) =>
        Object.fromEntries(
          Object.entries(errors).filter(([key]) => key !== field.id),
        ),
      );
      if (value === '') {
        updateField(field.id, { defaultValue: undefined } as Partial<Field>);
      }
    } else if (field.type === 'boolean') {
      updateField(field.id, {
        defaultValue: value === 'unset' ? undefined : value === 'true',
      } as Partial<Field>);
    } else if (field.type === 'string') {
      updateField(field.id, {
        defaultValue: value === '' ? undefined : value,
      } as Partial<Field>);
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
    if (value === '') {
      clearNumberDraft(fieldId);
      setNumberErrors((errors) =>
        Object.fromEntries(
          Object.entries(errors).filter(([key]) => key !== fieldId),
        ),
      );
      updateField(fieldId, { defaultValue: undefined } as Partial<Field>);
      return;
    }

    const isCompleteNumber = COMPLETE_NUMBER_PATTERN.test(value);
    if (isCompleteNumber) {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) {
        clearNumberDraft(fieldId);
        setNumberErrors((errors) =>
          Object.fromEntries(
            Object.entries(errors).filter(([key]) => key !== fieldId),
          ),
        );
        updateField(fieldId, { defaultValue: parsed } as Partial<Field>);
        return;
      }
    }

    setNumberErrors((errors) => ({
      ...errors,
      [fieldId]: 'Enter a valid finite number.',
    }));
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

    if (!hasFiniteJsonNumbers(parsedValue)) {
      setJsonErrors((errors) => ({
        ...errors,
        [fieldId]: 'JSON numbers must be finite.',
      }));
      return;
    }

    clearJsonDraft(fieldId);
    updateField(fieldId, { defaultValue: parsedValue } as Partial<Field>);
  }

  function commitDateDraft(field: Field) {
    const value = dateDrafts[field.id];
    if (value === undefined) return;
    if (value === '') {
      clearDateDraft(field.id);
      updateField(field.id, { defaultValue: undefined } as Partial<Field>);
      return;
    }

    const result = fieldSchema.safeParse({
      ...field,
      name: 'DefaultValue',
      defaultValue: value,
    });
    if (!result.success) {
      setDateErrors((errors) => ({
        ...errors,
        [field.id]: 'Enter "now" or an ISO 8601 date-time.',
      }));
      return;
    }

    clearDateDraft(field.id);
    updateField(field.id, { defaultValue: value } as Partial<Field>);
  }

  function updateStringValidation(
    fieldId: string,
    key: 'minLength' | 'maxLength' | 'pattern',
    value: number | string | undefined,
  ) {
    const field = fields.find((candidate) => candidate.id === fieldId);
    if (!field || field.type !== 'string') return;

    const validation = Object.fromEntries(
      Object.entries(field.validation ?? {}).filter(
        ([validationKey]) => validationKey !== key,
      ),
    );
    if (key === 'pattern') {
      if (typeof value === 'string' && value !== '') {
        validation.pattern = value;
      }
    } else if (typeof value === 'number') {
      validation[key] = value;
    }

    store.updateField(id, fieldId, {
      validation: Object.keys(validation).length > 0 ? validation : undefined,
    } as Partial<Field>);
  }

  function updateNumberValidation(
    fieldId: string,
    key: 'min' | 'max',
    value: number | undefined,
  ) {
    const field = fields.find((candidate) => candidate.id === fieldId);
    if (!field || field.type !== 'number') return;

    const validation = Object.fromEntries(
      Object.entries(field.validation ?? {}).filter(
        ([validationKey]) => validationKey !== key,
      ),
    );
    if (value !== undefined) validation[key] = value;

    store.updateField(id, fieldId, {
      validation: Object.keys(validation).length > 0 ? validation : undefined,
    } as Partial<Field>);
  }

  function updateNumberValidationDraft(
    fieldId: string,
    key: 'min' | 'max',
    value: string,
  ) {
    setValidationDrafts((drafts) => ({
      ...drafts,
      [`${fieldId}:${key}`]: value,
    }));
    if (value === '') {
      updateNumberValidation(fieldId, key, undefined);
    } else if (COMPLETE_NUMBER_PATTERN.test(value)) {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) updateNumberValidation(fieldId, key, parsed);
    }
  }

  function clearNumberValidationDraft(fieldId: string, key: 'min' | 'max') {
    setValidationDrafts((drafts) =>
      Object.fromEntries(
        Object.entries(drafts).filter(
          ([draftKey]) => draftKey !== `${fieldId}:${key}`,
        ),
      ),
    );
  }

  return (
    <div
      style={{
        minWidth: '260px',
        border: hasValidationIssues ? '2px solid #dc2626' : '1px solid #cbd5e1',
        borderRadius: '12px',
        background: '#ffffff',
        boxShadow: '0 6px 18px rgba(15, 23, 42, 0.08)',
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
            value={modelNameDraft ?? data.model.name}
            onFocus={() => store.undoManager.stopCapturing()}
            onBlur={() => store.undoManager.stopCapturing()}
            onChange={(event) => updateModelName(event.target.value)}
            style={{
              width: '100%',
              border: 0,
              background: 'transparent',
              fontWeight: 700,
            }}
          />
          {modelNameError && (
            <span role="alert" style={{ color: '#b91c1c', fontSize: '12px' }}>
              {modelNameError}
            </span>
          )}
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
              checked={data.model.softDelete ?? false}
              onChange={(event) =>
                store.updateModel(id, { softDelete: event.target.checked })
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
                        if (event.target.value === field.type) {
                          if (pendingEnumFields[field.id]) {
                            clearEnumDraft(field.id);
                          }
                          return;
                        }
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
                    {field.type === 'number' && numberErrors[field.id] && (
                      <span role="alert" style={{ color: '#b91c1c' }}>
                        {numberErrors[field.id]}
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

                  {field.type === 'string' && (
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
                        <span>Minimum length</span>
                        <input
                          className="nodrag"
                          type="number"
                          aria-label="Minimum length"
                          min={0}
                          step={1}
                          value={field.validation?.minLength ?? ''}
                          onChange={(event) =>
                            updateStringValidation(
                              field.id,
                              'minLength',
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
                        <span>Maximum length</span>
                        <input
                          className="nodrag"
                          type="number"
                          aria-label="Maximum length"
                          min={0}
                          step={1}
                          value={field.validation?.maxLength ?? ''}
                          onChange={(event) =>
                            updateStringValidation(
                              field.id,
                              'maxLength',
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
                        <span>Regular expression</span>
                        <input
                          className="nodrag"
                          aria-label="Regular expression"
                          value={field.validation?.pattern ?? ''}
                          onChange={(event) =>
                            updateStringValidation(
                              field.id,
                              'pattern',
                              event.target.value || undefined,
                            )
                          }
                          style={{ padding: '6px 8px' }}
                        />
                      </label>
                    </fieldset>
                  )}

                  {field.type === 'number' && (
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
                        <span>Minimum value</span>
                        <input
                          className="nodrag"
                          inputMode="decimal"
                          aria-label="Minimum value"
                          value={
                            validationDrafts[`${field.id}:min`] ??
                            String(field.validation?.min ?? '')
                          }
                          onChange={(event) =>
                            updateNumberValidationDraft(
                              field.id,
                              'min',
                              event.target.value,
                            )
                          }
                          onBlur={() =>
                            clearNumberValidationDraft(field.id, 'min')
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
                        <span>Maximum value</span>
                        <input
                          className="nodrag"
                          inputMode="decimal"
                          aria-label="Maximum value"
                          value={
                            validationDrafts[`${field.id}:max`] ??
                            String(field.validation?.max ?? '')
                          }
                          onChange={(event) =>
                            updateNumberValidationDraft(
                              field.id,
                              'max',
                              event.target.value,
                            )
                          }
                          onBlur={() =>
                            clearNumberValidationDraft(field.id, 'max')
                          }
                          style={{ padding: '6px 8px' }}
                        />
                      </label>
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
