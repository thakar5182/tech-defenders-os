'use strict';

(function () {
  const form = document.getElementById('loginForm');
  const emailInput = document.getElementById('loginEmail');
  const passwordInput = document.getElementById('loginPassword');
  const rememberInput = document.getElementById('rememberMe');
  const toggleBtn = document.getElementById('togglePasswordBtn');
  const signInBtn = document.getElementById('signInBtn');
  const errorBox = document.getElementById('authError');

  function showError(message) {
    if (!errorBox) return;
    errorBox.textContent = message || 'Unable to sign in. Please check your credentials.';
    errorBox.classList.add('visible');
  }

  function clearError() {
    if (!errorBox) return;
    errorBox.textContent = '';
    errorBox.classList.remove('visible');
  }

  if (toggleBtn && passwordInput) {
    toggleBtn.addEventListener('click', () => {
      const isPassword = passwordInput.type === 'password';
      passwordInput.type = isPassword ? 'text' : 'password';
      toggleBtn.textContent = isPassword ? 'Hide' : 'Show';
      toggleBtn.setAttribute('aria-label', isPassword ? 'Hide password' : 'Show password');
    });
  }

  // Redirect if already authenticated (uses /session to avoid expected 401 console error)
  fetch('/api/auth/session', { credentials: 'include' })
    .then((res) => res.ok ? res.json() : null)
    .then((data) => {
      if (data && data.authenticated) window.location.replace('/app.html');
    })
    .catch(() => {});

  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearError();

      const email = String(emailInput.value || '').trim();
      const password = String(passwordInput.value || '');
      const rememberMe = Boolean(rememberInput && rememberInput.checked);

      if (!email || !email.includes('@')) {
        showError('Please enter a valid email address.');
        emailInput.focus();
        return;
      }
      if (!password) {
        showError('Please enter your password.');
        passwordInput.focus();
        return;
      }

      signInBtn.disabled = true;
      signInBtn.textContent = 'Signing in...';

      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ email, password, rememberMe })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          showError(data.error || 'Invalid email or password.');
          signInBtn.disabled = false;
          signInBtn.textContent = 'Sign In';
          return;
        }
        window.location.replace('/app.html');
      } catch (_err) {
        showError('Network error. Please verify the server is running and try again.');
        signInBtn.disabled = false;
        signInBtn.textContent = 'Sign In';
      }
    });
  }
})();
