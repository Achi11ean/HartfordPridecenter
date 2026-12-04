export const MARKET_API = 'https://singspacebackend.onrender.com';
export const TYPES = {sale:'For sale',swap:'Swap',sale_or_swap:'Sale or swap',donate:'Free / donation'};
export const SOCIALS = ['instagram','facebook','tiktok','youtube','threads','linkedin','x','pinterest','bluesky'];
export const COMPLETE = ['sold','swapped','donated'];
export function safeMarketUrl(value) {try {const u=new URL(String(value||'').trim());return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?u.href:'';}catch{return '';}}
export function itemPrice(item) {return item.listing_type==='donate'?'Free':item.listing_type==='swap'?'Let’s swap':item.price!=null&&Number.isFinite(Number(item.price))?new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(Number(item.price)):'Ask for price';}
export function itemPayload(draft) {
  const images=String(draft.images||'').split('\n').map(s=>s.trim()).filter(Boolean);
  if(images.length>5||images.some(s=>!safeMarketUrl(s)||s.includes(','))) throw new Error('Use up to five valid image URLs, one per line, without commas.');
  const price=['sale','sale_or_swap'].includes(draft.listing_type)?Number(draft.price):draft.listing_type==='donate'?0:null;
  if(['sale','sale_or_swap'].includes(draft.listing_type)&&(String(draft.price).trim()===''||!Number.isFinite(price)||price<0))throw new Error('Enter a valid price.');
  if(draft.purchase_url&&!safeMarketUrl(draft.purchase_url))throw new Error('Enter a valid purchase URL.');
  const {images:_,...data}=draft;
  return {...data,title:draft.title.trim(),price,image_urls:images,shipping_available:!!draft.shipping_available,pickup_only:!draft.shipping_available};
}
export async function marketRequest(base,path,{token,signal,method='GET',body}={}) {
  const response=await fetch(base.replace(/\/$/,'')+path,{method,signal,cache:'no-store',headers:{...(token?{Authorization:`Bearer ${token}`} : {}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
  const data=await response.json().catch(()=>({}));
  if(!response.ok){const error=new Error(data.error||`Request failed (${response.status}).`);error.status=response.status;throw error;}return data;
}
