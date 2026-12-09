import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { Canvas, shouldDeleteRelationIndependently } from './Canvas';

describe('Canvas', () => {
  it('starts with no model blocks', () => {
    render(<Canvas />);

    expect(screen.queryByDisplayValue('NewModel')).not.toBeInTheDocument();
  });

  it('adds a model block when activating the palette button', async () => {
    const user = userEvent.setup();
    render(<Canvas />);

    await user.click(screen.getByRole('button', { name: 'Model' }));

    expect(screen.getByDisplayValue('NewModel')).toBeInTheDocument();
    expect(screen.getByDisplayValue('id')).toBeInTheDocument();
  });

  it('shows generator validation errors on duplicate model names', async () => {
    const user = userEvent.setup();
    render(<Canvas />);

    await user.click(screen.getByRole('button', { name: 'Model' }));
    await user.click(screen.getByRole('button', { name: 'Model' }));

    await waitFor(() =>
      expect(
        screen.getAllByRole('status', { name: 'Model validation errors' })
          .length,
      ).toBeGreaterThan(0),
    );
  });

  it('deletes a selected model block with Backspace', async () => {
    render(<Canvas />);

    fireEvent.click(screen.getByRole('button', { name: 'Model' }));
    const node = screen.getByRole('group');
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

  it('keeps keyboard-moved blocks in their project position after editing', async () => {
    const user = userEvent.setup();
    render(<Canvas />);

    await user.click(screen.getByRole('button', { name: 'Model' }));
    const node = screen.getByRole('group');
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
    const node = screen.getByRole('group');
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

    expect(screen.getAllByDisplayValue('NewModel')).toHaveLength(1);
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
