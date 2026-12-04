import { screen, waitFor, within } from '@testing-library/react';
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
  const signedIn = { status: 200, body: { user: alice } };
  /** The dialog that asks for the current password before a name or email change. */
  const findPrompt = () => screen.findByRole('dialog', { name: 'Enter your current password' });

  /** Types the password into the prompt and confirms. */
  async function confirmWith(user: ReturnType<typeof userEvent.setup>, password: string) {
    const prompt = await findPrompt();
    await user.type(within(prompt).getByLabelText('Current password'), password);
    await user.click(within(prompt).getByRole('button', { name: 'Save changes' }));
  }

  it('keeps Save changes off while there is nothing unsaved', async () => {
    mockApi({
      'GET /api/me': signedIn,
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
    await confirmWith(user, 'correct-horse-battery');

    expect(await screen.findByRole('status')).toHaveTextContent('Your changes were saved.');
    expect(save).toBeDisabled();
  });

  it('has no password field of its own, and links to the change-password page', async () => {
    mockApi({ 'GET /api/me': signedIn });
    renderApp('/profile');
    const user = userEvent.setup();

    const link = await screen.findByRole('link', { name: 'Change password' });
    expect(screen.queryByLabelText('Current password')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('New password')).not.toBeInTheDocument();

    await user.click(link);

    expect(await screen.findByRole('heading', { name: 'Change password' })).toBeInTheDocument();
    expect(screen.getByLabelText('New password')).toBeInTheDocument();
  });

  it('asks for the current password before a new name is sent', async () => {
    let submitted: unknown;
    const fetchMock = mockApi({
      'GET /api/me': signedIn,
      'PATCH /api/me': (body) => {
        submitted = body;
        return { status: 200, body: { user: { ...alice, displayName: 'Alicia' } } };
      },
    });
    renderApp('/profile');
    const user = userEvent.setup();

    const name = await screen.findByLabelText('Name');
    await user.clear(name);
    await user.type(name, 'Alicia');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    // The prompt is up, typing goes straight into it, and nothing has been sent.
    const prompt = await findPrompt();
    const password = within(prompt).getByLabelText('Current password');
    expect(password).toHaveFocus();
    expect(prompt).toHaveTextContent('Your current password is needed to save these changes.');
    expect(prompt).not.toHaveTextContent('Your other devices will be signed out.');
    expect(fetchMock).not.toHaveBeenCalledWith('/api/me', expect.objectContaining({ method: 'PATCH' }));

    // Confirming with nothing typed sends nothing either.
    await user.click(within(prompt).getByRole('button', { name: 'Save changes' }));
    expect(password).toHaveAccessibleDescription(/This field is required\./);
    expect(fetchMock).not.toHaveBeenCalledWith('/api/me', expect.objectContaining({ method: 'PATCH' }));

    // Enter in the field confirms.
    await user.type(password, 'correct-horse-battery{Enter}');

    expect(await screen.findByRole('status')).toHaveTextContent('Your changes were saved.');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(submitted).toEqual({
      displayName: 'Alicia',
      locale: 'en',
      currentPassword: 'correct-horse-battery',
    });
  });

  it('changes the email', async () => {
    let submitted: unknown;
    mockApi({
      'GET /api/me': signedIn,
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
    await user.click(save);

    expect(await findPrompt()).toHaveTextContent('Your other devices will be signed out.');
    await confirmWith(user, 'correct-horse-battery');

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Your changes were saved. Other devices were signed out.',
    );
    expect(submitted).toEqual({
      displayName: alice.displayName,
      locale: 'en',
      email: 'alice.new@example.test',
      currentPassword: 'correct-horse-battery',
    });
    expect(save).toBeDisabled();
  });

  it('sends nothing when the prompt is cancelled, and keeps what was typed', async () => {
    const fetchMock = mockApi({ 'GET /api/me': signedIn, 'PATCH /api/me': signedIn });
    renderApp('/profile');
    const user = userEvent.setup();

    const name = await screen.findByLabelText('Name');
    const save = screen.getByRole('button', { name: 'Save changes' });
    await user.clear(name);
    await user.type(name, 'Alicia');

    await user.click(save);
    await user.click(within(await findPrompt()).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Escape answers no as well, and a password typed before it is not kept for next time.
    await user.click(save);
    await user.type(within(await findPrompt()).getByLabelText('Current password'), 'half-typed');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.click(save);
    expect(within(await findPrompt()).getByLabelText('Current password')).toHaveValue('');

    expect(fetchMock).not.toHaveBeenCalledWith('/api/me', expect.objectContaining({ method: 'PATCH' }));
    expect(name).toHaveValue('Alicia');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('says a wrong password in the prompt, and a taken email next to the email', async () => {
    let code = 'wrong_current_password';
    mockApi({
      'GET /api/me': signedIn,
      'PATCH /api/me': () => ({ status: code === 'email_taken' ? 409 : 403, body: { error: { code } } }),
    });
    renderApp('/profile');
    const user = userEvent.setup();

    const email = await screen.findByLabelText('Email');
    await user.clear(email);
    await user.type(email, 'bob@example.test');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await confirmWith(user, 'not-the-password');

    // The prompt stays open for another try.
    const prompt = await findPrompt();
    expect(await within(prompt).findByText('That is not your current password.')).toBeInTheDocument();
    expect(within(prompt).getByLabelText('Current password')).toBeInvalid();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    code = 'email_taken';
    await user.click(within(prompt).getByRole('button', { name: 'Save changes' }));

    // This one is about the form, so the prompt closes and the message is next to the field.
    expect(await screen.findByText('An account with that email already exists.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(email).toBeInvalid();
  });

  it('shows a Google account its name and email, with nothing to edit them or a password', async () => {
    const google = { ...alice, hasPassword: false, googleLinked: true };
    mockApi({ 'GET /api/me': { status: 200, body: { user: google } } });
    renderApp('/profile');

    await screen.findByRole('heading', { name: 'Your profile' });
    const facts = document.querySelector('dl.facts')!;
    expect(facts).toHaveTextContent(`Name${alice.displayName}`);
    expect(facts).toHaveTextContent(`Email${alice.email}`);
    expect(screen.queryByLabelText('Name')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Email')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Change password' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Set a password by email' })).not.toBeInTheDocument();
    // Where to change them instead.
    expect(screen.getByText(/change them at Google, then sign in again/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Manage your Google account' })).toHaveAttribute(
      'href',
      'https://myaccount.google.com/',
    );
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();
  });

  it('saves a new language for a Google account, sending only that and asking nothing', async () => {
    const google = { ...alice, hasPassword: false, googleLinked: true };
    let submitted: unknown;
    mockApi({
      'GET /api/me': { status: 200, body: { user: google } },
      'PATCH /api/me': (body) => {
        submitted = body;
        return { status: 200, body: { user: { ...google, locale: 'es' } } };
      },
    });
    renderApp('/profile');
    const user = userEvent.setup();

    // The header has a language menu too; this is the one in the profile form.
    const save = await screen.findByRole('button', { name: 'Save changes' });
    await user.selectOptions(within(save.closest('form')!).getByLabelText('Language'), 'es');
    await user.click(save);

    expect(await screen.findByRole('status')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(submitted).toEqual({ locale: 'es' });
  });

  it('counts a different language as an unsaved change, and saves it without asking', async () => {
    let submitted: unknown;
    mockApi({
      'GET /api/me': signedIn,
      'PATCH /api/me': (body) => {
        submitted = body;
        return { status: 200, body: { user: { ...alice, locale: 'es' } } };
      },
    });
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

    await user.selectOptions(language, 'es');
    await user.click(save);

    expect(await screen.findByRole('status')).toHaveTextContent('Se guardaron tus cambios.');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(submitted).toEqual({ displayName: alice.displayName, locale: 'es' });
  });
});

describe('change password', () => {
  const signedIn = { status: 200, body: { user: alice } };
  /** The question asked before the change, or the announcement after it. */
  const findDialog = (name: string) => screen.findByRole('dialog', { name });

  /** Opens the page and fills in both fields, ready to press Change password. */
  async function fillIn(user: ReturnType<typeof userEvent.setup>) {
    const current = await screen.findByLabelText('Current password');
    const next = screen.getByLabelText('New password');
    const again = screen.getByLabelText('Confirm new password');
    await user.type(current, 'correct-horse-battery');
    await user.type(next, 'a-brand-new-password');
    await user.type(again, 'a-brand-new-password');
    return { current, next, again, submit: screen.getByRole('button', { name: 'Change password' }) };
  }

  it('sends a signed-out visitor to the login page', async () => {
    mockApi();
    renderApp('/profile/password');

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
  });

  it('shows what is wrong with the fields and asks nothing', async () => {
    const fetchMock = mockApi({ 'GET /api/me': signedIn });
    renderApp('/profile/password');
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('New password'), 'short');
    await user.click(screen.getByRole('button', { name: 'Change password' }));

    expect(screen.getByText('Use at least 8 characters.')).toBeInTheDocument();
    expect(screen.getByLabelText('Current password')).toHaveAccessibleDescription(
      /This field is required\./,
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalledWith('/api/me', expect.objectContaining({ method: 'PATCH' }));
  });

  it('asks first, and sends nothing until the answer is yes', async () => {
    let submitted: unknown;
    const fetchMock = mockApi({
      'GET /api/me': signedIn,
      'PATCH /api/me': (body) => {
        submitted = body;
        return signedIn;
      },
    });
    renderApp('/profile/password');
    const user = userEvent.setup();
    const { next, current, again, submit } = await fillIn(user);

    await user.click(submit);

    const question = await findDialog('Change your password?');
    expect(question).toHaveTextContent('Every other device signed in to this account will be signed out.');
    expect(fetchMock).not.toHaveBeenCalledWith('/api/me', expect.objectContaining({ method: 'PATCH' }));

    await user.click(within(question).getByRole('button', { name: 'Change password' }));

    // The password alone is sent: the name, language and email are not this page's business.
    const announcement = await findDialog('Password changed');
    expect(submitted).toEqual({
      newPassword: 'a-brand-new-password',
      currentPassword: 'correct-horse-battery',
    });
    expect(announcement).toHaveTextContent('Your password was changed. Other devices were signed out.');
    expect(screen.queryByRole('dialog', { name: 'Change your password?' })).not.toBeInTheDocument();

    await user.click(within(announcement).getByRole('button', { name: 'OK' }));

    // Still on the page, with the fields emptied and the message left behind.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Change password' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Your password was changed.');
    expect(current).toHaveValue('');
    expect(next).toHaveValue('');
    expect(again).toHaveValue('');
    expect(screen.getByRole('link', { name: 'Back to profile' })).toHaveAttribute('href', '/profile');
  });

  it('asks for the current password first, then the new one twice', async () => {
    mockApi({ 'GET /api/me': signedIn });
    renderApp('/profile/password');

    await screen.findByRole('heading', { name: 'Change password' });
    const labels = Array.from(document.querySelectorAll('form label')).map((label) => label.textContent);
    expect(labels).toEqual(['Current password', 'New password', 'Confirm new password']);
  });

  it('refuses a confirmation that does not match, and asks nothing', async () => {
    const fetchMock = mockApi({ 'GET /api/me': signedIn, 'PATCH /api/me': signedIn });
    renderApp('/profile/password');
    const user = userEvent.setup();
    const { again, submit } = await fillIn(user);

    await user.type(again, '-with-a-slip');
    await user.click(submit);

    expect(screen.getByText('The passwords do not match.')).toBeInTheDocument();
    expect(again).toBeInvalid();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalledWith('/api/me', expect.objectContaining({ method: 'PATCH' }));

    // Put right, the question is asked as usual.
    await user.clear(again);
    await user.type(again, 'a-brand-new-password');
    await user.click(submit);
    expect(await findDialog('Change your password?')).toBeInTheDocument();
  });

  it('changes nothing when the question is cancelled, and keeps what was typed', async () => {
    const fetchMock = mockApi({ 'GET /api/me': signedIn, 'PATCH /api/me': signedIn });
    renderApp('/profile/password');
    const user = userEvent.setup();
    const { next, current, submit } = await fillIn(user);

    await user.click(submit);
    await user.click(within(await findDialog('Change your password?')).getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Escape answers no as well.
    await user.click(submit);
    await findDialog('Change your password?');
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalledWith('/api/me', expect.objectContaining({ method: 'PATCH' }));
    expect(next).toHaveValue('a-brand-new-password');
    expect(current).toHaveValue('correct-horse-battery');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('says so next to the field when the current password is wrong', async () => {
    mockApi({
      'GET /api/me': signedIn,
      'PATCH /api/me': { status: 403, body: { error: { code: 'wrong_current_password' } } },
    });
    renderApp('/profile/password');
    const user = userEvent.setup();
    const { next, current, submit } = await fillIn(user);

    await user.click(submit);
    await user.click(
      within(await findDialog('Change your password?')).getByRole('button', { name: 'Change password' }),
    );

    expect(await screen.findByText('That is not your current password.')).toBeInTheDocument();
    expect(current).toBeInvalid();
    // No question left open, no announcement, and nothing typed is lost.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(next).toHaveValue('a-brand-new-password');
  });

  it('tells a Google account it has no password here, instead of showing the form', async () => {
    const google = { ...alice, hasPassword: false, googleLinked: true };
    mockApi({ 'GET /api/me': { status: 200, body: { user: google } } });
    renderApp('/profile/password');

    expect(await screen.findByText(/You sign in with Google, so this account has no password here/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Set a password by email' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Current password')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('New password')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Change password' })).not.toBeInTheDocument();
  });

  it('is translated, both dialogs included', async () => {
    mockApi({
      'GET /api/me': { status: 200, body: { user: { ...alice, locale: 'es' } } },
      'PATCH /api/me': { status: 200, body: { user: { ...alice, locale: 'es' } } },
    });
    renderApp('/profile/password');
    const user = userEvent.setup();

    expect(await screen.findByRole('heading', { name: 'Cambiar contraseña' })).toBeInTheDocument();
    await user.type(screen.getByLabelText('Contraseña actual'), 'correct-horse-battery');
    await user.type(screen.getByLabelText('Nueva contraseña'), 'a-brand-new-password');
    await user.type(screen.getByLabelText('Confirma la nueva contraseña'), 'a-brand-new-password');
    await user.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));

    const question = await findDialog('¿Cambiar tu contraseña?');
    await user.click(within(question).getByRole('button', { name: 'Cambiar contraseña' }));

    const announcement = await findDialog('Contraseña cambiada');
    await user.click(within(announcement).getByRole('button', { name: 'Aceptar' }));
    expect(screen.getByRole('link', { name: 'Volver al perfil' })).toBeInTheDocument();
  });
});

describe('theme', () => {
  const header = () => within(screen.getByRole('banner'));

  it('is dark until chosen otherwise; the header switch changes it, signed out too, and remembers', async () => {
    const fetchMock = mockApi();
    renderApp('/');
    const user = userEvent.setup();

    // The label names the theme in use; the description says what a click will do.
    const toggle = await header().findByRole('button', { name: 'Dark theme' });
    expect(toggle).toHaveAccessibleDescription('Switch to light theme');

    await user.click(toggle);

    expect(toggle).toHaveAccessibleName('Light theme');
    expect(toggle).toHaveAccessibleDescription('Switch to dark theme');
    expect(screen.queryByText('Dark theme')).not.toBeInTheDocument();
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(localStorage.getItem('theme')).toBe('light');

    await user.click(toggle);

    expect(toggle).toHaveAccessibleName('Dark theme');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(localStorage.getItem('theme')).toBe('dark');
    // Nobody is signed in, so there is no account to save it on.
    expect(fetchMock).not.toHaveBeenCalledWith('/api/me', expect.objectContaining({ method: 'PATCH' }));
  });

  it('is labelled with the light theme when light was chosen on an earlier visit', async () => {
    localStorage.setItem('theme', 'light');
    mockApi();
    renderApp('/');

    expect(await screen.findByRole('button', { name: 'Light theme' })).toBeInTheDocument();
  });

  it('is in the header on the profile page, which has no theme setting of its own', async () => {
    mockApi({ 'GET /api/me': { status: 200, body: { user: alice } } });
    renderApp('/profile');

    await screen.findByRole('heading', { name: 'Your profile' });
    expect(screen.getAllByRole('button', { name: 'Dark theme' })).toHaveLength(1);
    expect(header().getByRole('button', { name: 'Dark theme' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Appearance' })).not.toBeInTheDocument();
  });

  it('labels the theme switch in the chosen language', async () => {
    mockApi({ 'GET /api/me': { status: 200, body: { user: { ...alice, locale: 'es' } } } });
    renderApp('/profile');

    const user = userEvent.setup();

    const toggle = await screen.findByRole('button', { name: 'Tema oscuro' });
    expect(toggle).toHaveAccessibleDescription('Cambiar al tema claro');

    await user.click(toggle);

    expect(toggle).toHaveAccessibleName('Tema claro');
    expect(toggle).toHaveAccessibleDescription('Cambiar al tema oscuro');
  });

  it("shows the theme saved on the account, over the one this browser last used", async () => {
    localStorage.setItem('theme', 'dark');
    mockApi({ 'GET /api/me': { status: 200, body: { user: { ...alice, theme: 'light' } } } });
    renderApp('/');

    expect(await header().findByRole('button', { name: 'Light theme' })).toBeInTheDocument();
    expect(document.documentElement.dataset.theme).toBe('light');
    // Kept in the browser too, so it is still there after logging out.
    expect(localStorage.getItem('theme')).toBe('light');
  });

  it('saves the choice on the account when someone is signed in, sending only the theme', async () => {
    let submitted: unknown;
    mockApi({
      'GET /api/me': { status: 200, body: { user: alice } },
      'PATCH /api/me': (body) => {
        submitted = body;
        return { status: 200, body: { user: { ...alice, theme: 'light' } } };
      },
    });
    renderApp('/');
    const user = userEvent.setup();

    await user.click(await header().findByRole('button', { name: 'Dark theme' }));

    await waitFor(() => expect(submitted).toEqual({ theme: 'light' }));
    expect(header().getByRole('button', { name: 'Light theme' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('keeps the chosen theme on screen after logging out', async () => {
    mockApi({
      'GET /api/me': { status: 200, body: { user: { ...alice, theme: 'light' } } },
      'POST /api/auth/logout': { status: 204 },
    });
    renderApp('/');
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Log out' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Log out' }));

    expect(await screen.findByRole('link', { name: 'Log in' })).toBeInTheDocument();
    expect(header().getByRole('button', { name: 'Light theme' })).toBeInTheDocument();
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('starts a new account with the theme the page is showing', async () => {
    localStorage.setItem('theme', 'light');
    let submitted: unknown;
    mockApi({
      'POST /api/auth/register': (body) => {
        submitted = body;
        return { status: 201, body: { user: { ...alice, theme: 'light' } } };
      },
    });
    renderApp('/register');
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('Name'), alice.displayName);
    await user.type(screen.getByLabelText('Email'), alice.email);
    await user.type(screen.getByLabelText('Password'), 'correct-horse-battery');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    await waitFor(() => expect(submitted).toMatchObject({ theme: 'light', locale: 'en' }));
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
