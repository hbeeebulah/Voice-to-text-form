const API_BASE = (import.meta.env.VITE_API_URL ? import.meta.env.VITE_API_URL.replace(/\/$/, '') : '') + '/api';

// --- AUTH TOKEN & USER STATE HELPERS ---

export function getAuthToken() {
  return localStorage.getItem('voxform_token');
}

export function setAuthToken(token) {
  if (token) {
    localStorage.setItem('voxform_token', token);
  } else {
    localStorage.removeItem('voxform_token');
  }
}

export function getStoredUser() {
  try {
    const raw = localStorage.getItem('voxform_user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setStoredUser(user) {
  if (user) {
    localStorage.setItem('voxform_user', JSON.stringify(user));
  } else {
    localStorage.removeItem('voxform_user');
  }
}

export function getAuthHeaders() {
  const token = getAuthToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

// Helper to safely parse JSON responses without throwing "Unexpected end of JSON input"
async function parseJsonResponse(res, defaultError = 'Request failed') {
  let data = null;
  const text = await res.text();
  if (text && text.trim()) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }

  if (!res.ok) {
    const errorMsg =
      data?.error ||
      (res.status === 502 || res.status === 504 || res.status === 500
        ? 'Unable to connect to VoxForm backend. Please check that the server is running on port 5000.'
        : `${defaultError} (HTTP ${res.status})`);
    throw new Error(errorMsg);
  }

  return data || {};
}

// --- AUTH API METHODS ---

export async function registerUser({ name, email, password, avatarUrl }) {
  const res = await fetch(`${API_BASE}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, email, password, avatarUrl })
  });
  const data = await parseJsonResponse(res, 'Registration failed');
  if (data.token) setAuthToken(data.token);
  if (data.user) setStoredUser(data.user);
  return data;
}

export async function updateUserProfile({ name, avatarUrl }) {
  const res = await fetch(`${API_BASE}/auth/profile`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders()
    },
    body: JSON.stringify({ name, avatarUrl })
  });
  const data = await parseJsonResponse(res, 'Failed to update profile');
  if (data.user) setStoredUser(data.user);
  return data;
}

export async function loginUser({ email, password }) {
  const res = await fetch(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  const data = await parseJsonResponse(res, 'Login failed');
  if (data.token) setAuthToken(data.token);
  if (data.user) setStoredUser(data.user);
  return data;
}

export async function googleLogin({ credential, userInfo }) {
  const res = await fetch(`${API_BASE}/auth/google`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ credential, userInfo })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Google authentication failed');
  if (data.token) setAuthToken(data.token);
  if (data.user) setStoredUser(data.user);
  return data;
}

export async function demoLogin() {
  const res = await fetch(`${API_BASE}/auth/demo-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Demo login failed');
  if (data.token) setAuthToken(data.token);
  if (data.user) setStoredUser(data.user);
  return data;
}

export async function getCurrentUser() {
  const token = getAuthToken();
  if (!token) return null;
  try {
    const res = await fetch(`${API_BASE}/auth/me`, {
      headers: { ...getAuthHeaders() }
    });
    if (!res.ok) {
      setAuthToken(null);
      setStoredUser(null);
      return null;
    }
    const data = await res.json();
    if (data.user) setStoredUser(data.user);
    return data.user;
  } catch {
    return getStoredUser();
  }
}

export async function getAuthConfig() {
  try {
    const res = await fetch(`${API_BASE}/auth/config`);
    if (!res.ok) return { googleClientId: '', hasGoogleClientId: false };
    return res.json();
  } catch {
    return { googleClientId: '', hasGoogleClientId: false };
  }
}

export async function updateAuthConfig({ googleClientId }) {
  const res = await fetch(`${API_BASE}/auth/config`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({ googleClientId })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to update auth config');
  return data;
}

export function logoutUser() {
  setAuthToken(null);
  setStoredUser(null);
}

// --- FORMS CRUD API ---

export async function fetchForms(creatorId) {
  const url = creatorId ? `${API_BASE}/forms?creatorId=${encodeURIComponent(creatorId)}` : `${API_BASE}/forms`;
  const res = await fetch(url, {
    headers: { ...getAuthHeaders() }
  });
  if (!res.ok) throw new Error('Failed to load forms');
  return res.json();
}

export async function fetchForm(id) {
  const res = await fetch(`${API_BASE}/forms/${id}`, {
    headers: { ...getAuthHeaders() }
  });
  return parseJsonResponse(res, 'Form not found');
}

export async function createForm(formData = {}) {
  const res = await fetch(`${API_BASE}/forms`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders()
    },
    body: JSON.stringify(formData || {})
  });
  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.error || 'Failed to create form');
  }
  return res.json();
}

export async function updateForm(id, formData) {
  const res = await fetch(`${API_BASE}/forms/${id}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders()
    },
    body: JSON.stringify(formData)
  });
  if (!res.ok) throw new Error('Failed to update form');
  return res.json();
}

export async function deleteForm(id) {
  const res = await fetch(`${API_BASE}/forms/${id}`, {
    method: 'DELETE',
    headers: { ...getAuthHeaders() }
  });
  if (!res.ok) throw new Error('Failed to delete form');
  return res.json();
}

export async function duplicateForm(id) {
  const res = await fetch(`${API_BASE}/forms/${id}/duplicate`, {
    method: 'POST',
    headers: { ...getAuthHeaders() }
  });
  if (!res.ok) throw new Error('Failed to duplicate form');
  return res.json();
}

export async function fetchFormBySlug(slug) {
  const res = await fetch(`${API_BASE}/forms/by-slug/${encodeURIComponent(slug)}`, {
    headers: { ...getAuthHeaders() }
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || 'Form not found for this short link');
  }
  return res.json();
}

export async function checkSlugAvailability(slug, formId) {
  const query = formId ? `?formId=${encodeURIComponent(formId)}` : '';
  const res = await fetch(`${API_BASE}/forms/check-slug/${encodeURIComponent(slug)}${query}`, {
    headers: { ...getAuthHeaders() }
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Failed to check short link');
  }
  return data;
}

export async function saveFormSlug(formId, slug) {
  const res = await fetch(`${API_BASE}/forms/${formId}/slug`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders()
    },
    body: JSON.stringify({ slug })
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Failed to update short link');
  }
  return data;
}

export async function publishForm(formId, { customSlug, isPublished = true } = {}) {
  const res = await fetch(`${API_BASE}/forms/${formId}/publish`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders()
    },
    body: JSON.stringify({ customSlug, isPublished })
  });
  return parseJsonResponse(res, 'Failed to update form publication status.');
}

// --- COLLABORATORS / ADD USERS API ---

export async function checkUserByEmail(email) {
  const res = await fetch(`${API_BASE}/forms/check-user?email=${encodeURIComponent(email)}`, {
    headers: { ...getAuthHeaders() }
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Failed to verify VoxForm user');
  }
  return data;
}

export async function fetchCollaborators(formId) {
  const res = await fetch(`${API_BASE}/forms/${formId}/collaborators`, {
    headers: { ...getAuthHeaders() }
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Failed to load form collaborators');
  }
  return data;
}

export async function addCollaborator(formId, { email, role = 'editor' }) {
  const res = await fetch(`${API_BASE}/forms/${formId}/collaborators`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders()
    },
    body: JSON.stringify({ email, role })
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Failed to add user to form');
  }
  return data;
}

export async function removeCollaborator(formId, userId) {
  const res = await fetch(`${API_BASE}/forms/${formId}/collaborators/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
    headers: { ...getAuthHeaders() }
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Failed to remove user from form');
  }
  return data;
}

export async function updateCollaboratorRole(formId, userId, role) {
  const res = await fetch(`${API_BASE}/forms/${formId}/collaborators/${encodeURIComponent(userId)}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders()
    },
    body: JSON.stringify({ role })
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Failed to update user role');
  }
  return data;
}

// --- RESPONSES & ANALYTICS API ---

export async function submitResponse(formId, responseData) {
  const res = await fetch(`${API_BASE}/forms/${formId}/responses`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(responseData)
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Failed to submit response');
  }
  return data;
}

export async function fetchResponses(formId) {
  const res = await fetch(`${API_BASE}/forms/${formId}/responses`, {
    headers: { ...getAuthHeaders() }
  });
  if (!res.ok) throw new Error('Failed to fetch responses');
  return res.json();
}

export async function fetchAnalytics(formId) {
  const res = await fetch(`${API_BASE}/forms/${formId}/analytics`, {
    headers: { ...getAuthHeaders() }
  });
  if (!res.ok) throw new Error('Failed to fetch analytics');
  return res.json();
}

// --- TRANSCRIBE & AI AUDIO API ---

export async function transcribeAudio({ audioBase64, mimeType, questionTitle, questionDescription, fieldType, existingText, apiKey, recognizedText }) {
  const headers = { 'Content-Type': 'application/json', ...getAuthHeaders() };
  if (apiKey) {
    headers['x-voice-ai-key'] = apiKey;
  }

  const res = await fetch(`${API_BASE}/transcribe`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      audioBase64,
      mimeType,
      questionTitle,
      questionDescription,
      fieldType,
      existingText,
      apiKey,
      recognizedText
    })
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Speech transcription failed');
  }
  return data;
}

export async function getTranscribeStatus() {
  const res = await fetch(`${API_BASE}/transcribe/status`);
  if (!res.ok) return { configured: false };
  return res.json();
}

export async function setServerApiKey(apiKey) {
  const res = await fetch(`${API_BASE}/transcribe/set-key`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({ apiKey })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to set API key');
  return data;
}

export async function downloadFormExport(formId, format = 'csv', formTitle = 'form') {
  const safeFormat = format === 'json' ? 'json' : 'csv';
  const res = await fetch(`${API_BASE}/forms/${encodeURIComponent(formId)}/export/${safeFormat}`, {
    headers: { ...getAuthHeaders() }
  });
  if (!res.ok) {
    throw new Error(`Failed to export ${safeFormat.toUpperCase()}`);
  }
  const blob = await res.blob();
  const safeName = (formTitle || 'form').replace(/[^a-z0-9_-]/gi, '_').toLowerCase();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${safeName}_responses.${safeFormat}`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function getExportCsvUrl(formId) {
  return `${API_BASE}/forms/${encodeURIComponent(formId)}/export/csv`;
}

export function getExportJsonUrl(formId) {
  return `${API_BASE}/forms/${encodeURIComponent(formId)}/export/json`;
}

// Upload document attachment
export async function uploadFile(file) {
  const formData = new FormData();
  formData.append('file', file);

  const res = await fetch(`${API_BASE}/forms/upload`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: formData
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Failed to upload document');
  }
  return data;
}

// Convert relative upload URLs (/uploads/...) to absolute paths if VITE_API_URL is configured
export function getAssetUrl(url) {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:') || url.startsWith('blob:')) {
    return url;
  }
  const apiBase = (import.meta.env.VITE_API_URL ? import.meta.env.VITE_API_URL.replace(/\/$/, '') : '');
  return `${apiBase}${url.startsWith('/') ? url : '/' + url}`;
}

// Admin / Owner Analytics (header-only auth, never pass secrets in query strings)
export async function verifyAdminKey(key) {
  const res = await fetch(`${API_BASE}/admin/verify-key`, {
    headers: { 'x-admin-key': key || '', ...getAuthHeaders() }
  });
  return res.ok;
}

export async function fetchAdminAnalytics(key) {
  const headers = {
    'Content-Type': 'application/json',
    'x-admin-key': key || '',
    ...getAuthHeaders()
  };
  const res = await fetch(`${API_BASE}/admin/analytics`, {
    headers
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Failed to fetch admin analytics');
  }
  return data;
}

// Import a public Google Form URL and enable Voice-to-Text
export async function importGoogleFormUrl(url, creatorMeta = {}) {
  const res = await fetch(`${API_BASE}/forms/google-addon/import-url`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders()
    },
    body: JSON.stringify({
      url,
      ...creatorMeta
    })
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Failed to import Google Form');
  }
  return data;
}


