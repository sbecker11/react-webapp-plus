import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { alice, mockApi, renderApp } from '../test/helpers';

describe('login page', () => {
  it('explains what is wrong before calling the server', async () => {
    const fetchMock = mockApi();
    renderApp('/login');
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('Email'), 'not-an-email');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    expect(screen.getByText('Enter a valid email address.')).toBeInTheDocument();
    expect(screen.getByText('This field is required.')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalledWith('/api/auth/login', expect.anything());
  });

  it('shows the translated message for a server error code', async () => {
    mockApi({
      'POST /api/auth/login': { status: 401, body: { error: { code: 'invalid_credentials' } } },
    });
    renderApp('/login');
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('Email'), alice.email);
    await user.type(screen.getByLabelText('Password'), 'wrong-password');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'That email and password do not match.',
    );
  });

  it('signs in and lands on the profile', async () => {
    let submitted: unknown;
    mockApi({
      'POST /api/auth/login': (body) => {
        submitted = body;
        return { status: 200, body: { user: alice } };
      },
    });
    renderApp('/login');
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('Email'), alice.email);
    await user.type(screen.getByLabelText('Password'), 'correct-horse-battery');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByRole('heading', { name: 'Your profile' })).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveValue(alice.email);
    expect(submitted).toEqual({ email: alice.email, password: 'correct-horse-battery' });
  });
});
