async function req(method, path, body) {
  const res = await fetch(path, {
    method,
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'Something went wrong.'), { status: res.status });
  return data;
}

export const api = {
  getState: () => req('GET', '/api/state'),
  addPlaylist: (p) => req('POST', '/api/playlists', p),
  updatePlaylist: (id, p) => req('PATCH', `/api/playlists/${id}`, p),
  deletePlaylist: (id) => req('DELETE', `/api/playlists/${id}`),
  getChannels: (id, refresh = false) => req('GET', `/api/playlists/${id}/channels${refresh ? '?refresh=1' : ''}`),
  getGuide: (id) => req('GET', `/api/guide?playlist=${encodeURIComponent(id)}`),
  setFavorite: (channelId, on) => req('PUT', '/api/favorites', { channelId, on }),
  setLast: (channelId) => req('PUT', '/api/last', { channelId }),
  probe: (channelId) => req('GET', `/api/probe?c=${encodeURIComponent(channelId)}`),
  oneoff: (url, headers) => req('POST', '/api/oneoff', { url, headers }),
  setFailed: (channelId, failed) => req('PUT', '/api/failed', { channelId, failed }),
  clearFailed: () => req('DELETE', '/api/failed', {}),
};
