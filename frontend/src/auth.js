// FastAPI OAuth2PasswordRequestForm uses x-www-form-urlencoded values.
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000').replace(/\/$/, '');

export async function login(username, password, signal) {
  const body = new URLSearchParams({ username, password });
  let response;
  try {
    response = await fetch(`${API_BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal,
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('Unable to connect. Check that the backend is running and CORS is configured.');
  }

  let payload = null;
  try { payload = await response.json(); } catch { /* response may be empty */ }

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error('Incorrect username or password. Please try again.');
    }
    if (response.status === 422) {
      throw new Error('The server could not validate your login. Please check the login API format.');
    }
    // Do not render raw server exception details to end users.
    throw new Error('Sign-in failed. Please try again.');
  }

  const token = payload?.access_token;
  if (typeof token !== 'string' || !token) {
    throw new Error('The login server did not return an access token.');
  }
  return token;
}
