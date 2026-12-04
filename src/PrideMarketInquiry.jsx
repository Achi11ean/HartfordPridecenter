import React,{useEffect,useRef,useState} from 'react';
import useMarketContactProfiles from './useMarketContactProfiles';
import {purchaseMessage} from './marketContactProfiles';
import {itemPrice,marketRequest} from './prideMarketUtils';
import './PrideMarketInquiry.css';
export default function PrideMarketInquiry({item,apiBase,onCancel}) {
 const choices=useMarketContactProfiles();
 const [selected,setSelected]=useState(null);
 const profile=selected==='guest'?null:choices.find(p=>p.key===selected)||choices[0]||null;
 const identity=profile?.key||'guest';
 return <div className="pmk-inquiry"><div className="pmk-inquiry-heading"><span className="pmk-eyebrow">A conversation starts here</span><h3>Message {item.pride_name||'the Pride center'}</h3><p>About <strong>{item.title}</strong> · {itemPrice(item)}</p></div>
 <InquiryForm key={`${item.id}:${identity}`} item={item} apiBase={apiBase} profile={profile} choices={choices} selected={identity} onChoose={setSelected} onCancel={onCancel}/></div>;
}
function InquiryForm({item,apiBase,profile,choices,selected,onChoose,onCancel}) {
 const [form,setForm]=useState(()=>({name:profile?.name||'',email:profile?.email||'',phone:profile?.phone||'',message:purchaseMessage(item,itemPrice(item))}));
 const [accepted,setAccepted]=useState(false),[busy,setBusy]=useState(false),[sent,setSent]=useState(false),[error,setError]=useState('');
 const [blocked,setBlocked]=useState(()=>{try{return localStorage.getItem('pride_contact_blocked')==='true';}catch{return false;}});
 const dirty=useRef(new Set()),lock=useRef(false),life=useRef(null),nameInput=useRef(null);
 useEffect(()=>{const c=new AbortController();life.current=c;nameInput.current?.focus();return()=>c.abort();},[]);
 // A late profile fetch can fill untouched fields, but never overwrite typing.
 useEffect(()=>{setForm(prev=>{const next={...prev};for(const k of ['name','email','phone'])if(!dirty.current.has(k)&&profile?.[k])next[k]=profile[k];return next;});},[profile?.name,profile?.email,profile?.phone]);
 function change(key,value){onChoose(selected);dirty.current.add(key);setForm(p=>({...p,[key]:value}));}
 async function send(event){
  event.preventDefault();if(lock.current||sent||blocked||!accepted)return;
  if(!form.name.trim()||!form.email.trim()||!form.message.trim()){setError('Please enter your name, email, and message.');return;}
  if(!/^[1-9]\d*$/.test(String(item.pride_id))){setError('The listing is missing its Pride center.');return;}
  lock.current=true;setBusy(true);setError('');const signal=life.current.signal;
  try{
   const current=await marketRequest(apiBase,`/api/pride-market/public/items/${item.id}`,{signal});
   if(String(current.pride_id)!==String(item.pride_id)||current.status!=='available'||current.is_visible===false)throw new Error('This listing is no longer available.');
   // Existing public contact contract: editable contact details, not authenticated identity claims.
   const result=await marketRequest(apiBase,`/api/pride/${item.pride_id}/contact`,{method:'POST',signal,body:{name:form.name.trim(),email:form.email.trim(),phone:form.phone.trim()||null,message:form.message.trim()}});
   if(signal.aborted)return;
   if(result?.contact_status==='flagged'){
    try{localStorage.setItem('pride_contact_blocked','true');}catch{}
    setBlocked(true);setError('This message was flagged by moderation. Further submissions from this device are disabled.');return;
   }
   if(result?.success===false||result?.error)throw new Error(result.error||'Your message could not be submitted.');
   setSent(true);
  }catch(e){if(!signal.aborted)setError(e.status===404?'This listing is no longer available.':e instanceof TypeError?'Delivery could not be confirmed. Please check with the Pride center before retrying.':e.message||'Could not send your message.');}
  finally{lock.current=false;if(!signal.aborted)setBusy(false);}
 }
 if(sent)return <div className="pmk-success" role="status"><strong>Your inquiry has been submitted.</strong><p>The Pride center can respond using the contact details you provided. This does not reserve the item or take a payment.</p><button type="button" onClick={onCancel}>Back to item</button></div>;
 return <form onSubmit={send} aria-busy={busy}><fieldset disabled={busy||blocked}>
 {choices.length>0&&<label>Contact as<select value={selected} onChange={e=>{if(!dirty.current.size||window.confirm('Switch profiles? This will reset the message and contact fields.'))onChoose(e.target.value);}}>{choices.map(p=><option key={p.key} value={p.key}>{p.label}</option>)}<option value="guest">Guest / enter my details</option></select></label>}
 <div className="pmk-inquiry-fields"><label>Name<input ref={nameInput} autoComplete="name" required maxLength={150} value={form.name} onChange={e=>change('name',e.target.value)}/></label><label>Email<input type="email" autoComplete="email" required maxLength={254} value={form.email} onChange={e=>change('email',e.target.value)}/></label><label>Phone (optional)<input type="tel" autoComplete="tel" maxLength={40} value={form.phone} onChange={e=>change('phone',e.target.value)}/></label></div>
 <label>Message<textarea required rows={9} maxLength={10000} value={form.message} onChange={e=>change('message',e.target.value)}/></label>
 <details><summary>Contact & conduct policy</summary><p>Use this form for respectful inquiries. Your name, email, optional phone number, and message are shared with the selected Pride center so they can respond. Messages are subject to the center’s moderation policy.</p></details>
 <label className="pmk-check"><input type="checkbox" checked={accepted} onChange={e=>setAccepted(e.target.checked)}/>I agree to the contact policy and to being contacted about this inquiry.</label>
 <div className="pmk-links"><button type="submit" className="pmk-primary" disabled={!accepted||busy||blocked}>{busy?'Sending…':item.listing_type==='swap'?'Send swap inquiry':item.listing_type==='donate'?'Send item request':'Send purchase inquiry'}</button><button type="button" onClick={onCancel}>Cancel</button></div></fieldset>
 {blocked&&<p className="pmk-error" role="alert">Contact submissions are disabled on this device.</p>}{error&&<p role="alert" className="pmk-error">{error}</p>}
 <small className="pmk-disclaimer">Review your details before sending. Availability, payment, and pickup are arranged directly with the Pride center.</small></form>;
}
