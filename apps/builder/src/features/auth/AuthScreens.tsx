import { useState, type SubmitEvent } from 'react';

// Types for the values submitted in the sign-in form.
export type SignInValues = {
  email: string;
  password: string;
};

// Types for the values submitted in the sign-up form.
export type SignUpValues = {
  email: string;
  password: string;
  passwordConfirmation: string;
};

// Props for the sign-in screen component.
type SignInScreenProps = {
  onSubmit: (values: SignInValues) => void;
};

// Props for the sign-up screen component.
type SignUpScreenProps = {
  onSubmit: (values: SignUpValues) => void;
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MINIMUM_PASSWORD_LENGTH = 8;

function FieldError({ id, children }: { id: string; children: string }) {
  return (
    <p id={id} role="alert" className="auth-field-error">
      {children}
    </p>
  );
}

export function SignInScreen({ onSubmit }: SignInScreenProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ email?: string; password?: string }>(
    {},
  );

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();

    const nextErrors: typeof errors = {};
    if (!EMAIL_PATTERN.test(email.trim())) {
      nextErrors.email = 'Enter a valid email address.';
    }
    if (password.length < MINIMUM_PASSWORD_LENGTH) {
      nextErrors.password = `Password must be at least ${MINIMUM_PASSWORD_LENGTH} characters.`;
    }
    setErrors(nextErrors);

    if (Object.keys(nextErrors).length === 0) {
      onSubmit({ email: email.trim(), password });
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="sign-in-title">
        <h1 id="sign-in-title">Sign in</h1>
        <form noValidate onSubmit={handleSubmit}>
          <div className="auth-field">
            <label htmlFor="sign-in-email">Email</label>
            <input
              id="sign-in-email"
              name="email"
              type="email"
              autoComplete="email"
              value={email}
              aria-invalid={Boolean(errors.email)}
              aria-describedby={
                errors.email ? 'sign-in-email-error' : undefined
              }
              onChange={(event) => setEmail(event.target.value)}
            />
            {errors.email && (
              <FieldError id="sign-in-email-error">{errors.email}</FieldError>
            )}
          </div>

          <div className="auth-field">
            <label htmlFor="sign-in-password">Password</label>
            <input
              id="sign-in-password"
              name="password"
              type="password"
              autoComplete="current-password"
              value={password}
              aria-invalid={Boolean(errors.password)}
              aria-describedby={
                errors.password ? 'sign-in-password-error' : undefined
              }
              onChange={(event) => setPassword(event.target.value)}
            />
            {errors.password && (
              <FieldError id="sign-in-password-error">
                {errors.password}
              </FieldError>
            )}
          </div>

          <button type="submit" className="auth-submit">
            Sign in
          </button>
        </form>

        <nav className="auth-links" aria-label="Authentication navigation">
          <a href="#/signup">Create an account</a>
          <a href="#/">Back to canvas</a>
        </nav>
      </section>
    </main>
  );
}

export function SignUpScreen({ onSubmit }: SignUpScreenProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirmation, setPasswordConfirmation] = useState('');
  const [errors, setErrors] = useState<{
    email?: string;
    password?: string;
    passwordConfirmation?: string;
  }>({});

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();

    const nextErrors: typeof errors = {};
    if (!EMAIL_PATTERN.test(email.trim())) {
      nextErrors.email = 'Enter a valid email address.';
    }
    if (password.length < MINIMUM_PASSWORD_LENGTH) {
      nextErrors.password = `Password must be at least ${MINIMUM_PASSWORD_LENGTH} characters.`;
    }
    if (passwordConfirmation !== password) {
      nextErrors.passwordConfirmation =
        'Password confirmation must match the password.';
    }
    setErrors(nextErrors);

    if (Object.keys(nextErrors).length === 0) {
      onSubmit({
        email: email.trim(),
        password,
        passwordConfirmation,
      });
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="sign-up-title">
        <h1 id="sign-up-title">Sign up</h1>
        <form noValidate onSubmit={handleSubmit}>
          <div className="auth-field">
            <label htmlFor="sign-up-email">Email</label>
            <input
              id="sign-up-email"
              name="email"
              type="email"
              autoComplete="email"
              value={email}
              aria-invalid={Boolean(errors.email)}
              aria-describedby={
                errors.email ? 'sign-up-email-error' : undefined
              }
              onChange={(event) => setEmail(event.target.value)}
            />
            {errors.email && (
              <FieldError id="sign-up-email-error">{errors.email}</FieldError>
            )}
          </div>

          <div className="auth-field">
            <label htmlFor="sign-up-password">Password</label>
            <input
              id="sign-up-password"
              name="password"
              type="password"
              autoComplete="new-password"
              value={password}
              aria-invalid={Boolean(errors.password)}
              aria-describedby={
                errors.password ? 'sign-up-password-error' : undefined
              }
              onChange={(event) => setPassword(event.target.value)}
            />
            {errors.password && (
              <FieldError id="sign-up-password-error">
                {errors.password}
              </FieldError>
            )}
          </div>

          <div className="auth-field">
            <label htmlFor="sign-up-password-confirmation">
              Password confirmation
            </label>
            <input
              id="sign-up-password-confirmation"
              name="passwordConfirmation"
              type="password"
              autoComplete="new-password"
              value={passwordConfirmation}
              aria-invalid={Boolean(errors.passwordConfirmation)}
              aria-describedby={
                errors.passwordConfirmation
                  ? 'sign-up-password-confirmation-error'
                  : undefined
              }
              onChange={(event) => setPasswordConfirmation(event.target.value)}
            />
            {errors.passwordConfirmation && (
              <FieldError id="sign-up-password-confirmation-error">
                {errors.passwordConfirmation}
              </FieldError>
            )}
          </div>

          <button type="submit" className="auth-submit">
            Sign up
          </button>
        </form>

        <nav className="auth-links" aria-label="Authentication navigation">
          <a href="#/signin">Already have an account? Sign in</a>
          <a href="#/">Back to canvas</a>
        </nav>
      </section>
    </main>
  );
}
