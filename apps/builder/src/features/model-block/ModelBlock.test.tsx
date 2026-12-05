import { render, screen } from '@testing-library/react';
import { ReactFlowProvider, type NodeProps } from '@xyflow/react';
import { describe, expect, it } from 'vitest';
import { ModelBlock, type ModelField, type ModelNode } from './ModelBlock';

function renderModelBlock(
  fields: ModelField[] = [],
  validationIssues: string[] = [],
) {
  const props: NodeProps<ModelNode> = {
    id: 'model-1',
    type: 'model',
    data: {
      id: 'model-1',
      name: 'NewModel',
      fields,
      validationIssues,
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
    sourcePosition: undefined,
    targetPosition: undefined,
    dragHandle: undefined,
    parentId: undefined,
  };

  return render(
    <ReactFlowProvider>
      <ModelBlock {...props} />
    </ReactFlowProvider>,
  );
}

describe('ModelBlock', () => {
  it('renders an empty state when the model has no fields', () => {
    renderModelBlock([]);

    expect(screen.getByLabelText('Model name')).toHaveValue('NewModel');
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

  it('highlights a model with validation errors', () => {
    const { container } = renderModelBlock([], ['Duplicate model name']);

    expect(screen.getByRole('alert')).toHaveTextContent('Duplicate model name');
    expect(container.firstElementChild).toHaveStyle({
      border: '2px solid #dc2626',
    });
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

  it('renders shared enum values for editing', () => {
    renderModelBlock([
      {
        id: 'field-1',
        name: 'role',
        type: 'enum',
        enumValues: ['AUTHOR', 'READER'],
        defaultValue: 'READER',
        required: true,
        unique: false,
      },
    ]);

    expect(screen.getByLabelText('Enum values')).toHaveValue('AUTHOR, READER');
    expect(screen.getByLabelText('Field default')).toHaveValue('READER');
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
