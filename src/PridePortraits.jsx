import React, { useEffect, useMemo, useRef, useState } from 'react';
import { mediaUrl } from './prideVideoSource';
import './PrideMedia.css';

export default function PridePortraits({ prideId, apiBase = 'https://singspacebackend.onrender.com', centerName = 'Our community' }) {
  const [photos, setPhotos] = useState([]), [loading, setLoading] = useState(true), [error, setError] = useState(''), [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError(''); setPhotos([]);
    fetch(`${apiBase.replace(/\/$/, '')}/api/public/prides/${encodeURIComponent(prideId)}/portraits`, {signal:controller.signal, cache:'no-store'})
      .then(async response => { const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Could not load photos.'); if (String(data.pride_id) !== String(prideId) || !Array.isArray(data.photos)) throw new Error('Could not load photos.'); return data.photos; })
      .then(data => { if (!controller.signal.aborted) setPhotos(data.filter(p => String(p.pride_id) === String(prideId) && mediaUrl(p.media_url))); })
      .catch(err => {if (!controller.signal.aborted) setError(err.message);})
      .finally(() => {if (!controller.signal.aborted) setLoading(false);});
    return () => controller.abort();
  }, [prideId, apiBase, revision]);
  return <section className="prm-portraits" aria-label={`${centerName} photos`}>
    <div className="prm-section-heading"><div><span className="prm-kicker">A community in full color</span><h2>Pride<span>Portraits</span></h2><p>Our people. Our moments. Our pride.</p></div><button type="button" disabled={loading} onClick={() => setRevision(n => n+1)}>Refresh photos</button></div>
    {loading ? <div className="prm-skeletons" role="status" aria-label="Loading photos">{[0,1,2,3].map(n => <span key={n}/>)}</div> : error ? <p role="alert" className="prm-message">{error} <button onClick={() => setRevision(n => n+1)}>Try again</button></p> : <PortraitGrid photos={photos} />}
  </section>;
}
function PortraitImage({ photo }) {
  const [failed, setFailed] = useState(false);
  return failed ? <span className="prm-image-failed">Photo unavailable</span> : <img src={mediaUrl(photo.media_url)} alt={photo.caption || 'Pride community moment'} loading="lazy" decoding="async" onError={() => setFailed(true)}/>;
}
function PortraitGrid({ photos }) {
  const [selected, setSelected] = useState(null);
  const dialog = useRef(null), opener = useRef(null), touch = useRef(null);
  const current = photos[selected];
  const caption = useMemo(() => current?.caption || 'A moment together', [current]);
  function close() { dialog.current?.close(); setSelected(null); opener.current?.focus(); }
  function move(delta) { setSelected(n => (n + delta + photos.length) % photos.length); }
  useEffect(() => { if (selected !== null && !dialog.current?.open) dialog.current?.showModal(); }, [selected]);
  if (!photos.length) return <div className="prm-empty"><span aria-hidden="true">▧</span><h3>The first memories are still to come.</h3><p>Community photos will appear here once they’re published.</p></div>;
  return <><div className="prm-photo-count">{photos.length} {photos.length === 1 ? 'moment' : 'moments'} worth sharing <span>Tap a photo to explore ↗</span></div>
    <div className="prm-masonry">{photos.map((photo, index) => <button type="button" className="prm-photo" key={photo.id} onClick={event => {opener.current = event.currentTarget;setSelected(index);}} aria-label={`Open photo ${index+1}: ${photo.caption || 'Pride community moment'}`}><PortraitImage photo={photo}/><span className="prm-photo-caption"><small>{String(index+1).padStart(2,'0')}</small>{photo.caption || 'Together, in full color'}<b aria-hidden="true">↗</b></span></button>)}</div>
    <dialog ref={dialog} className="prm-lightbox" aria-label="Photo viewer" onCancel={event => {event.preventDefault();close();}} onClick={event => {if(event.target === event.currentTarget) close();}} onKeyDown={event => {if(event.key === 'ArrowRight'){event.preventDefault();move(1);} if(event.key === 'ArrowLeft'){event.preventDefault();move(-1);}}} onTouchStart={event => {touch.current = event.touches[0].clientX;}} onTouchEnd={event => {if(touch.current !== null){const dx=event.changedTouches[0].clientX-touch.current;if(Math.abs(dx)>65) move(dx<0?1:-1);touch.current=null;}}}>
      {current && <><div className="prm-lightbox-top"><span>{selected+1} / {photos.length}</span><button type="button" autoFocus onClick={close} aria-label="Close photo viewer">Close ✕</button></div><img key={current.id} src={mediaUrl(current.media_url)} alt={caption}/><div className="prm-lightbox-bottom"><button type="button" onClick={() => move(-1)} disabled={photos.length<2} aria-label="Previous photo">←</button><p>{caption}</p><button type="button" onClick={() => move(1)} disabled={photos.length<2} aria-label="Next photo">→</button></div></>}
    </dialog></>;
}
