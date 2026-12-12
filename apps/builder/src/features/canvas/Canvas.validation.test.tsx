import { validate } from '@brume/generator/validate';
import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Canvas } from './Canvas';

vi.mock('@brume/generator/validate', () => ({
  validate: vi.fn(),
}));

const mockValidate = vi.mocked(validate);

describe('Canvas validation feedback', () => {
  beforeEach(() => {
    mockValidate.mockImplementation((project) => {
      const [firstModel, secondModel] = project.models;
      if (firstModel && secondModel?.name === firstModel.name) {
        return [
          {
            path: ['models', 1, 'name'],
            message: 'Duplicate model name',
          },
        ];
      }
      return [];
    });
  });

  it('shows duplicate model errors on the concerned block', async () => {
    const user = userEvent.setup();
    render(<Canvas />);

    const addModelButton = screen.getByRole('button', { name: 'Model' });
    await user.click(addModelButton);
    await user.click(addModelButton);

    expect(
      await screen.findByRole('status', { name: 'Model validation errors' }),
    ).toHaveTextContent('Duplicate model name');
  });
});
