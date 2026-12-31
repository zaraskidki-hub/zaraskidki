// Shared renderer for static pages and live catalogue refreshes.
export const originURL = 'https://istore82.ru';
export const esc = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
export const model = p => p.name.split(' · ')[0];
export function slug(name) {
  return ({'Адаптер питания':'adapter-pitaniya','Солнечная панель EcoFlow':'solar-ecoflow','Солнечная панель Oukitel':'solar-oukitel'})[name] ||
    name.toLowerCase().replaceAll('+',' plus').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
}
export function options(data,name){
  return data.filter(p=>model(p)===name).flatMap(p=>p.variants.map(v=>{
    const label = p.name.split(' · ')[1] || (p.cat==='iPhone' && p.note.includes('SIM + eSIM') && !v.name.includes('eSIM')?'SIM + eSIM':p.note==='Только eSIM'?'eSIM':'');
    const prices=v.price?v.price.split('–').map(x=>Number(x.replace(/\D/g,''))):[];
    return {...v, label:[v.name,label].filter(Boolean).join(' · '), prices};
  }));
}
export function minimum(rows) {
  const values=rows.filter(v=>v.status==='in').flatMap(v=>v.prices);
  return values.length?'от '+Math.min(...values).toLocaleString('ru-RU').replace(/\s/g,' ')+' ₽':'Нет в наличии';
}
export function variants(rows) {
  return rows.map(v=>{
    const status={in:'В наличии',out:'Нет в наличии',road:'В пути',order:'Под заказ'}[v.status];
    return '<li><div>'+esc(v.label)+'<small class="'+v.status+'">'+status+'</small></div><b>'+esc(v.status==='out'?'':v.price)+'</b></li>';
  }).join('');
}
export function productSchema(p,rows) {
  const name=model(p),url=originURL+'/'+slug(name)+'/';
  return {'@context':'https://schema.org','@type':'Product',name,url,brand:{'@type':'Brand',name:p.brand},
    image:p.image?new URL(p.image,originURL).href:undefined,
    offers:rows.filter(v=>v.status==='in' && v.prices.length).map(v=>({
      '@type':'Offer',name:name+' · '+v.label,url,priceCurrency:'RUB',...(v.prices.length===1?{price:v.prices[0]}:{priceSpecification:{'@type':'PriceSpecification',minPrice:v.prices[0],maxPrice:v.prices[1],priceCurrency:'RUB'}}),
      availability:'https://schema.org/InStock',itemCondition:'https://schema.org/NewCondition',
      seller:{'@type':'Organization',name:'АЙСТОР',url:originURL+'/'}
    }))};
}
export async function fresh(){
  const response=await fetch('/catalog.html',{cache:'no-cache'});
  if(!response.ok)throw Error('catalog');
  const html=await response.text();
  return JSON.parse(html.split('<script id="store-products" type="application/json">')[1].split('</script>')[0]);
}
if(typeof document!=='undefined' && document.body.dataset.product){
  const name=document.body.dataset.product;
  fresh().then(data=>{
    const rows=options(data,name),p=data.find(item=>model(item)===name);
    document.querySelector('#variants').innerHTML=variants(rows)||'<li>Уточните поступление у менеджера</li>';
    document.querySelector('#offers').textContent=p?JSON.stringify(productSchema(p,rows)):'{}';
    document.querySelector('#start-price').textContent=minimum(rows);
  }).catch(()=>{}); // Keep the static snapshot when offline.
}
if(typeof document!=='undefined' && document.querySelector('.iphone-card[data-model]')){
  fresh().then(data=>{
    for(const card of document.querySelectorAll('.iphone-card[data-model]')){
      const rows=options(data,card.dataset.model);
      if(!rows.length)continue;
      const lowest=rows.filter(v=>v.status==='in').sort((a,b)=>a.prices[0]-b.prices[0])[0];
      card.querySelector('small').textContent=minimum(rows);
      card.querySelector('.iphone-specs').innerHTML=(lowest?.label||'Нет в наличии').split(' · ').map(s=>'<span>'+esc(s)+'</span>').join('');
    }
  }).catch(()=>{});
}
