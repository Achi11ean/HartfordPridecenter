import React, { useState } from 'react';
import { mediaUrl, prideVideoSource } from './prideVideoSource';
import './PrideMedia.css';
export default function PrideVideoPlayer({ video, active = true }) {
  const [started, setStarted] = useState(false);
  const [failed, setFailed] = useState(false);
  const source = prideVideoSource(video?.video_url);
  if (!active) return null;
  if (!source) return <p className="prm-message">Enter a valid video link to preview it.</p>;
  const title = video.title || 'Video preview';
  return <div className="prm-player">
    {source.kind === 'link' ? <p className="prm-message">This link cannot be embedded. Open the original video below.</p> : !started ?
      <button type="button" className="prm-poster" onClick={() => setStarted(true)} aria-label={`Play ${title}`}>
        {mediaUrl(video.thumbnail_url) && <img src={mediaUrl(video.thumbnail_url)} alt="" loading="lazy" onError={e => {e.currentTarget.style.display='none';}}/>}
        <span className="prm-play">▶</span><span className="prm-play-label">Play preview · {source.provider}</span>
      </button> : source.kind === 'direct' ?
      <video src={source.src} controls playsInline preload="metadata" poster={mediaUrl(video.thumbnail_url) || undefined} onError={() => setFailed(true)} aria-label={title} /> :
      <iframe src={source.src} title={title} allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />}
    {failed && <p role="alert" className="prm-message">This video could not play. Check the file format and whether the link is publicly accessible.</p>}
    <div className="prm-player-foot"><a href={source.href} target="_blank" rel="noopener noreferrer">Open original ↗</a>{started && <button type="button" onClick={() => {setStarted(false);setFailed(false);}}>Close player</button>}</div>
    {source.kind === 'embed' && started && <small className="prm-embed-note">Playback depends on the provider’s privacy and embedding settings. If unavailable, open the original.</small>}
  </div>;
}
