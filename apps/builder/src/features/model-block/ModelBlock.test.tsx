import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { ReactFlowProvider, type NodeProps } from '@xyflow/react';
import { describe, expect, it } from 'vitest';
import type { Field } from '@brume/shared';
import { ProjectStore } from '../canvas/projectStore';
import {
  ProjectStoreContext,
  useProjectSnapshot,
} from '../canvas/projectStoreContext';
import { ModelBlock, type ModelNode } from './ModelBlock';

function renderModelBlock(fields: Field[] = []) {
  const store = new ProjectStore({
    version: 1,
    name: 'Test',
    models: [{ id: 'model-1', name: 'NewModel', fields }],
    relations: [],
    layout: { 'model-1': { x: 0, y: 0 } },
  });
  function ModelBlockHarness() {
    const project = useProjectSnapshot(store);
    const props: NodeProps<ModelNode> = {
      id: 'model-1',
      type: 'model',
      data: { model: project.models[0] },
      width: 180,
      height: 120,
      dragging: false,
      zIndex: 0,
      selectable: true,
      deletable: true,
      selected: false,
      draggable: true,
      isConnectable: true,
      positionAbsoluteX: 0,
      positionAbsoluteY: 0,
    };

    return <ModelBlock {...props} />;
  }

  return {
    store,
    ...render(
      <ProjectStoreContext.Provider value={store}>
        <ReactFlowProvider>
          <ModelBlockHarness />
        </ReactFlowProvider>
      </ProjectStoreContext.Provider>,
    ),
  };
}

describe('ModelBlock', () => {
  it('renders an empty state when the model has no fields', () => {
    renderModelBlock([]);

    expect(screen.getByDisplayValue('NewModel')).toBeInTheDocument();
    expect(screen.getByText('No fields yet')).toBeInTheDocument();
  });

  it('shows validation controls for string and number fields', () => {
    renderModelBlock([
      {
        id: 'field-1',
        name: 'name',
        type: 'string',
        required: false,
        unique: false,
        defaultValue: '',
      },
      {
        id: 'field-2',
        name: 'age',
        type: 'number',
        required: false,
        unique: false,
      },
    ]);

    expect(screen.getByLabelText('Minimum length')).toBeInTheDocument();
    expect(screen.getByLabelText('Maximum length')).toBeInTheDocument();
    expect(screen.getByLabelText('Regular expression')).toBeInTheDocument();
    expect(screen.getByLabelText('Minimum value')).toBeInTheDocument();
    expect(screen.getByLabelText('Maximum value')).toBeInTheDocument();
    expect(screen.getByLabelText('Soft delete')).toHaveClass('nodrag');
  });

  it('persists validation rules and soft-delete settings through the store', async () => {
    const user = userEvent.setup();
    const { store } = renderModelBlock([
      {
        id: 'field-name',
        name: 'name',
        type: 'string',
        required: false,
        unique: false,
      },
      {
        id: 'field-age',
        name: 'age',
        type: 'number',
        required: false,
        unique: false,
      },
    ]);

    await user.type(screen.getByLabelText('Minimum length'), '3');
    await user.type(screen.getByLabelText('Maximum length'), '12');
    fireEvent.change(screen.getByLabelText('Regular expression'), {
      target: { value: '^[A-Z]+$' },
    });
    await user.type(screen.getByLabelText('Minimum value'), '-2');
    await user.type(screen.getByLabelText('Maximum value'), '100');
    await user.click(screen.getByLabelText('Soft delete'));

    expect(store.getSnapshot().models[0]).toMatchObject({ softDelete: true });
    expect(store.getSnapshot().models[0].fields[0]).toMatchObject({
      validation: { minLength: 3, maxLength: 12, pattern: '^[A-Z]+$' },
    });
    expect(store.getSnapshot().models[0].fields[1]).toMatchObject({
      validation: { min: -2, max: 100 },
    });
  });

  it('keeps decimal validation values while they are typed', async () => {
    const user = userEvent.setup();
    const { store } = renderModelBlock([
      {
        id: 'field-price',
        name: 'price',
        type: 'number',
        required: false,
        unique: false,
      },
    ]);
    const minimum = screen.getByLabelText('Minimum value');
    const maximum = screen.getByLabelText('Maximum value');

    await user.type(minimum, '2.');
    expect(minimum).toHaveValue('2.');
    await user.type(minimum, '5');
    await user.type(maximum, '10.75');
    await user.tab();

    expect(minimum).toHaveValue('2.5');
    expect(maximum).toHaveValue('10.75');
    expect(store.getSnapshot().models[0].fields[0]).toMatchObject({
      validation: { min: 2.5, max: 10.75 },
    });

    await user.clear(minimum);
    expect(store.getSnapshot().models[0].fields[0]).toMatchObject({
      validation: { max: 10.75 },
    });
    expect(store.getSnapshot().models[0].fields[0]).not.toHaveProperty(
      'validation.min',
    );
  });

  it('renders the field names when a model has fields', () => {
    renderModelBlock([
      {
        id: 'field-1',
        name: 'id',
        type: 'string',
        required: true,
        unique: true,
        defaultValue: '',
      },
      {
        id: 'field-2',
        name: 'name',
        type: 'string',
        required: false,
        unique: false,
        defaultValue: '',
      },
    ]);

    expect(screen.getByDisplayValue('id')).toBeInTheDocument();
    expect(screen.getByDisplayValue('name')).toBeInTheDocument();
  });

  it('keeps incomplete number defaults as text drafts', async () => {
    const user = userEvent.setup();
    const { store } = renderModelBlock([
      {
        id: 'field-1',
        name: 'quantity',
        type: 'number',
        required: false,
        unique: false,
      },
    ]);
    const input = screen.getByLabelText('Field default');

    await user.type(input, '-');
    expect(input).toHaveValue('-');
    expect(store.getSnapshot().models[0].fields[0]).not.toHaveProperty(
      'defaultValue',
    );

    await user.clear(input);
    await user.type(input, '1.');
    expect(input).toHaveValue('1.');
    expect(store.getSnapshot().models[0].fields[0]).not.toHaveProperty(
      'defaultValue',
    );

    await user.type(input, '5');
    expect(input).toHaveValue('1.5');
    expect(store.getSnapshot().models[0].fields[0]).not.toHaveProperty(
      'defaultValue',
    );

    fireEvent.blur(input);
    expect(store.getSnapshot().models[0].fields[0]).toMatchObject({
      defaultValue: 1.5,
    });

    store.undo();
    expect(store.getSnapshot().models[0].fields[0]).not.toHaveProperty(
      'defaultValue',
    );
    await waitFor(() => expect(input).toHaveValue(''));

    await user.clear(input);
    expect(input).toHaveValue('');
    expect(store.getSnapshot().models[0].fields[0]).not.toHaveProperty(
      'defaultValue',
    );
  });

  it('keeps invalid number defaults visible with an error on blur', async () => {
    const { store } = renderModelBlock([
      {
        id: 'field-number',
        name: 'price',
        type: 'number',
        required: false,
        unique: false,
      },
    ]);
    const input = screen.getByLabelText('Field default');

    fireEvent.change(input, { target: { value: '1,5' } });
    fireEvent.blur(input);

    expect(input).toHaveValue('1,5');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Enter a valid finite number.',
    );
    expect(store.getSnapshot().models[0].fields[0]).not.toHaveProperty(
      'defaultValue',
    );
  });

  it('keeps a rejected model name as a draft without writing it to the store', () => {
    const { store } = renderModelBlock();
    const input = screen.getByLabelText('Model name');

    fireEvent.change(input, { target: { value: 'Renamed model' } });

    expect(input).toHaveValue('Renamed model');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Use a valid identifier',
    );
    expect(store.getSnapshot().models[0].name).toBe('NewModel');

    fireEvent.change(input, { target: { value: 'RenamedModel' } });
    expect(store.getSnapshot().models[0].name).toBe('RenamedModel');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('removes an empty string default from the project', async () => {
    const user = userEvent.setup();
    const { store } = renderModelBlock([
      {
        id: 'field-string',
        name: 'title',
        type: 'string',
        required: false,
        unique: false,
        defaultValue: 'Draft',
      },
    ]);
    const input = screen.getByLabelText('Field default');

    await user.clear(input);

    expect(store.getSnapshot().models[0].fields[0]).not.toHaveProperty(
      'defaultValue',
    );
  });

  it('cancels a pending enum conversion without changing the field or undo history', async () => {
    const user = userEvent.setup();
    const originalField: Field = {
      id: 'field-status',
      name: 'status',
      type: 'string',
      required: false,
      unique: false,
      defaultValue: 'Draft',
    };
    const { store } = renderModelBlock([originalField]);
    const fieldType = screen.getByLabelText('Field type');

    await user.selectOptions(fieldType, 'enum');
    await user.selectOptions(fieldType, 'string');
    store.undo();

    expect(store.getSnapshot().models[0].fields[0]).toEqual(originalField);
  });

  it.each(['1e400', '{"limit":1e400}'])(
    'rejects non-finite JSON defaults such as %s',
    (value) => {
      const { store } = renderModelBlock([
        {
          id: 'field-json',
          name: 'settings',
          type: 'json',
          required: false,
          unique: false,
        },
      ]);
      const input = screen.getByLabelText('Field default');

      fireEvent.change(input, { target: { value } });
      fireEvent.blur(input);

      expect(input).toHaveValue(value);
      expect(screen.getByRole('alert')).toHaveTextContent(
        'JSON numbers must be finite.',
      );
      expect(store.getSnapshot().models[0].fields[0]).not.toHaveProperty(
        'defaultValue',
      );
    },
  );

  it('requires valid choices before converting a field to enum', async () => {
    const user = userEvent.setup();
    const { store } = renderModelBlock([
      {
        id: 'field-1',
        name: 'status',
        type: 'string',
        required: false,
        unique: false,
      },
    ]);

    await user.selectOptions(screen.getByLabelText('Field type'), 'enum');
    expect(store.getSnapshot().models[0].fields[0].type).toBe('string');

    await user.click(screen.getByRole('button', { name: 'Convert to enum' }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'at least one non-empty choice',
    );
    expect(store.getSnapshot().models[0].fields[0].type).toBe('string');

    const choicesInput = screen.getByLabelText('Enum choices');
    await user.type(choicesInput, 'Not valid');
    await user.click(screen.getByRole('button', { name: 'Convert to enum' }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Start each choice with a letter',
    );
    expect(store.getSnapshot().models[0].fields[0].type).toBe('string');

    await user.clear(choicesInput);
    await user.type(choicesInput, 'Draft, Published');
    await user.click(screen.getByRole('button', { name: 'Convert to enum' }));

    expect(store.getSnapshot().models[0].fields[0]).toMatchObject({
      type: 'enum',
      enumValues: ['Draft', 'Published'],
    });
  });

  it('limits enum defaults to the choices and supports unset', async () => {
    const user = userEvent.setup();
    const { store } = renderModelBlock([
      {
        id: 'field-1',
        name: 'status',
        type: 'enum',
        enumValues: ['Draft', 'Published'],
        required: false,
        unique: false,
      },
    ]);
    const defaultSelect = screen.getByRole('combobox', {
      name: 'Field default',
    });

    expect(defaultSelect).toHaveValue('');
    expect(screen.getByRole('option', { name: 'Draft' })).toBeInTheDocument();
    expect(
      screen.getByRole('option', { name: 'Published' }),
    ).toBeInTheDocument();

    await user.selectOptions(defaultSelect, 'Draft');
    expect(store.getSnapshot().models[0].fields[0]).toMatchObject({
      defaultValue: 'Draft',
    });

    await user.selectOptions(defaultSelect, '');
    expect(store.getSnapshot().models[0].fields[0]).not.toHaveProperty(
      'defaultValue',
    );
  });

  it('keeps invalid date defaults as drafts and commits valid values on blur', async () => {
    const user = userEvent.setup();
    const { store } = renderModelBlock([
      {
        id: 'field-1',
        name: 'createdAt',
        type: 'date',
        required: false,
        unique: false,
      },
    ]);
    const defaultInput = screen.getByLabelText('Field default');
    const getDateField = () => store.getSnapshot().models[0].fields[0];

    await user.type(defaultInput, 'tomorrow');
    expect(defaultInput).toHaveValue('tomorrow');
    expect(getDateField()).not.toHaveProperty('defaultValue');

    fireEvent.blur(defaultInput);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Enter "now" or an ISO 8601 date-time.',
    );
    expect(defaultInput).toHaveValue('tomorrow');
    expect(getDateField()).not.toHaveProperty('defaultValue');

    await user.clear(defaultInput);
    await user.type(defaultInput, 'now');
    fireEvent.blur(defaultInput);
    expect(getDateField()).toMatchObject({ defaultValue: 'now' });

    await user.clear(defaultInput);
    await user.type(defaultInput, '2026-01-01T00:00:00Z');
    fireEvent.blur(defaultInput);
    expect(getDateField()).toMatchObject({
      defaultValue: '2026-01-01T00:00:00Z',
    });
  });

  it('saves a valid date default even while the model name is invalid', () => {
    const { store } = renderModelBlock([
      {
        id: 'field-date',
        name: 'createdAt',
        type: 'date',
        required: false,
        unique: false,
      },
    ]);
    fireEvent.change(screen.getByLabelText('Model name'), {
      target: { value: 'Invalid name' },
    });
    const input = screen.getByLabelText('Field default');

    fireEvent.change(input, { target: { value: 'now' } });
    fireEvent.blur(input);

    expect(store.getSnapshot().models[0].fields[0]).toMatchObject({
      defaultValue: 'now',
    });
  });

  it('clears a rejected date draft and error when undo changes its stored default', async () => {
    const originalValue = '2026-01-01T00:00:00Z';
    const { store } = renderModelBlock([
      {
        id: 'field-date',
        name: 'createdAt',
        type: 'date',
        required: false,
        unique: false,
        defaultValue: originalValue,
      },
    ]);
    const input = screen.getByLabelText('Field default');

    fireEvent.change(input, { target: { value: 'tomorrow' } });
    fireEvent.blur(input);
    expect(screen.getByRole('alert')).toBeInTheDocument();

    store.updateField('model-1', 'field-date', {
      defaultValue: 'now',
    } as Partial<Field>);
    await waitFor(() => expect(input).toHaveValue('now'));
    store.undo();

    await waitFor(() => {
      expect(input).toHaveValue(originalValue);
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  it('clears a rejected JSON draft and error when undo changes its stored default', async () => {
    const originalValue = { enabled: true };
    const { store } = renderModelBlock([
      {
        id: 'field-json',
        name: 'settings',
        type: 'json',
        required: false,
        unique: false,
        defaultValue: originalValue,
      },
    ]);
    const input = screen.getByLabelText('Field default');

    fireEvent.change(input, { target: { value: '{invalid' } });
    fireEvent.blur(input);
    expect(screen.getByRole('alert')).toBeInTheDocument();

    store.updateField('model-1', 'field-json', {
      defaultValue: { enabled: false },
    } as Partial<Field>);
    await waitFor(() => expect(input).toHaveValue('{"enabled":false}'));
    store.undo();

    await waitFor(() => {
      expect(input).toHaveValue('{"enabled":true}');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  it('preserves enum choices when updating another field property', async () => {
    const { store } = renderModelBlock([
      {
        id: 'field-1',
        name: 'status',
        type: 'enum',
        enumValues: ['Draft', 'Published'],
        required: false,
        unique: false,
      },
    ]);

    fireEvent.change(screen.getByLabelText('Field name'), {
      target: { value: 'state' },
    });

    expect(store.getSnapshot().models[0].fields[0]).toMatchObject({
      type: 'enum',
      name: 'state',
      enumValues: ['Draft', 'Published'],
    });
  });

  it('prevents interactive controls from dragging the node', () => {
    renderModelBlock([
      {
        id: 'field-1',
        name: 'id',
        type: 'string',
        required: true,
        unique: false,
        defaultValue: '',
      },
    ]);

    expect(screen.getByLabelText('Field name')).toHaveClass('nodrag');
    expect(screen.getByLabelText('Field type')).toHaveClass('nodrag');
    expect(screen.getByLabelText('Field default')).toHaveClass('nodrag');
    expect(screen.getByLabelText('Required')).toHaveClass('nodrag');
    expect(screen.getByLabelText('Unique')).toHaveClass('nodrag');
    expect(screen.getByRole('button', { name: 'Remove field' })).toHaveClass(
      'nodrag',
    );
    expect(screen.getByRole('button', { name: 'Add field' })).toHaveClass(
      'nodrag',
    );
  });

  it('renders source and target handles for relations', () => {
    const { container } = renderModelBlock([
      {
        id: 'field-1',
        name: 'id',
        type: 'string',
        required: true,
        unique: true,
        defaultValue: '',
      },
    ]);

    expect(container.querySelector('.react-flow__handle.source')).toBeTruthy();
    expect(container.querySelector('.react-flow__handle.target')).toBeTruthy();
  });
});
