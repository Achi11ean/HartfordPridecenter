import React, { useState } from 'react';
import PridePortraits from './PridePortraits';
import PrideVideoPlayer from './PrideVideoPlayer';
import { mediaUrl } from './prideVideoSource';
import './PrideMedia.css';
export default function PrideMedia({prideId, apiBase, brand, videos = [], loading, error, onRetry}) {
  const [view, setView] = useState('gallery');
  return <section className="prm-hub">
    <header className="prm-header"><div><span className="prm-kicker">{brand?.name || 'Our community'}</span><h2>Every color.<br/><em>Every story.</em></h2></div><div className="prm-switch" role="group" aria-label="Community media view"><button type="button" aria-pressed={view === 'tv'} onClick={() => setView('tv')}>▶ TV</button><button type="button" aria-pressed={view === 'gallery'} onClick={() => setView('gallery')}>▧ Gallery</button></div></header>
    {view === 'gallery' ? <PridePortraits key={prideId} prideId={prideId} apiBase={apiBase} centerName={brand?.name}/> : <section className="prm-tv"><div className="prm-section-heading"><div><span className="prm-kicker">The community channel</span><h2>Pride<span>TV</span></h2></div><button type="button" disabled={loading} onClick={onRetry}>Refresh TV</button></div>{loading ? <p role="status">Tuning in…</p> : error ? <p role="alert" className="prm-message">{error} <button onClick={onRetry}>Try again</button></p> : <TVChannel videos={videos.filter(v => v.is_active !== false && !v.is_archived)}/>}</section>}
  </section>;
}
function TVChannel({videos}) {
  const [selected, setSelected] = useState(null);
  const current = videos.find(v => v.id === selected) || videos[0];
  if (!current) return <div className="prm-empty"><span aria-hidden="true">▶</span><h3>Your community, coming soon.</h3><p>Published videos will appear on Pride TV.</p></div>;
  return <div className="prm-channel"><div className="prm-now"><PrideVideoPlayer key={`${current.id}:${current.video_url}`} video={current}/><span className="prm-kicker">Now showing</span><h3>{current.title}</h3>{current.description && <p>{current.description}</p>}</div><div className="prm-playlist" aria-label="Pride TV videos"><strong>On the channel · {videos.length}</strong>{videos.map((video, index) => <button type="button" key={video.id} aria-pressed={video.id === current.id} onClick={() => setSelected(video.id)}><span className="prm-channel-thumb">{mediaUrl(video.thumbnail_url) ? <img src={mediaUrl(video.thumbnail_url)} alt="" loading="lazy"/> : '▶'}</span><span><small>{String(index+1).padStart(2,'0')}</small><b>{video.title}</b></span></button>)}</div></div>;
}
