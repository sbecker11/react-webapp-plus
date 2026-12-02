import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { alice, mockApi, renderApp } from './test/helpers';

describe('routing', () => {
  it('sends a signed-out visitor from the profile to the login page', async () => {
    mockApi();
    renderApp('/profile');

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
  });

  it('shows the profile to a visitor who already has a session', async () => {
    mockApi({ 'GET /api/me': { status: 200, body: { user: alice } } });
    renderApp('/profile');

    expect(await screen.findByRole('heading', { name: 'Your profile' })).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveValue(alice.displayName);
  });
});

describe('language', () => {
  it('switches every visible string and remembers the choice', async () => {
    mockApi();
    renderApp('/');
    const user = userEvent.setup();
    expect(await screen.findByRole('heading', { name: 'Welcome' })).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Language'), 'es');

    expect(await screen.findByRole('heading', { name: 'Te damos la bienvenida' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Iniciar sesión' })).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('es');
    expect(localStorage.getItem('i18nextLng')).toBe('es');
  });

  it('uses the saved language of a signed-in user', async () => {
    mockApi({ 'GET /api/me': { status: 200, body: { user: { ...alice, locale: 'es' } } } });
    renderApp('/profile');

    expect(await screen.findByRole('heading', { name: 'Tu perfil' })).toBeInTheDocument();
  });
});

describe('password reset', () => {
  it('sends the token from the emailed link along with the new password', async () => {
    let submitted: unknown;
    mockApi({
      'POST /api/auth/password-reset/confirm': (body) => {
        submitted = body;
        return { status: 204 };
      },
    });
    renderApp('/reset-password?token=abc123');
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('New password'), 'a-brand-new-password');
    await user.type(screen.getByLabelText('Confirm new password'), 'a-brand-new-password');
    await user.click(screen.getByRole('button', { name: 'Set new password' }));

    expect(await screen.findByText('Your password was changed. You can log in now.')).toBeInTheDocument();
    expect(submitted).toEqual({ token: 'abc123', password: 'a-brand-new-password' });
  });

  it('refuses mismatched passwords without calling the server', async () => {
    const fetchMock = mockApi();
    renderApp('/reset-password?token=abc123');
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('New password'), 'a-brand-new-password');
    await user.type(screen.getByLabelText('Confirm new password'), 'something-else');
    await user.click(screen.getByRole('button', { name: 'Set new password' }));

    expect(screen.getByText('The passwords do not match.')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalledWith(
      '/api/auth/password-reset/confirm',
      expect.anything(),
    );
  });
});
