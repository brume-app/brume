import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';

describe('App navigation', () => {
  afterEach(() => {
    window.location.hash = '';
  });

  it('navigates from the canvas to sign-in and sign-up', () => {
    window.location.hash = '';
    render(<App />);

    act(() => {
      window.location.hash = '#/signin';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(
      screen.getByRole('heading', { name: 'Sign in' }),
    ).toBeInTheDocument();

    act(() => {
      window.location.hash = '#/signup';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(
      screen.getByRole('heading', { name: 'Sign up' }),
    ).toBeInTheDocument();
  });

  it('passes valid form values to App handlers', async () => {
    const onSignUp = vi.fn();
    window.location.hash = '#/signup';
    render(<App onSignUp={onSignUp} />);

    const email = screen.getByLabelText('Email');
    const password = screen.getByLabelText('Password');
    const confirmation = screen.getByLabelText('Password confirmation');

    fireEvent.change(email, { target: { value: 'person@example.com' } });
    fireEvent.change(password, { target: { value: 'password123' } });
    fireEvent.change(confirmation, { target: { value: 'password123' } });
    const form = screen
      .getByRole('button', { name: 'Sign up' })
      .closest('form');
    if (form === null) {
      throw new Error('Sign-up form not found');
    }
    fireEvent.submit(form);

    expect(onSignUp).toHaveBeenCalledWith({
      email: 'person@example.com',
      password: 'password123',
      passwordConfirmation: 'password123',
    });
  });
});
