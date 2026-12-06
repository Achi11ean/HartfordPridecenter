// PridePodHeader.jsx — animated "ON AIR" podcast header for the Pride Pod tab.
// One self-contained component: no props, its own styles, and no dependencies
// beyond React and react-icons (both already used by HomePage).
//
// Usage:   import PridePodHeader from "./PridePodHeader";
//          <PridePodHeader />   (render it directly above <HartfordPridePod />)
import React from "react";
import { FaHeart, FaStar } from "react-icons/fa";

const BRIGHT = ["#ff8993", "#ffbb7a", "#ffe680", "#95e0ae", "#9ac8ff", "#c5a2ff"];
// L G B T Q I A + — one colour per character (trans pink/blue sneak in at the end).
const LETTERS = [
  ["L", "#ff8993"], ["G", "#ffbb7a"], ["B", "#ffe680"], ["T", "#95e0ae"],
  ["Q", "#9ac8ff"], ["I", "#c5a2ff"], ["A", "#f5a9b8"], ["+", "#5bcefa"],
];
const BAR_COUNT = 48;
// Deterministic "random" bar settings so server and client render identically.
const BARS = Array.from({ length: BAR_COUNT }, (_, i) => ({
  color: BRIGHT[Math.min(BRIGHT.length - 1, Math.floor((i / BAR_COUNT) * BRIGHT.length))],
  rest: (0.25 + ((i * 7) % 9) / 12).toFixed(2),
  duration: `${(0.6 + ((i * 5) % 7) * 0.12).toFixed(2)}s`,
  delay: `${(-i * 0.11).toFixed(2)}s`,
}));
const FLOATERS = [
  { Icon: FaHeart, x: "2%", color: "#ff8993", size: 13, delay: "0s", dx: "-12px" },
  { Icon: FaStar, x: "14%", color: "#ffe680", size: 11, delay: "1.4s", dx: "10px" },
  { Icon: FaHeart, x: "76%", color: "#9ac8ff", size: 12, delay: "0.7s", dx: "12px" },
  { Icon: FaStar, x: "88%", color: "#95e0ae", size: 10, delay: "2.2s", dx: "-8px" },
  { Icon: FaHeart, x: "96%", color: "#c5a2ff", size: 13, delay: "3.1s", dx: "14px" },
];

function PodcastMascot() {
  return (
    <svg className="ppd-svg" viewBox="0 0 200 215" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="ppd-rb" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#ff8993" /><stop offset=".2" stopColor="#ffbb7a" />
          <stop offset=".4" stopColor="#ffe680" /><stop offset=".6" stopColor="#95e0ae" />
          <stop offset=".8" stopColor="#9ac8ff" /><stop offset="1" stopColor="#c5a2ff" />
        </linearGradient>
        <linearGradient id="ppd-body" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#ffffff" /><stop offset=".55" stopColor="#ecdff5" /><stop offset="1" stopColor="#bfa6d4" />
        </linearGradient>
        <linearGradient id="ppd-cup" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#7a4f98" /><stop offset="1" stopColor="#3a2350" />
        </linearGradient>
      </defs>

      {/* Sound waves pulsing out from the headphones */}
      <g fill="none" strokeLinecap="round" strokeWidth="5">
        <path className="ppd-wave" style={{ "--wd": "0s" }} stroke="#ff8993" d="M40 72q-9 18 0 36" />
        <path className="ppd-wave" style={{ "--wd": ".25s" }} stroke="#ffe680" d="M27 62q-15 28 0 56" />
        <path className="ppd-wave" style={{ "--wd": ".5s" }} stroke="#9ac8ff" d="M14 52q-21 38 0 76" />
        <path className="ppd-wave" style={{ "--wd": "0s" }} stroke="#ff8993" d="M160 72q9 18 0 36" />
        <path className="ppd-wave" style={{ "--wd": ".25s" }} stroke="#95e0ae" d="M173 62q15 28 0 56" />
        <path className="ppd-wave" style={{ "--wd": ".5s" }} stroke="#c5a2ff" d="M186 52q21 38 0 76" />
      </g>

      {/* Stand */}
      <ellipse cx="100" cy="203" rx="42" ry="7" fill="#3b2850" />
      <rect x="95" y="158" width="10" height="44" rx="4" fill="#8f77a8" />
      <path d="M68 112v16a32 32 0 0 0 64 0v-16" fill="none" stroke="#a48bbb" strokeWidth="6" strokeLinecap="round" />

      {/* The little podcaster */}
      <g className="ppd-bob">
        <rect x="68" y="52" width="64" height="94" rx="32" fill="url(#ppd-body)" stroke="#a48bbb" strokeWidth="2" />
        <path d="M100 139C88 131 85 123 90 119C94 116 99 118 100 122C101 118 106 116 110 119C115 123 112 131 100 139Z" fill="url(#ppd-rb)" />
        <path d="M58 90A42 46 0 0 1 142 90" fill="none" stroke="url(#ppd-rb)" strokeWidth="8" strokeLinecap="round" />
        <rect x="50" y="76" width="17" height="34" rx="8" fill="url(#ppd-cup)" />
        <rect x="133" y="76" width="17" height="34" rx="8" fill="url(#ppd-cup)" />
        <circle cx="58.5" cy="93" r="3.5" fill="#ff8993" /><circle cx="141.5" cy="93" r="3.5" fill="#9ac8ff" />
        <g className="ppd-eyes"><ellipse cx="88" cy="84" rx="3.6" ry="4.4" fill="#2d1f3d" /><ellipse cx="112" cy="84" rx="3.6" ry="4.4" fill="#2d1f3d" /></g>
        <circle cx="80" cy="96" r="5" fill="#ff8993" opacity=".45" /><circle cx="120" cy="96" r="5" fill="#ff8993" opacity=".45" />
        <g className="ppd-mouth"><path d="M91 97q9 13 18 0z" fill="#5a2147" /><ellipse cx="100" cy="101.5" rx="4" ry="2.2" fill="#ff8993" /></g>
      </g>
    </svg>
  );
}

export default function PridePodHeader() {
  return (
    <div className="ppd">
      <style>{PPD_STYLES}</style>

      <div className="ppd-art">
        <PodcastMascot />
        {FLOATERS.map(({ Icon, x, color, size, delay, dx }, i) => (
          <span key={i} className="ppd-float" aria-hidden="true" style={{ "--x": x, "--c": color, "--s": `${size}px`, "--dl": delay, "--dx": dx }}><Icon /></span>
        ))}
      </div>

      <div className="ppd-copy">
        <p className="ppd-eyebrow">Hartford Pride Center presents</p>
        <h3 className="ppd-title">Pride <em>Pod</em></h3>
        <p className="ppd-tagline">Local voices. Shared stories. Every one of us, on the air.</p>
        <span className="ppd-letters" role="img" aria-label="LGBTQIA+ community">
          {LETTERS.map(([char, color], i) => (
            <span key={char} aria-hidden="true" className="ppd-letter" style={{ "--c": color, "--i": i }}>{char}</span>
          ))}
        </span>
      </div>

      <div className="ppd-sign">
        <div className="ppd-onair"><span className="ppd-rec" aria-hidden="true" /><span className="ppd-onair-text">ON AIR</span></div>
        <span className="ppd-live-line">Live from Hartford</span>
      </div>

      <div className="ppd-eq" aria-hidden="true">
        {BARS.map((bar, i) => (
          <span key={i} className="ppd-bar" style={{ "--c": bar.color, "--h": bar.rest, "--d": bar.duration, "--dl": bar.delay }} />
        ))}
      </div>
    </div>
  );
}

const PPD_STYLES = `
.ppd{--ppd-pad:clamp(16px,3vw,32px);--ppd-top:26px;position:relative;display:grid;grid-template-columns:minmax(120px,170px) minmax(0,1fr) auto;grid-template-areas:"art copy sign" "eq eq eq";align-items:center;column-gap:clamp(16px,3vw,34px);row-gap:6px;margin:0 0 18px;padding:var(--ppd-top) var(--ppd-pad) 0;min-width:0;overflow:hidden;color:#f6ecfa;border:1px solid #81528a;border-radius:22px;background:radial-gradient(ellipse at 0 0,#8c2d6c65,transparent 50%),radial-gradient(ellipse at 100% 100%,#1b636b65,transparent 50%),#21142e;box-shadow:0 12px 30px #3a1f4a26}
.ppd::before{content:"";position:absolute;inset:0 0 auto;height:5px;background:linear-gradient(90deg,#ff8993,#ffbb7a,#ffe680,#95e0ae,#9ac8ff,#c5a2ff,#ff8993) 0 0/300px 100% repeat-x;animation:ppd-slide 6s linear infinite}
.ppd *{box-sizing:border-box}

.ppd-art{grid-area:art;position:relative;align-self:end;justify-self:center;width:100%;max-width:170px;aspect-ratio:200/215}
.ppd-art::before{content:"";position:absolute;inset:6% 0 8%;border-radius:50%;background:radial-gradient(circle,#c5a2ff40,#ff899320 45%,transparent 68%);animation:ppd-halo 3.2s ease-in-out infinite}
.ppd-svg{position:relative;display:block;width:100%;height:100%;overflow:visible}
.ppd-bob{transform-box:fill-box;transform-origin:50% 100%;animation:ppd-bob 3.2s ease-in-out infinite}
.ppd-eyes{transform-box:fill-box;transform-origin:50% 50%;animation:ppd-blink 4.6s infinite}
.ppd-mouth{transform-box:fill-box;transform-origin:50% 0;animation:ppd-talk .55s ease-in-out infinite alternate}
.ppd-wave{opacity:.85;animation:ppd-wave 1.8s ease-in-out var(--wd,0s) infinite}
.ppd-float{position:absolute;bottom:58%;left:var(--x);font-size:var(--s);line-height:1;color:var(--c);opacity:0;pointer-events:none;animation:ppd-float 4.8s ease-in var(--dl) infinite}

.ppd .ppd-eyebrow{margin:0;font-size:10px;font-weight:750;letter-spacing:1.7px;text-transform:uppercase;line-height:1.5;color:#c9b0d9}
.ppd-copy{grid-area:copy;min-width:0;padding-bottom:6px}
.ppd .ppd-title{margin:4px 0 2px;color:#fff3fa;font-size:clamp(32px,4.6vw,50px);font-weight:600;line-height:1.1;letter-spacing:-1.4px}
.ppd .ppd-title em{font-weight:400;padding-right:.08em;background:linear-gradient(100deg,#ff8993 0%,#ffbb7a 22%,#ffe680 40%,#95e0ae 58%,#9ac8ff 78%,#c5a2ff 100%);-webkit-background-clip:text;background-clip:text;color:transparent}
.ppd .ppd-tagline{margin:0;font-size:13px;line-height:1.6;color:#dccbe7}
.ppd-letters{display:flex;flex-wrap:wrap;gap:6px;margin-top:14px}
.ppd-letter{display:inline-grid;place-items:center;width:28px;height:28px;border-radius:9px;font-size:13px;font-weight:800;line-height:1;color:var(--c);background:#ffffff12;border:1px solid color-mix(in srgb,var(--c) 55%,transparent);animation:ppd-hop 2.6s ease-in-out calc(var(--i) * .13s) infinite}

.ppd-sign{grid-area:sign;position:relative;align-self:start;justify-self:end;display:flex;flex-direction:column;align-items:center;gap:9px;margin-top:calc(var(--ppd-top) * -1);padding-top:32px}
.ppd-sign::before,.ppd-sign::after{content:"";position:absolute;top:0;width:2px;height:36px;background:#b9a1c9aa}
.ppd-sign::before{left:24%}.ppd-sign::after{right:24%}
.ppd-onair{position:relative;display:flex;align-items:center;gap:11px;padding:11px 20px;border:3px solid transparent;border-radius:14px;background-image:linear-gradient(#1a0f26,#1a0f26),linear-gradient(90deg,#ff8993,#ffbb7a,#ffe680,#95e0ae,#9ac8ff,#c5a2ff,#ff8993);background-origin:padding-box,border-box;background-clip:padding-box,border-box;background-size:100% 100%,300px 100%;background-repeat:no-repeat,repeat-x;animation:ppd-sign-slide 6s linear infinite,ppd-glow 2.4s ease-in-out infinite}
.ppd-rec{width:12px;height:12px;flex-shrink:0;border-radius:50%;background:#ff4d6d;animation:ppd-rec 1.2s ease-in-out infinite}
.ppd-onair-text{font-size:22px;font-weight:800;letter-spacing:3px;line-height:1.2;white-space:nowrap;background:linear-gradient(90deg,#ff8993,#ffbb7a,#ffe680,#95e0ae,#9ac8ff,#c5a2ff);-webkit-background-clip:text;background-clip:text;color:transparent}
.ppd-live-line{font-size:10px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;color:#d4bfe0}

.ppd-eq{grid-area:eq;display:flex;align-items:flex-end;justify-content:space-between;gap:clamp(3px,.5vw,6px);height:46px;margin:6px calc(var(--ppd-pad) * -1) 0}
.ppd-bar{flex:1;min-width:2px;height:100%;border-radius:4px 4px 0 0;background:var(--c);opacity:.92;transform-origin:bottom;transform:scaleY(var(--h));animation:ppd-eq var(--d) ease-in-out var(--dl) infinite}

@keyframes ppd-slide{from{background-position:0 0}to{background-position:300px 0}}
@keyframes ppd-sign-slide{from{background-position:0 0,0 0}to{background-position:0 0,300px 0}}
@keyframes ppd-glow{0%,100%{box-shadow:0 0 12px #ff899340,0 0 28px #c5a2ff22}50%{box-shadow:0 0 18px #ff899385,0 0 44px #c5a2ff48}}
@keyframes ppd-rec{0%,100%{transform:scale(1);box-shadow:0 0 0 0 #ff4d6d99}50%{transform:scale(1.18);box-shadow:0 0 0 7px #ff4d6d00}}
@keyframes ppd-eq{0%,100%{transform:scaleY(.18)}50%{transform:scaleY(1)}}
@keyframes ppd-bob{0%,100%{transform:translateY(0) rotate(-1.5deg)}50%{transform:translateY(-5px) rotate(1.5deg)}}
@keyframes ppd-blink{0%,92%,100%{transform:scaleY(1)}96%{transform:scaleY(.1)}}
@keyframes ppd-talk{from{transform:scaleY(.55)}to{transform:scaleY(1)}}
@keyframes ppd-wave{0%,100%{opacity:.15}50%{opacity:1}}
@keyframes ppd-halo{0%,100%{transform:scale(.94);opacity:.75}50%{transform:scale(1.06);opacity:1}}
@keyframes ppd-float{0%{opacity:0;transform:translate(0,0) scale(.6)}15%{opacity:.95}100%{opacity:0;transform:translate(var(--dx),-70px) scale(1.1)}}
@keyframes ppd-hop{0%,60%,100%{transform:translateY(0)}30%{transform:translateY(-5px)}}

@media(max-width:760px){
.ppd{--ppd-top:22px;grid-template-columns:minmax(96px,128px) minmax(0,1fr);grid-template-areas:"sign sign" "art copy" "eq eq";column-gap:16px;border-radius:18px}
.ppd-sign{justify-self:center;padding-bottom:8px}
.ppd-onair-text{font-size:20px}
}
@media(max-width:480px){
.ppd{grid-template-columns:minmax(0,1fr);grid-template-areas:"sign" "art" "copy" "eq";text-align:center}
.ppd-art{max-width:140px}
.ppd-letters{justify-content:center}
.ppd .ppd-tagline{font-size:12px}
.ppd-bar:nth-child(even){display:none}
}
@media(forced-colors:active){.ppd .ppd-title em,.ppd-onair-text{background:none;color:CanvasText}.ppd-onair{border-color:CanvasText}}
@media(prefers-reduced-motion:reduce){.ppd *,.ppd *::before,.ppd::before{animation:none!important}.ppd-float{display:none}.ppd-wave{opacity:.85}}
`;