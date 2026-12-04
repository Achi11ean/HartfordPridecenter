import React, { useState, useId } from 'react';
import './PrideStoreDesign.css';

const rainbow=['#e58b91','#efb178','#f5d68b','#88bba0','#83b8ce','#ae95c9'];
function Stall({x,y,color,sign,kind}) {
 return <g transform={`translate(${x} ${y})`}>
 <rect x="8" y="38" width="150" height="116" rx="4" fill="#fff0d9" stroke="#99765c"/>
 <rect x="17" y="53" width="132" height="67" fill="#765c64"/>
 <rect x="48" y="5" width="70" height="22" rx="3" fill="#fff7e6" stroke="#b18c67"/>
 <text x="83" y="20" textAnchor="middle" fontSize="10" fontWeight="700" fill="#614b56" letterSpacing="1">{sign}</text>
 {Array.from({length:6},(_,i)=><path key={i} d={`M${i*28} 30h28l-3 31q-11 12-22 0Z`} fill={i%2?'#fff1dd':color} stroke="#9e7966" strokeWidth=".5"/>)}
 {Array.from({length:4},(_,i)=><g key={i} transform={`translate(${29+i*30} 88)`}>{kind==='flowers'?<><path d="M0 24L-6 0M0 24L8 -2M0 24V-8" stroke="#9bc79c" strokeWidth="2"/>{[-6,0,8].map((n,j)=><circle key={j} cx={n} cy={j===1?-8:0} r="6" fill={rainbow[(i+j)%6]}/>)}<path d="M-8 14H8L5 30H-5Z" fill="#d6a478"/></>:kind==='books'?<g transform={`rotate(${i%2?8:-7})`}><rect x="-9" y="-9" width="19" height="37" rx="2" fill={rainbow[i]}/><path d="M-5 -5V23M0 0h6M0 5h6" stroke="#fff3db"/></g>:<><path d="M-10 2H10L13 27H-13Z" fill={rainbow[i]}/><path d="M-5 3V-2a5 5 0 0 1 10 0V3" fill="none" stroke="#f9e6c4" strokeWidth="2"/><path d="M0 17C-12 8 -3 5 0 11C4 5 12 8 0 17" fill="#fff4df"/></>}</g>)}
 <rect x="5" y="119" width="156" height="9" rx="2" fill="#b28665"/><path d="M12 128H154V154H12Z" fill={color}/><path d="M20 134H146V148H20Z" fill="#fff3dc" opacity=".35"/>
 </g>;
}
function Shopper({x,y,skin,hair,coat,pants,style='short',bag='#e8b77d',delay=0,scale=1,chair=false}){
 return <g transform={`translate(${x} ${y}) scale(${scale})`}><ellipse cy="90" rx="27" ry="5" fill="#564654" opacity=".15"/><g className="pms-person" style={{animationDelay:`${delay}s`}}>
 {chair?<><circle cx="-9" cy="65" r="23" fill="#56495c" stroke="#e9c88e" strokeWidth="3"/><circle cx="-9" cy="65" r="15" fill="none" stroke="#fff0d9" strokeWidth="2"/><path d="M-9 43V87M-30 65H12M-24 50L6 80M6 50L-24 80" stroke="#e5d4bf"/><path d="M-19 31V54H19L29 79H40" fill="none" stroke="#675669" strokeWidth="5"/><circle cx="36" cy="84" r="6" fill="#675669"/><path d="M-6 45L21 52L27 74" stroke={pants} strokeWidth="13" strokeLinecap="round"/></>:<><path className="pms-leg-a" d="M-9 45L-10 65L-15 85" stroke={pants} strokeWidth="12" strokeLinecap="round" fill="none"/><path className="pms-leg-b" d="M9 45L12 66L16 85" stroke={pants} strokeWidth="12" strokeLinecap="round" fill="none"/><path d="M-21 87h15M11 87h14" stroke="#493d50" strokeWidth="6" strokeLinecap="round"/></>}
 {style==='long'&&<path d="M-20 -24Q-29 -6 -24 21H23Q29 -9 15 -25Z" fill={hair}/>}
 <path d="M-12 6Q0 1 12 6L23 42Q0 53 -23 42Z" fill={coat} stroke="#634c5a" strokeOpacity=".35"/>
 <path d="M-9 3V-7H9V3Q0 10 -9 3" fill={skin}/>
 <g className="pms-arm" style={{animationDelay:`${delay}s`}}><path d="M-13 12L-24 30L-21 48" stroke={coat} strokeWidth="10" fill="none" strokeLinecap="round"/><circle cx="-21" cy="48" r="5" fill={skin}/>{!chair&&<><path d="M-33 56H-9L-5 79H-37Z" fill={bag} stroke="#9f7566"/><path d="M-28 57V51a7 7 0 0 1 14 0V57" fill="none" stroke="#805b55" strokeWidth="2"/><path d="M-21 70C-31 62 -23 59 -21 64C-17 59 -11 62 -21 70" fill="#fff4df"/></>}</g>
 <path d="M13 12L23 29L15 40" stroke={coat} strokeWidth="10" fill="none" strokeLinecap="round"/><circle cx="15" cy="40" r="5" fill={skin}/>
 <ellipse cy="-12" rx="18" ry="21" fill={skin}/>
 {style==='wrap'?<path d="M-19 3Q-32 -20 -12 -35Q12 -43 24 -17L20 10L12 -1Q24 -25 3 -28Q-15 -28 -17 -8L-12 8Z" fill={hair}/>:style==='curly'?<g fill={hair}>{[-17,-8,2,12,19].map((a,i)=><circle key={i} cx={a} cy={-28+Math.abs(a)/4} r="10"/>)}<circle cx="-18" cy="-17" r="8"/><circle cx="18" cy="-18" r="7"/></g>:<path d="M-18 -8Q-27 -36 0 -35Q25 -35 19 -10L12 -23Q-2 -17 -14 -24Z" fill={hair}/>}
 <circle cx="-6" cy="-13" r="1.6" fill="#49303b"/><circle cx="7" cy="-13" r="1.6" fill="#49303b"/><path d="M-4 -3Q1 2 6 -3" fill="none" stroke="#824b4b" strokeWidth="1.5" strokeLinecap="round"/>
 {style==='gray'&&<g fill="none" stroke="#715768" strokeWidth="1.5"><circle cx="-7" cy="-13" r="5"/><circle cx="7" cy="-13" r="5"/><path d="M-2 -13H2"/></g>}
 </g></g>;
}
export default function PrideMarketScene(){
 const [paused,setPaused]=useState(false);const uid=useId().replace(/:/g,'');
 return <figure className={`pms-scene${paused?' is-paused':''}`}>
 <div className="pms-scene-label">✦ &nbsp; A MARKET FOR EVERYONE &nbsp; ✦</div>
 <svg viewBox="0 0 720 360" role="img" aria-label="An illustrated outdoor Pride market with colorful stalls, shoppers of different ages and skin tones, a wheelchair user, a shopper wearing a headscarf, flowers, books and handmade gifts.">
 <defs><linearGradient id={`${uid}-sky`} x2="0" y2="1"><stop stopColor="#f7dfc6"/><stop offset="1" stopColor="#fff3db"/></linearGradient></defs>
 <rect x="5" y="5" width="710" height="350" rx="18" fill={`url(#${uid}-sky)`}/>
 <circle cx="610" cy="60" r="31" fill="#f6cb83" opacity=".8"/>
 <g className="pms-cloud" fill="#fff9ed" opacity=".9"><path d="M45 58Q36 43 54 39Q60 20 80 36Q102 27 109 46Q128 48 121 58Z"/><path d="M477 47Q468 34 484 29Q499 10 516 28Q537 22 547 40L553 47Z"/></g>
 <g fill="none" strokeWidth="8" opacity=".85">{rainbow.map((c,i)=><path key={c} d={`M${250+i*9} 146V108a${110-i*9} ${85-i*6} 0 0 1 ${220-i*18} 0v38`} stroke={c}/>)}</g>
 <path d="M5 203Q130 153 240 202T465 194T715 192V355H5Z" fill="#dce3bc"/>
 <path d="M5 269Q220 225 415 255T715 244V355H5Z" fill="#e7c5a1"/>
 <path d="M5 315Q200 284 390 312T715 300" stroke="#f6dfc5" strokeWidth="2" fill="none"/>
 <g fill="#88a98b"><circle cx="39" cy="149" r="35"/><circle cx="68" cy="166" r="30"/><circle cx="687" cy="142" r="37"/><circle cx="655" cy="167" r="26"/></g>
 <path d="M29 194V116M691 194V110" stroke="#94745f" strokeWidth="6"/>
 <path d="M25 41Q360 145 695 41" stroke="#9a7464" strokeWidth="1.5" fill="none"/>
 {Array.from({length:19},(_,i)=>{const x=35+i*36,t=(x-25)/670,y=41+208*t*(1-t);return <g key={i} transform={`translate(${x} ${y})`}><path className="pms-flag" style={{animationDelay:`${i*.12}s`}} d="M0 0L20 1L10 21Z" fill={rainbow[i%6]}/></g>})}
 <Stall x={55} y={102} color="#bd777d" sign="FLOWERS" kind="flowers"/><Stall x={276} y={106} color="#829e8a" sign="BOOKS" kind="books"/><Stall x={495} y={102} color="#9a85bd" sign="MAKERS" kind="gifts"/>
 <Shopper x={110} y={181} skin="#9c6348" hair="#352c37" coat="#e4b46c" pants="#6d596e" style="curly" scale={.83}/>
 <Shopper x={226} y={206} skin="#e4ae85" hair="#a05d49" coat="#9bafcf" pants="#4f657a" style="long" delay={-1.4}/>
 <Shopper x={298} y={221} skin="#764633" hair="#342d34" coat="#bd7898" pants="#596b79" style="short" delay={-2.1} chair/>
 <Shopper x={400} y={195} skin="#bd825b" hair="#788e9c" coat="#d6ab70" pants="#77627d" style="wrap" delay={-.8}/>
 <Shopper x={489} y={225} skin="#f0c4a0" hair="#d9d1c9" coat="#819f8b" pants="#74677e" style="gray" delay={-1.7} scale={.94}/>
 <Shopper x={590} y={188} skin="#ad775a" hair="#322b31" coat="#b494cb" pants="#536c72" style="curly" delay={-2.6}/>
 <Shopper x={644} y={236} skin="#e2a477" hair="#553e38" coat="#e59a9b" pants="#66628b" delay={-.5} scale={.62}/>
 <g className="pms-twinkle" fill="#fff9e7"><path d="M243 110l4 10 10 4-10 4-4 10-4-10-10-4 10-4Z"/><path d="M465 137l3 7 7 3-7 3-3 7-3-7-7-3 7-3Z"/></g>
 </svg><figcaption><span>Little finds. Big community.</span><button type="button" onClick={()=>setPaused(p=>!p)} aria-pressed={paused}>{paused?'Play animation':'Pause animation'}</button></figcaption></figure>;
}
