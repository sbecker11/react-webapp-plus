import { screen, within } from '@testing-library/react';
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

describe('registration', () => {
  it('creates the account and lands on the home page', async () => {
    let submitted: unknown;
    mockApi({
      'POST /api/auth/register': (body) => {
        submitted = body;
        return { status: 201, body: { user: alice } };
      },
    });
    renderApp('/register');
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('Name'), alice.displayName);
    await user.type(screen.getByLabelText('Email'), alice.email);
    await user.type(screen.getByLabelText('Password'), 'correct-horse-battery');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByText(`Welcome back, ${alice.displayName}.`)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Your profile' })).not.toBeInTheDocument();
    expect(submitted).toMatchObject({
      displayName: alice.displayName,
      email: alice.email,
      password: 'correct-horse-battery',
    });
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

describe('profile', () => {
  it('keeps Save changes off while there is nothing unsaved', async () => {
    mockApi({
      'GET /api/me': { status: 200, body: { user: alice } },
      'PATCH /api/me': { status: 200, body: { user: { ...alice, displayName: 'Alicia' } } },
    });
    renderApp('/profile');
    const user = userEvent.setup();

    const name = await screen.findByLabelText('Name');
    const save = screen.getByRole('button', { name: 'Save changes' });
    expect(save).toBeDisabled();

    await user.type(name, 'x');
    expect(save).toBeEnabled();

    // Back to the saved name: nothing to save again.
    await user.type(name, '{Backspace}');
    expect(save).toBeDisabled();

    await user.clear(name);
    await user.type(name, 'Alicia');
    await user.click(save);

    expect(await screen.findByRole('status')).toHaveTextContent('Your changes were saved.');
    expect(save).toBeDisabled();
  });

  it('changes the password, then empties the password fields', async () => {
    let submitted: unknown;
    mockApi({
      'GET /api/me': { status: 200, body: { user: alice } },
      'PATCH /api/me': (body) => {
        submitted = body;
        return { status: 200, body: { user: alice } };
      },
    });
    renderApp('/profile');
    const user = userEvent.setup();

    const next = await screen.findByLabelText('New password');
    const current = screen.getByLabelText('Current password');
    const save = screen.getByRole('button', { name: 'Save changes' });

    // The current password alone changes nothing, so there is still nothing to save.
    await user.type(current, 'correct-horse-battery');
    expect(save).toBeDisabled();

    await user.type(next, 'a-brand-new-password');
    expect(save).toBeEnabled();
    await user.click(save);

    expect(await screen.findByRole('status')).toHaveTextContent('Other devices were signed out.');
    expect(submitted).toEqual({
      displayName: alice.displayName,
      locale: 'en',
      newPassword: 'a-brand-new-password',
      currentPassword: 'correct-horse-battery',
    });
    expect(next).toHaveValue('');
    expect(current).toHaveValue('');
    expect(save).toBeDisabled();
  });

  it('changes the email', async () => {
    let submitted: unknown;
    mockApi({
      'GET /api/me': { status: 200, body: { user: alice } },
      'PATCH /api/me': (body) => {
        submitted = body;
        return { status: 200, body: { user: { ...alice, email: 'alice.new@example.test' } } };
      },
    });
    renderApp('/profile');
    const user = userEvent.setup();

    const email = await screen.findByLabelText('Email');
    expect(email).toHaveValue(alice.email);
    const save = screen.getByRole('button', { name: 'Save changes' });

    // Same address in capitals is the same address: nothing to save.
    await user.clear(email);
    await user.type(email, alice.email.toUpperCase());
    expect(save).toBeDisabled();

    await user.clear(email);
    await user.type(email, 'alice.new@example.test');
    await user.type(screen.getByLabelText('Current password'), 'correct-horse-battery');
    await user.click(save);

    expect(await screen.findByRole('status')).toHaveTextContent('Your changes were saved.');
    expect(submitted).toEqual({
      displayName: alice.displayName,
      locale: 'en',
      email: 'alice.new@example.test',
      currentPassword: 'correct-horse-battery',
    });
    expect(save).toBeDisabled();
  });

  it('asks for the current password before calling the server', async () => {
    const fetchMock = mockApi({ 'GET /api/me': { status: 200, body: { user: alice } } });
    renderApp('/profile');
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('New password'), 'short');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(screen.getByLabelText('Current password')).toHaveAccessibleDescription(
      /This field is required\./,
    );
    expect(screen.getByText('Use at least 8 characters.')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalledWith('/api/me', expect.objectContaining({ method: 'PATCH' }));
  });

  it('puts a wrong current password and a taken email next to their fields', async () => {
    let code = 'wrong_current_password';
    mockApi({
      'GET /api/me': { status: 200, body: { user: alice } },
      'PATCH /api/me': () => ({ status: code === 'email_taken' ? 409 : 403, body: { error: { code } } }),
    });
    renderApp('/profile');
    const user = userEvent.setup();

    const email = await screen.findByLabelText('Email');
    const current = screen.getByLabelText('Current password');
    const save = screen.getByRole('button', { name: 'Save changes' });
    await user.clear(email);
    await user.type(email, 'bob@example.test');
    await user.type(current, 'not-the-password');
    await user.click(save);

    expect(await screen.findByText('That is not your current password.')).toBeInTheDocument();
    expect(current).toBeInvalid();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    code = 'email_taken';
    await user.click(save);

    expect(await screen.findByText('An account with that email already exists.')).toBeInTheDocument();
    expect(email).toBeInvalid();
  });

  it('gives a Google-only account a pointer to the reset email instead of the fields', async () => {
    const googleOnly = { ...alice, hasPassword: false, googleLinked: true };
    mockApi({ 'GET /api/me': { status: 200, body: { user: googleOnly } } });
    renderApp('/profile');

    expect(await screen.findByRole('link', { name: 'Set a password by email' })).toHaveAttribute(
      'href',
      '/forgot-password',
    );
    expect(screen.getByText(alice.email)).toBeInTheDocument();
    expect(screen.queryByLabelText('Email')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Current password')).not.toBeInTheDocument();
  });

  it('counts a different language as an unsaved change', async () => {
    mockApi({ 'GET /api/me': { status: 200, body: { user: alice } } });
    renderApp('/profile');
    const user = userEvent.setup();

    const name = await screen.findByLabelText('Name');
    // The header has a language menu too; this is the one in the profile form.
    const language = within(name.closest('form')!).getByLabelText('Language');
    const save = screen.getByRole('button', { name: 'Save changes' });

    await user.selectOptions(language, 'es');
    expect(save).toBeEnabled();

    await user.selectOptions(language, 'en');
    expect(save).toBeDisabled();
  });
});

describe('theme', () => {
  it('switches theme from the profile page, relabels the control, and remembers the choice', async () => {
    mockApi({ 'GET /api/me': { status: 200, body: { user: alice } } });
    renderApp('/profile');
    const user = userEvent.setup();

    // The label names the theme in use; the description says what a click will do.
    const toggle = await screen.findByRole('button', { name: 'Light theme' });
    expect(toggle).toHaveAccessibleDescription('Switch to dark theme');

    await user.click(toggle);

    expect(toggle).toHaveAccessibleName('Dark theme');
    expect(toggle).toHaveAccessibleDescription('Switch to light theme');
    expect(screen.queryByText('Light theme')).not.toBeInTheDocument();
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(localStorage.getItem('theme')).toBe('dark');

    await user.click(toggle);

    expect(toggle).toHaveAccessibleName('Light theme');
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(localStorage.getItem('theme')).toBe('light');
  });

  it('is labelled with the dark theme when dark was chosen on an earlier visit', async () => {
    localStorage.setItem('theme', 'dark');
    mockApi({ 'GET /api/me': { status: 200, body: { user: alice } } });
    renderApp('/profile');

    expect(await screen.findByRole('button', { name: 'Dark theme' })).toBeInTheDocument();
  });

  it('labels the theme switch in the chosen language', async () => {
    mockApi({ 'GET /api/me': { status: 200, body: { user: { ...alice, locale: 'es' } } } });
    renderApp('/profile');

    const user = userEvent.setup();

    const toggle = await screen.findByRole('button', { name: 'Tema claro' });
    expect(toggle).toHaveAccessibleDescription('Cambiar al tema oscuro');

    await user.click(toggle);

    expect(toggle).toHaveAccessibleName('Tema oscuro');
    expect(toggle).toHaveAccessibleDescription('Cambiar al tema claro');
  });
});

describe('log out', () => {
  function signedIn(extra: Parameters<typeof mockApi>[0] = {}) {
    return mockApi({ 'GET /api/me': { status: 200, body: { user: alice } }, ...extra });
  }

  it('asks for confirmation before doing anything', async () => {
    const fetchMock = signedIn();
    renderApp('/profile');
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Log out' }));

    const dialog = screen.getByRole('dialog', { name: 'Log out?' });
    expect(dialog).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus();
    expect(fetchMock).not.toHaveBeenCalledWith('/api/auth/logout', expect.anything());
  });

  it('logs out and goes to the home page when confirmed', async () => {
    const fetchMock = signedIn({ 'POST /api/auth/logout': { status: 204 } });
    renderApp('/profile');
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Log out' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Log out' }));

    expect(await screen.findByRole('heading', { name: 'Welcome' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Log in' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/auth/logout',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('clears the signed-in user before the home page appears', async () => {
    // Record every state the screen passes through, so a brief wrong frame cannot hide.
    const frames: { home: boolean; signedIn: boolean }[] = [];
    const observer = new MutationObserver(() => {
      frames.push({
        home: screen.queryByRole('heading', { name: 'Welcome' }) !== null,
        signedIn: screen.queryByRole('link', { name: 'Profile' }) !== null,
      });
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });

    let homeShownWhenServerWasAsked: boolean | undefined;
    signedIn({
      'POST /api/auth/logout': () => {
        homeShownWhenServerWasAsked = screen.queryByRole('heading', { name: 'Welcome' }) !== null;
        return { status: 204 };
      },
    });
    renderApp('/profile');
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Log out' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Log out' }));
    await screen.findByRole('heading', { name: 'Welcome' });
    observer.disconnect();

    // Order: the server ends the session, the user is cleared, and only then is home shown.
    expect(homeShownWhenServerWasAsked).toBe(false);
    expect(frames.filter((frame) => frame.home && frame.signedIn)).toEqual([]);
    expect(frames.at(-1)).toEqual({ home: true, signedIn: false });
    expect(screen.queryByText(alice.displayName, { exact: false })).not.toBeInTheDocument();
    expect(screen.queryByText(alice.email, { exact: false })).not.toBeInTheDocument();
  });

  it('stays signed in on the same page when cancelled', async () => {
    const fetchMock = signedIn();
    renderApp('/profile');
    const user = userEvent.setup();

    const logOut = await screen.findByRole('button', { name: 'Log out' });
    await user.click(logOut);
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Your profile' })).toBeInTheDocument();
    expect(logOut).toHaveFocus();
    expect(fetchMock).not.toHaveBeenCalledWith('/api/auth/logout', expect.anything());
  });

  it('closes on Escape without logging out', async () => {
    const fetchMock = signedIn();
    renderApp('/profile');
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Log out' }));
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Your profile' })).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalledWith('/api/auth/logout', expect.anything());
  });
});
