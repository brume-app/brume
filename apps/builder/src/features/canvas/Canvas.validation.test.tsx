import { generate } from '@brume/generator';
import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Canvas } from './Canvas';

vi.mock('@brume/generator', () => ({
  generate: vi.fn(),
}));

const mockGenerate = vi.mocked(generate);

describe('Canvas validation feedback', () => {
  beforeEach(() => {
    mockGenerate.mockImplementation(async (project) => {
      const [firstModel, secondModel] = project.models;
      if (firstModel && secondModel?.name === firstModel.name) {
        return {
          ok: false,
          issues: [
            {
              path: ['models', 1, 'name'],
              message: 'Duplicate model name',
            },
          ],
        };
      }
      return { ok: true, files: [] };
    });
  });

  it('shows duplicate model errors on the concerned block', async () => {
    const user = userEvent.setup();
    render(<Canvas />);

    const addModelButton = screen.getByRole('button', { name: 'Model' });
    await user.click(addModelButton);
    await user.click(addModelButton);
    const modelNames = screen.getAllByLabelText('Model name');
    await user.clear(modelNames[1]);
    await user.type(modelNames[1], 'Model1');

    expect(
      await screen.findByRole('alert', { name: 'Model validation errors' }),
    ).toHaveTextContent('Duplicate model name');
  });
});
