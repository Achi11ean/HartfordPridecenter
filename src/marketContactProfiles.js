const text=(...values)=>values.find(v=>typeof v==='string'&&v.trim())?.trim()||'';
export function contactProfile(role,label,auth,tokenKeys,profile) {
 if(!auth||auth.loaded===false||auth.loading||auth.isLoading||auth.loadingAuth||auth.isAuthenticated===false||!tokenKeys.some(k=>typeof auth[k]==='string'&&auth[k].trim()))return null;
 const p=profile||{};
 if(p.is_active===false||p.is_blocked===true)return null;
 const name=text(p.name,[p.first_name,p.last_name].filter(Boolean).join(' '),p.organizer_name,p.artist_name,p.dj_name,p.event_name,p.business_name,p.username);
 return {key:`${role}:${p.id??auth.adminId??auth.prideId??'session'}`,label:`${label}${name?' · '+name:''}`,name,email:text(p.email,p.business_email,p.contact_email),phone:text(p.phone,p.phone_number),role};
}
export function purchaseMessage(item,price) {
 const intent=item.listing_type==='swap'?'swap for':item.listing_type==='donate'?'request':'purchase';
 return `Hello ${item.pride_name||'Pride team'},\n\nI would like to ${intent} “${item.title}”.\n\nPride Market item #${item.id}\nListed price: ${price}\n${item.category?'Category: '+item.category+'\n':''}${item.size?'Size: '+item.size+'\n':''}${item.condition?'Condition: '+item.condition+'\n':''}${item.shipping_available?'Shipping available':item.pickup_only?'Local pickup only':'Delivery/pickup to be arranged'}\n\nIs this still available? Please let me know the next steps. Thank you!`;
}
