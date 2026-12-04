export function mediaUrl(value) {
  try { const u = new URL(String(value || '').trim()); return ['https:', 'http:'].includes(u.protocol) && !u.username && !u.password ? u.href : ''; } catch { return ''; }
}
export function prideVideoSource(value) {
  const raw = String(value || '').trim();
  if (/^[\w-]{11}$/.test(raw)) return {kind:'embed', provider:'YouTube', src:`https://www.youtube-nocookie.com/embed/${raw}`, href:`https://www.youtube.com/watch?v=${raw}`};
  const href = mediaUrl(raw);
  if (!href) return null;
  const u = new URL(href), host = u.hostname.replace(/^www\./, ''), parts = u.pathname.split('/').filter(Boolean);
  if (['youtube.com','m.youtube.com','music.youtube.com','youtube-nocookie.com','youtu.be'].includes(host)) {
    const id = host === 'youtu.be' ? parts[0] : ['embed','shorts','live','v'].includes(parts[0]) ? parts[1] : u.searchParams.get('v');
    return /^[\w-]{11}$/.test(id || '') ? {kind:'embed', provider:'YouTube', src:`https://www.youtube-nocookie.com/embed/${id}`, href} : {kind:'link',href};
  }
  if (['instagram.com','m.instagram.com'].includes(host)) {
    return /^(reel|reels|tv|p)$/.test(parts[0]) && /^[\w-]+$/.test(parts[1] || '') ? {kind:'embed',provider:'Instagram',src:`https://www.instagram.com/${parts[0]}/${parts[1]}/embed/`,href} : {kind:'link',href};
  }
  if (['facebook.com','m.facebook.com','web.facebook.com','fb.watch'].includes(host)) return {kind:'embed',provider:'Facebook',src:`https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(href)}&show_text=false`,href};
  return {kind:'direct', provider:'Video', src:href, href};
}
