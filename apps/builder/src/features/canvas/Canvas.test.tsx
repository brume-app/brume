import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { Canvas, shouldDeleteRelationIndependently } from './Canvas';
import { arrangeModelNodes, deriveModelNodes } from './nodeFactory';

function getModelNode() {
  return screen.getByTestId(/^rf__node-/);
}

describe('Canvas', () => {
  it('starts with no model blocks', () => {
    render(<Canvas />);

    expect(screen.queryByLabelText('Model name')).not.toBeInTheDocument();
  });

  it('adds a model block when activating the palette button', async () => {
    const user = userEvent.setup();
    render(<Canvas />);

    await user.click(screen.getByRole('button', { name: 'Model' }));

    expect(screen.getByLabelText('Model name')).toHaveValue('NewModel');
    expect(screen.getByDisplayValue('name')).toBeInTheDocument();
    expect(screen.queryByDisplayValue('id')).not.toBeInTheDocument();
  });

  it('deletes a selected model block with Backspace', async () => {
    render(<Canvas />);

    fireEvent.click(screen.getByRole('button', { name: 'Model' }));
    const node = getModelNode();
    fireEvent.click(node);
    expect(node).toHaveClass('selected');
    fireEvent.keyDown(document.body, { key: 'Backspace', code: 'Backspace' });

    await waitFor(() =>
      expect(screen.queryByRole('group')).not.toBeInTheDocument(),
    );
  });

  it('deletes a linked model and restores it with its relation in one undo', async () => {
    const user = userEvent.setup();
    render(
      <Canvas
        initialProject={{
          version: 1,
          name: 'Linked',
          models: [
            { id: 'model-1', name: 'User', fields: [] },
            { id: 'model-2', name: 'Post', fields: [] },
          ],
          relations: [
            {
              id: 'relation-1',
              from: 'model-1',
              to: 'model-2',
              kind: 'one-to-many',
            },
          ],
          layout: {
            'model-1': { x: 0, y: 0 },
            'model-2': { x: 320, y: 0 },
          },
        }}
      />,
    );

    expect(screen.getByDisplayValue('User')).toBeInTheDocument();
    expect(
      screen.getByRole('combobox', { name: 'Relation type' }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('rf__node-model-1'));
    fireEvent.keyDown(document.body, { key: 'Backspace', code: 'Backspace' });

    await waitFor(() =>
      expect(screen.queryByDisplayValue('User')).not.toBeInTheDocument(),
    );
    expect(
      screen.queryByRole('combobox', { name: 'Relation type' }),
    ).not.toBeInTheDocument();
    expect(screen.getByDisplayValue('Post')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Undo' }));

    await waitFor(() =>
      expect(screen.getByDisplayValue('User')).toBeInTheDocument(),
    );
    expect(
      screen.getByRole('combobox', { name: 'Relation type' }),
    ).toBeInTheDocument();
    expect(screen.getByDisplayValue('Post')).toBeInTheDocument();
  });

  it('undoes and redoes with Ctrl/Cmd+Z while focus is on a checkbox or select', async () => {
    const user = userEvent.setup();
    render(<Canvas />);
    await user.click(screen.getByRole('button', { name: 'Model' }));

    const required = screen.getByRole('checkbox', { name: 'Required' });
    await user.click(required);
    expect(required).toBeChecked();
    required.focus();
    fireEvent.keyDown(required, { key: 'z', ctrlKey: true });
    await waitFor(() => expect(required).not.toBeChecked());
    fireEvent.keyDown(required, { key: 'z', ctrlKey: true, shiftKey: true });
    await waitFor(() => expect(required).toBeChecked());

    const fieldType = screen.getByRole('combobox', { name: 'Field type' });
    await user.selectOptions(fieldType, 'number');
    expect(fieldType).toHaveValue('number');
    fieldType.focus();
    fireEvent.keyDown(fieldType, { key: 'z', ctrlKey: true });
    await waitFor(() => expect(fieldType).toHaveValue('string'));
  });

  it('ignores undo shortcuts in text inputs, textareas and contentEditable elements', async () => {
    const user = userEvent.setup();
    render(<Canvas />);
    await user.click(screen.getByRole('button', { name: 'Model' }));

    const nameInput = screen.getByRole('textbox', { name: 'Model name' });
    nameInput.focus();
    fireEvent.keyDown(nameInput, { key: 'z', ctrlKey: true });
    expect(
      screen.getByRole('textbox', { name: 'Model name' }),
    ).toBeInTheDocument();

    const textarea = document.createElement('textarea');
    document.body.appendChild(textarea);
    textarea.focus();
    fireEvent.keyDown(textarea, { key: 'z', ctrlKey: true });
    document.body.removeChild(textarea);
    expect(
      screen.getByRole('textbox', { name: 'Model name' }),
    ).toBeInTheDocument();

    const editable = document.createElement('div');
    editable.contentEditable = 'true';
    // jsdom does not derive isContentEditable from the contentEditable attribute.
    Object.defineProperty(editable, 'isContentEditable', { value: true });
    editable.tabIndex = 0;
    document.body.appendChild(editable);
    editable.focus();
    fireEvent.keyDown(editable, { key: 'z', ctrlKey: true });
    document.body.removeChild(editable);
    expect(
      screen.getByRole('textbox', { name: 'Model name' }),
    ).toBeInTheDocument();
  });

  it('does not remove a relation separately when a linked model is being removed', () => {
    const relation = {
      id: 'relation-1',
      from: 'model-1',
      to: 'model-2',
      kind: 'one-to-many' as const,
    };

    expect(
      shouldDeleteRelationIndependently(relation, new Set(['model-1'])),
    ).toBe(false);
    expect(
      shouldDeleteRelationIndependently(relation, new Set(['model-2'])),
    ).toBe(false);
    expect(shouldDeleteRelationIndependently(relation, new Set())).toBe(true);
  });

  it('searches model names and returns a matching result', async () => {
    const user = userEvent.setup();
    render(<Canvas />);

    await user.click(screen.getByRole('button', { name: 'Model' }));
    await user.click(screen.getByRole('button', { name: 'Model' }));

    const names = screen.getAllByLabelText('Model name');
    await user.clear(names[0]);
    await user.type(names[0], 'User');
    await user.clear(names[1]);
    await user.type(names[1], 'Post');
    await user.type(screen.getByLabelText('Search models'), 'user');

    const userResult = screen.getByRole('button', { name: 'User' });
    expect(userResult).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Post' }),
    ).not.toBeInTheDocument();
    await user.click(userResult);
  });

  it('keeps keyboard-moved blocks in their project position after editing', async () => {
    const user = userEvent.setup();
    render(<Canvas />);

    await user.click(screen.getByRole('button', { name: 'Model' }));
    const node = getModelNode();
    const originalTransform = node.style.transform;

    fireEvent.click(node);
    node.focus();
    fireEvent.keyDown(node, { key: 'ArrowRight' });

    await waitFor(() =>
      expect(node.style.transform).not.toBe(originalTransform),
    );
    const movedTransform = node.style.transform;

    await user.clear(screen.getByRole('textbox', { name: 'Model name' }));
    await user.type(
      screen.getByRole('textbox', { name: 'Model name' }),
      'Renamed model',
    );

    await waitFor(() =>
      expect(screen.getByDisplayValue('Renamed model')).toBeInTheDocument(),
    );
    expect(node.style.transform).toBe(movedTransform);

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: 'Model name' })).toHaveValue(
        'NewModel',
      ),
    );
    expect(node.style.transform).toBe(movedTransform);

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(node.style.transform).toBe(originalTransform));
  });

  it('undoes consecutive keyboard movement in one step', async () => {
    const user = userEvent.setup();
    render(<Canvas />);

    await user.click(screen.getByRole('button', { name: 'Model' }));
    const node = getModelNode();
    const originalTransform = node.style.transform;

    fireEvent.click(node);
    node.focus();
    fireEvent.keyDown(node, { key: 'ArrowRight' });
    fireEvent.keyDown(node, { key: 'ArrowRight' });
    fireEvent.keyDown(node, { key: 'ArrowDown' });

    await waitFor(() =>
      expect(node.style.transform).not.toBe(originalTransform),
    );

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(node.style.transform).toBe(originalTransform));
  });

  it('arranges model blocks alphabetically in a grid', () => {
    const nodes = deriveModelNodes({
      version: 1,
      name: 'Canvas',
      models: [
        { id: 'zulu', name: 'Zulu', fields: [] },
        { id: 'alpha', name: 'Alpha', fields: [] },
      ],
      relations: [],
      layout: {},
    });
    const arranged = arrangeModelNodes(nodes);

    expect(arranged.map((node) => node.data.model.name)).toEqual([
      'Alpha',
      'Zulu',
    ]);
    expect(arranged.map((node) => node.position)).toEqual([
      { x: 80, y: 80 },
      { x: 440, y: 80 },
    ]);
  });

  it('adds a model block when dropping it from the palette', () => {
    render(<Canvas />);

    fireEvent.drop(screen.getByTestId('canvas-drop-zone'), {
      clientX: 320,
      clientY: 240,
      dataTransfer: {
        getData: (type: string) =>
          type === 'application/brume-block' ? 'model' : '',
      },
    });

    expect(screen.getAllByLabelText('Model name')).toHaveLength(1);
    expect(screen.getByLabelText('Model name')).toHaveValue('NewModel');
  });

  it('adds, edits and removes a field from a model block', async () => {
    const user = userEvent.setup();
    render(<Canvas />);

    fireEvent.drop(screen.getByTestId('canvas-drop-zone'), {
      dataTransfer: {
        getData: (type: string) =>
          type === 'application/brume-block' ? 'model' : '',
      },
    });
    const addFieldButtons = screen.getAllByRole('button', {
      name: /add field/i,
    });
    await user.click(addFieldButtons[addFieldButtons.length - 1]);

    const newFieldInput = screen.getByDisplayValue('newField');
    expect(newFieldInput).toBeInTheDocument();

    await user.clear(newFieldInput);
    await user.type(newFieldInput, 'createdAt');
    expect(screen.getByDisplayValue('createdAt')).toBeInTheDocument();

    const removeButtons = screen.getAllByRole('button', {
      name: /remove field/i,
    });
    await user.click(removeButtons[removeButtons.length - 1]);
    expect(screen.queryByDisplayValue('createdAt')).not.toBeInTheDocument();
  });
});
