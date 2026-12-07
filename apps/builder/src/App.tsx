import { useEffect, useState } from 'react';
import {
  SignInScreen,
  SignUpScreen,
  type SignInValues,
  type SignUpValues,
} from './features/auth/AuthScreens';
import { Canvas } from './features/canvas/Canvas';

/**
 * Root component of the builder app.
 */
type AppProps = {
  onSignIn?: (values: SignInValues) => void;
  onSignUp?: (values: SignUpValues) => void;
};

function getRoute() {
  const hash = window.location.hash;
  if (hash === '#/signin') {
    return 'signin';
  }
  if (hash === '#/signup') {
    return 'signup';
  }
  return 'canvas';
}

export function App({
  onSignIn = () => undefined,
  onSignUp = () => undefined,
}: AppProps = {}) {
  const [route, setRoute] = useState(getRoute);

  useEffect(() => {
    function handleHashChange() {
      setRoute(getRoute());
    }

    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  if (route === 'signin') {
    return <SignInScreen onSubmit={onSignIn} />;
  }
  if (route === 'signup') {
    return <SignUpScreen onSubmit={onSignUp} />;
  }

  return (
    <div className="canvas-app">
      <nav className="canvas-auth-links" aria-label="Authentication navigation">
        <a href="#/signin">Sign in</a>
        <a href="#/signup">Sign up</a>
      </nav>
      <Canvas />
    </div>
  );
}
