/**
 * VoxForm Chrome Extension — Background Service Worker
 * Handles communication with the VoxForm backend (/api/transcribe) without page CORS restrictions.
 */

const DEFAULT_SERVER_URL = 'https://voice-to-text-form.onrender.com';

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.sync.get(['voxformServerUrl', 'voxformEnabled', 'voxformLang', 'voxformCount'], (res) => {
    if (!res.voxformServerUrl) {
      chrome.storage.sync.set({
        voxformServerUrl: DEFAULT_SERVER_URL,
        voxformEnabled: true,
        voxformLang: '',
        voxformCount: 0
      });
    }
  });
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'VOXFORM_TRANSCRIBE') {
    handleTranscribeRequest(message.payload)
      .then((result) => sendResponse({ success: true, data: result }))
      .catch((err) => sendResponse({ success: false, error: err.message || 'Transcription failed' }));
    return true; // Keep message channel open for async response
  }
});

async function handleTranscribeRequest(payload) {
  const [syncSettings, localSettings] = await Promise.all([
    chrome.storage.sync.get(['voxformServerUrl', 'voxformCount']),
    chrome.storage.local.get(['voxformApiKey'])
  ]);
  const serverUrl = (syncSettings.voxformServerUrl || DEFAULT_SERVER_URL).trim().replace(/\/$/, '');

  // Enforce HTTPS for all non-localhost server URLs
  let parsedServer;
  try {
    parsedServer = new URL(serverUrl);
  } catch {
    throw new Error('Invalid VoxForm server URL configured.');
  }
  const isLocalhost = parsedServer.hostname === 'localhost' || parsedServer.hostname === '127.0.0.1';
  if (parsedServer.protocol !== 'https:' && !isLocalhost) {
    throw new Error('Security Error: VoxForm server URL must use HTTPS.');
  }

  const apiKey = localSettings.voxformApiKey || '';

  const headers = {
    'Content-Type': 'application/json'
  };
  if (apiKey) {
    headers['x-voice-ai-key'] = apiKey;
  }

  const response = await fetch(`${serverUrl}/api/transcribe`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      audioBase64: payload.audioBase64 || '',
      mimeType: payload.mimeType || 'audio/webm',
      questionTitle: payload.questionTitle || 'Form Question',
      questionDescription: payload.questionDescription || '',
      fieldType: payload.fieldType || 'paragraph',
      existingText: payload.existingText || '',
      recognizedText: payload.recognizedText || ''
    })
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.success) {
    throw new Error(data.error || `Server returned status ${response.status}`);
  }

  // Increment dictation counter
  const nextCount = (Number(syncSettings.voxformCount) || 0) + 1;
  await chrome.storage.sync.set({ voxformCount: nextCount });

  return data;
}
