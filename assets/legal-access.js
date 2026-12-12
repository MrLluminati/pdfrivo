export async function legalRequest(action, data) {
  const response = await fetch('/api/legal/' + action, {
    method: data === undefined ? 'GET' : 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    ...(data === undefined ? {} : {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || (action === 'status' && typeof result.accountId !== 'string')) {
    throw Object.assign(new Error(result.error || 'Premium access is currently unavailable. Please try again.'), {
      status: response.status,
      balance: result.balance,
    });
  }
  return result;
}

export async function initSignIn() {
  const status = document.querySelector('#access-status');
  const form = document.querySelector('#legal-sign-in');
  const open = document.querySelector('#open-msme');
  try {
    const account = await legalRequest('status');
    status.textContent = account.balance + ' entries available.';
    open.hidden = false;
  } catch (error) {
    status.textContent = error.status === 401 ? 'Enter your invitation key to sign in.' : 'Preview sign-in is currently unavailable.';
    form.hidden = false;
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = form.querySelector('button');
    button.disabled = true;
    try {
      await legalRequest('sign-in', { accessKey: form.elements.accessKey.value.trim() });
      form.reset();
      location.assign(open.href);
    } catch (error) {
      status.textContent = error.message;
      button.disabled = false;
    }
  });
}
