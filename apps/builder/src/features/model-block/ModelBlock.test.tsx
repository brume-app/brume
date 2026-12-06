import { fireEvent, render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { ReactFlowProvider, type NodeProps } from '@xyflow/react';
import { describe, expect, it } from 'vitest';
import type { Field } from '@brume/shared';
import { ProjectStore } from '../canvas/projectStore';
import { ProjectStoreContext } from '../canvas/projectStoreContext';
import { ModelBlock, type ModelNode } from './ModelBlock';

function renderModelBlock(fields: Field[] = []) {
  const store = new ProjectStore({
    version: 1,
    name: 'Test',
    models: [{ id: 'model-1', name: 'NewModel', fields }],
    relations: [],
    layout: { 'model-1': { x: 0, y: 0 } },
  });
  const props: NodeProps<ModelNode> = {
    id: 'model-1',
    type: 'model',
    data: {
      model: store.getSnapshot().models[0],
    },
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

  return {
    store,
    ...render(
      <ProjectStoreContext.Provider value={store}>
        <ReactFlowProvider>
          <ModelBlock {...props} />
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
    expect(input).toHaveValue('');

    await user.clear(input);
    expect(input).toHaveValue('');
    expect(store.getSnapshot().models[0].fields[0]).not.toHaveProperty(
      'defaultValue',
    );
  });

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
