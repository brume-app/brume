import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SignInScreen, SignUpScreen } from './AuthScreens';

describe('authentication screens', () => {
  it('shows sign-in errors and calls the handler for valid values', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<SignInScreen onSubmit={onSubmit} />);

    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(
      screen.getByText('Enter a valid email address.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Password must be at least 8 characters.'),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText('Email'), 'person@example.com');
    await user.type(screen.getByLabelText('Password'), 'password123');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(onSubmit).toHaveBeenCalledWith({
      email: 'person@example.com',
      password: 'password123',
    });
  });

  it('shows sign-up errors and calls the handler for valid values', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<SignUpScreen onSubmit={onSubmit} />);

    await user.click(screen.getByRole('button', { name: 'Sign up' }));
    expect(
      screen.getByText('Enter a valid email address.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Password must be at least 8 characters.'),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText('Email'), 'person@example.com');
    await user.type(screen.getByLabelText('Password'), 'password123');
    await user.type(
      screen.getByLabelText('Password confirmation'),
      'password124',
    );
    await user.click(screen.getByRole('button', { name: 'Sign up' }));
    expect(
      screen.getByText('Password confirmation must match the password.'),
    ).toBeInTheDocument();

    await user.clear(screen.getByLabelText('Password confirmation'));
    await user.type(
      screen.getByLabelText('Password confirmation'),
      'password123',
    );
    await user.click(screen.getByRole('button', { name: 'Sign up' }));

    expect(onSubmit).toHaveBeenCalledWith({
      email: 'person@example.com',
      password: 'password123',
      passwordConfirmation: 'password123',
    });
  });
});
