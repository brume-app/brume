import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { BLOCK_DRAG_TYPE } from './BlockPalette';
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

  it('centers a click in the canvas and offsets repeated clicks', async () => {
    const user = userEvent.setup();
    render(<Canvas />);
    const canvas = screen.getByTestId('canvas-drop-zone');
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(0, 0, 800, 600),
    );
    const button = screen.getByRole('button', { name: 'Model' });

    await user.click(button);
    await user.click(button);
    await user.click(button);

    const blocks = screen.getAllByTestId(/^rf__node-/);
    expect(blocks).toHaveLength(3);
    // React Flow measures each node as 1 by 1 in the test environment.
    expect(blocks[0].style.transform).toBe('translate(399.5px, 299.5px)');
    expect(new Set(blocks.map((block) => block.style.transform)).size).toBe(3);
    const fields = screen.getAllByLabelText('Field name');
    expect(fields).toHaveLength(3);
    for (const field of fields) expect(field).toHaveValue('name');
  });

  it.each(['text/plain', 'Files'])('does not accept %s drags', (type) => {
    render(<Canvas />);
    const dataTransfer = { types: [type], dropEffect: 'none' };
    expect(
      fireEvent.dragOver(screen.getByTestId('canvas-drop-zone'), {
        dataTransfer,
      }),
    ).toBe(true);
    expect(dataTransfer.dropEffect).toBe('none');
  });

  it('accepts a model over the canvas but not over the palette', () => {
    render(<Canvas />);
    const dataTransfer = {
      types: [BLOCK_DRAG_TYPE],
      getData: () => 'model',
      dropEffect: 'none',
    };
    const palette = screen.getByText('Backend blocks');

    expect(fireEvent.dragOver(palette, { dataTransfer })).toBe(true);
    fireEvent.drop(palette, { dataTransfer });
    expect(screen.queryByLabelText('Model name')).not.toBeInTheDocument();
    expect(
      fireEvent.dragOver(screen.getByTestId('canvas-drop-zone'), {
        dataTransfer,
      }),
    ).toBe(false);
    expect(dataTransfer.dropEffect).toBe('copy');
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
