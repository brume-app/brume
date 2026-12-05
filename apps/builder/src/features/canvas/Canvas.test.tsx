import { fireEvent, render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { Canvas } from './Canvas';
import { createNewModelNode } from './modelFactory';
import { arrangeModelNodes } from './nodeFactory';

describe('Canvas', () => {
  it('starts with no model blocks', () => {
    render(<Canvas />);

    expect(screen.queryByLabelText('Model name')).not.toBeInTheDocument();
  });

  it('adds a model block when activating the palette button', async () => {
    const user = userEvent.setup();
    render(<Canvas />);

    await user.click(screen.getByRole('button', { name: 'Model' }));

    expect(screen.getByLabelText('Model name')).toHaveValue('Model1');
    expect(screen.getByDisplayValue('Model1')).toBeInTheDocument();
    expect(screen.getByDisplayValue('name')).toBeInTheDocument();
  });

  it('searches model names and focuses a matching result', async () => {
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

  it('updates validation rules and soft-delete settings', async () => {
    const user = userEvent.setup();
    render(<Canvas />);

    await user.click(screen.getByRole('button', { name: 'Model' }));
    const minimumLength = screen.getAllByLabelText('Minimum length')[0];
    const pattern = screen.getAllByLabelText('Regular expression')[0];
    const softDelete = screen.getByLabelText('Soft delete');

    await user.type(minimumLength, '3');
    fireEvent.change(pattern, { target: { value: '^[A-Z]+$' } });
    await user.click(softDelete);

    expect(minimumLength).toHaveValue(3);
    expect(pattern).toHaveValue('^[A-Z]+$');
    expect(softDelete).toBeChecked();
  });

  it('arranges model blocks alphabetically in a grid', () => {
    const zulu = createNewModelNode(1, { x: 900, y: 400 });
    const alpha = createNewModelNode(2, { x: 20, y: 900 });
    zulu.data.name = 'Zulu';
    alpha.data.name = 'Alpha';
    const arranged = arrangeModelNodes([zulu, alpha]);

    expect(arranged.map((node) => node.data.name)).toEqual(['Alpha', 'Zulu']);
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
    expect(screen.getByDisplayValue('Model1')).toBeInTheDocument();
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
