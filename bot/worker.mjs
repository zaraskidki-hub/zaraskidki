const botToken=env=>env.TELEGRAM_BOT_TOKEN?.trim() || env.TELEGRAM_TOKEN_BOT?.trim() || env.TELEGRA_BOT_TOKEN?.trim();
const manager = text => 'https://t.me/iStore_Crimea?text=' + encodeURIComponent(text);
const buttons = [
  [{ text:'🛍 Открыть магазин', web_app:{ url:'https://istore82.ru/app/' } }],
  [{ text:'🔄 Trade-in', web_app:{ url:'https://istore82.ru/app/?section=trade' } }],
  [{ text:'🛠 Записаться на ремонт', url:manager('Здравствуйте! Хочу записаться на ремонт.\nМодель устройства: \nЧто случилось: \nУдобное время: ') }],
  [{ text:'💬 Связаться с менеджером', url:manager('Здравствуйте! Помогите, пожалуйста, с выбором товара.') }],
  [{ text:'📢 Наш канал', url:'https://t.me/istorecrimea' }]
];
export default {
  async fetch(request,env) {
    const path = new URL(request.url).pathname;
    if(path==='/publisher')return composer(request,env).catch(()=>fail('Ошибка конструктора',503))
    if(path==='/orders')return orders(request,env).catch(()=>reply('Не удалось обработать заявку.',503));
    if(path==='/ready' && request.method==='GET'){
      if(!botToken(env))return Response.json({ready:false,stage:'runtime-secret'},{headers});
      const cache=caches.default, key=new Request(new URL('/ready-v6',request.url));
      const hit=await cache.match(key);if(hit)return hit;
      let ready=false,stage='storage';
      try{
        if(env.ORDERS){
          stage='bot';
          if(!/^\d+:[\w-]+$/.test(botToken(env)))return Response.json({ready:false,stage:'token-format'},{headers});
          const me=await api(env,'getMe');
          stage='wrong-bot';
          if(me.username.toLowerCase()==='istore82shopbot'){
            stage='recipient';
            ready=!!await owner(env);
          }
        }
      }catch(e){if(stage==='bot')stage=[401,404].includes(e.code)?'token-rejected':e.code===429?'retry-later':e.name==='AbortError'?'timeout':e.code>=300&&e.code<600?'http-'+e.code:'connection-failed'}
      const res=Response.json(ready?{ready}:{ready,stage},{headers:{...headers,'Cache-Control':'public,max-age=20'}});
      await cache.put(key,res.clone());return res;
    }
    if (path === '/health' && request.method === 'GET') return Response.json({service:'Istore82ShopBot',version:9});
    if (path !== '/telegram' || request.method !== 'POST') return new Response(null,{status:404});
    const update = await request.json().catch(()=>null);
    const msg = update?.message;
    if (msg?.chat?.type !== 'private' || msg.from?.is_bot || !Number.isSafeInteger(msg.chat.id)
        || msg.chat.id !== msg.from?.id || !/^\/(start|menu|help|admin|post)(@Istore82ShopBot)?(?:\s|$)/i.test(msg.text||'')) {
      return new Response(null,{status:204});
    }
    if(/^\/post/i.test(msg.text)){
      if(msg.from.username?.toLowerCase()!=='istore_crimea'||msg.from.id!==await owner(env))return new Response(null,{status:204});
      return Response.json({method:'sendMessage',chat_id:msg.chat.id,text:'Публикации в @istorecrimea. Перед отправкой проверьте текст, фото и кнопки.',reply_markup:{inline_keyboard:[[{text:'📢 Создать публикацию',web_app:{url:'https://istore82-shop.edemkemalov13.workers.dev/publisher'}}]]}});
    }
    if(/^\/admin/i.test(msg.text)){
      if(msg.from.username?.toLowerCase()!=='istore_crimea'||msg.from.id!==await owner(env))return new Response(null,{status:204});
      return Response.json({method:'sendMessage',chat_id:msg.chat.id,text:'Управление магазином АЙСТОР',reply_markup:{inline_keyboard:[[{text:'📊 Заказы и продажи',web_app:{url:origin+'/app/?section=admin'}}]]}});
    }
    return Response.json({
      method:'sendMessage',chat_id:msg.chat.id,
      text:'Добро пожаловать в АЙСТОР! 👋\n\nВ магазине можно проверить цены и наличие, выбрать комплектацию и собрать заказ. Для оценки устройства или записи на ремонт выберите услугу ниже.\n\nЧтобы снова открыть это меню, отправьте /menu.',
      reply_markup:{inline_keyboard:buttons}
    });
  }
};

const origin='https://istore82.ru';
const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'Content-Type','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store'};
const reply=(message,status=200)=>Response.json({message},{status,headers});
const enc=new TextEncoder();
async function auth(raw,token){
 try{
 const p=new URLSearchParams(raw),hash=p.get('hash');
 if(!/^[a-f0-9]{64}$/.test(hash)||new Set(p.keys()).size!==[...p].length)return;
 p.delete('hash');p.sort();
 const key=b=>crypto.subtle.importKey('raw',b,{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
 const secret=await crypto.subtle.sign('HMAC',await key(enc.encode('WebAppData')),enc.encode(token));
 const check=[...p].map(([k,v])=>k+'='+v).join('\n');
 if(!await crypto.subtle.verify('HMAC',await key(secret),Uint8Array.from(hash.match(/../g),x=>parseInt(x,16)),enc.encode(check)))return;
 const age=Date.now()/1000-Number(p.get('auth_date')),u=JSON.parse(p.get('user'));
 if(age>=-30&&age<3600&&Number.isSafeInteger(u.id)&&u.id>0&&!u.is_bot)return u;
 }catch{}
}
async function api(env,method,data={}){
 const controller=new AbortController();
 const timer=setTimeout(()=>controller.abort(),10000);
 try{
 const r=await fetch('https://api.telegram.org/bot'+botToken(env)+'/'+method,{method:'POST',redirect:'manual',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:controller.signal});
 const j=await r.json().catch(()=>null);
 if(!r.ok||!j?.ok)throw Object.assign(Error('Telegram'),{code:j?.error_code||r.status,reason:j?.description,wait:j?.parameters?.retry_after});
 return j.result;
 }finally{clearTimeout(timer)}
}
async function owner(env){
 const admins=await api(env,'getChatAdministrators',{chat_id:'@istorecrimea'});
 const u=admins.find(a=>a.status==='creator')?.user;
 if(u?.username?.toLowerCase()!=='istore_crimea'||!Number.isSafeInteger(u.id))throw Error('Owner');
 return u.id;
}
async function orders(req,env){
 if(req.method==='OPTIONS')return new Response(null,{headers});
 if(req.method!=='POST'||req.headers.get('Origin')!==origin)return reply('Доступ закрыт',403);
 if(!env.ORDERS||!botToken(env))return reply('Оформление через бота пока недоступно.',503);
 const body=await req.text();
 if(body.length>16000)return reply('Слишком большая заявка',400);
 const d=JSON.parse(body),u=await auth(d.init,botToken(env));
 if(!u)return reply('Откройте магазин заново через Telegram.',401);
 if(d.action!=='history'&&!/^[a-f0-9-]{36}$/.test(d.id))return reply('Ошибка номера',400);
 return env.ORDERS.get(env.ORDERS.idFromName('shop')).fetch(new Request('https://internal/',{method:'POST',body:JSON.stringify({...d,init:undefined,u})}));
}
async function summary(d){
 if(!Array.isArray(d.items)||!d.items.length||d.items.length>12||new Set(d.items).size!==d.items.length||!['Самовывоз','Доставка'].includes(d.delivery)||!/^\+?\d{10,15}$/.test(d.phone))return;
 const html=await (await fetch(origin+'/catalog.html',{cache:'no-store'})).text();
 const products=JSON.parse(html.match(/<script id="store-products" type="application\/json">([\s\S]*?)<\/script>/)[1]);
 let lo=0,hi=0,lines=[];
 for(const k of d.items){
 const [n,m,price]=JSON.parse(k);
 const v=products.find(p=>p.name===n)?.variants.find(x=>x.name===m);
 if(!v||v.status!=='in'||price!==v.price||JSON.stringify([n,m,price])!==k)return;
 const [a,b=a]=price.split('–').map(x=>Number(x.replace(/\D/g,'')));
 if(!a||!b)return;
 lo+=a;hi+=b;lines.push(n+' · '+m+' — '+price);
 }
 const money=x=>x.toLocaleString('ru-RU')+' ₽';
 return lines.join('\n')+'\nИтого: '+money(lo)+(hi!==lo?' – '+money(hi):'')+'\n'+d.delivery+' · без стоимости доставки';
}
function permissionDenied(e){
 return /initiate conversation|chat not found|blocked by the user/i.test(e.reason||'')
}
function noticeError(e){
 const reason=String(e.reason||'')
 if(/blocked by the user/i.test(reason))return 'Клиент заблокировал бота.'
 if(/initiate conversation/i.test(reason))return 'Telegram не дал боту написать клиенту. Клиент может разрешить сообщения в корзине или запустить бота.'
 if(/chat not found/i.test(reason))return 'Telegram не нашёл чат. Попросите клиента открыть бота и нажать «Старт».'
 if(/user is deactivated/i.test(reason))return 'Аккаунт клиента деактивирован.'
 if(e.code===429)return 'Telegram временно ограничил отправку сообщений.'
 if(e.code===403)return 'Telegram запретил боту писать в этот чат (403).'
 if(e.name==='AbortError')return 'Telegram не ответил за 10 секунд. Сообщение могло дойти.'
 if(!e.code||e.code>=500)return 'Нет подтверждения от Telegram. Сообщение могло дойти.'
 return 'Ошибка Telegram ('+e.code+').'
}
function notice(o){
 return {notified:!!o.notified,attempt:o.attempt||0,notice:o.notified?'Telegram принял сообщение для клиента.':o.notice||'Отправка не подтверждена. Проверьте чат перед повтором.',contact:o.contact?.[0]?.[0]?.url}
}
const status={accept:'принят',cancel:'отменён'};
export class Orders {
 constructor(ctx,env){this.s=ctx.storage;this.env=env;this.tail=Promise.resolve()}
 fetch(req){
 if(req.url && new URL(req.url).pathname==='/publisher'){
  const send=this.tail.then(()=>channel(req,this.s,this.env)).catch(()=>fail('Статус отправки неизвестен',503))
  this.tail=send.then(()=>{})
  return send
 }
 const result=this.tail.then(async()=>this.handle(await req.json())).catch(()=>reply('Не удалось подтвердить отправку. Проверьте чат с ботом или свяжитесь с менеджером.',503));
 this.tail=result.then(()=>{});return result;
 }
 async handle(d){
 const s=this.s,env=this.env,u=d.u,k='o:'+d.id;
 if(d.action==='history'){
   if(await owner(env)!==u.id)return reply('Нет доступа',403);
   const rows=[],since=Date.now()-30*86400000;
   let cursor;
   for(;;){
     const batch=await s.list({prefix:'o:',limit:250,...(cursor?{startAfter:cursor}:{})});
     for(const [key,v] of batch){
       cursor=key;
       if(v.manager!==u.id||v.now<since)continue;
       rows.push({id:key.slice(2),num:v.num,now:v.now,state:v.state||'new',details:v.details,paid:v.paid,paidAt:v.paidAt,...notice(v)});
     }
     if(batch.size<250)break;
   }
   return Response.json({rows:rows.sort((a,b)=>b.num-a.num)},{headers});
 }
 const old=await s.get(k);
 if(d.action==='sold'){
   if(!old||old.manager!==u.id||await owner(env)!==u.id)return reply('Нет доступа',403);
   if(old.state!=='accept'||old.paid)return reply('Заказ уже закрыт или ещё не принят.',409);
   if(!Number.isSafeInteger(d.paid)||d.paid<1||d.paid>99999999)return reply('Укажите сумму в рублях.',400);
   await s.put(k,{...old,paid:d.paid,paidAt:Date.now()});
   return reply('Продажа учтена');
 }
 const send=(chat_id,text,extra={})=>api(env,'sendMessage',{chat_id,text,...extra});
 if(d.action==='enableNotice'){
   if(!old||old.buyer!==u.id)return reply('Нет доступа',403);
   if(old.paid||old.now<Date.now()-86400000)return reply('Уточните статус у менеджера.',409);
   if(old.state){
     if(old.notified)return reply('Статус уже отправлен.');
     if(!old.denied||old.retryAt>Date.now())return reply('Уточните статус у менеджера.',409);
   }else if(!old.receiptDenied)return reply('Проверьте чат с ботом.');
   if(old.nextCheck>Date.now())return reply('Повторите через несколько секунд.',429);
   old.nextCheck=Date.now()+5000;
   if(old.state){old.attempt=(old.attempt||0)+1;delete old.denied;delete old.notice}
   delete old.receiptDenied;
   await s.put(k,old);
   try{
     await send(u.id,old.state?'Заказ №'+old.num+' '+status[old.state]+'.':'Заявка №'+old.num+' передана менеджеру. Дождитесь подтверждения.');
   }catch(e){
     if(old.state){old.notice=noticeError(e);old.denied=permissionDenied(e)}
     else old.receiptDenied=permissionDenied(e);
     await s.put(k,old);
     return reply('Отправка не подтверждена. Проверьте чат с ботом.',409);
   }
   if(old.state){old.notified=true;await s.put(k,old)}
   return reply('Статус отправлен в Telegram.');
 }
 if(['accept','cancel','checkOrder','retryNotice'].includes(d.action)){
 if(!old||old.manager!==u.id||await owner(env)!==u.id)return reply('Нет доступа к заказу.',403);
 const result=()=>{
 const title=old.state?'Заказ №'+old.num+' '+status[old.state]:'Заказ №'+old.num;
 const info=notice(old);
 return Response.json({...info,paid:!!old.paid,state:old.state||'new',title,message:old.state?title+'. '+info.notice:title},{headers})
 };
 if(d.action==='checkOrder')return result();
 const retry=d.action==='retryNotice';
 if(retry){
   if(!old.state||old.paid)return reply('Повтор недоступен для этого заказа.',409);
   if(old.notified||d.attempt!==(old.attempt||0))return result();
   if(old.retryAt>Date.now())return reply('Повторите через '+Math.ceil((old.retryAt-Date.now())/1000)+' сек.',429)
 }else{
   if(old.state&&old.state!==d.action)return reply('Заказ уже '+status[old.state]+'.',409);
   if(old.state)return result();
   old.state=d.action;
 }
 const text='Заказ №'+old.num+' '+status[old.state]+'.';
 delete old.denied;
 old.attempt=(old.attempt||0)+1;
 old.notice='Отправка не подтверждена. Проверьте чат перед повтором.';
 await s.put(k,old);
 try{
   await send(old.buyer,text);
   old.notified=true;
   delete old.notice;
 }catch(e){
   old.denied=permissionDenied(e);
   old.notice=noticeError(e);
   old.retryAt=Date.now()+(Number.isSafeInteger(e.wait)?e.wait:0)*1000
 }
 try{await s.put(k,old)}catch{return reply('Статус заказа сохранён. Проверьте чат перед повтором.',503)}
 await api(env,'editMessageReplyMarkup',{chat_id:u.id,message_id:old.mid,reply_markup:{inline_keyboard:[[{text:text,web_app:{url:origin+'/app/?action='+old.state+'&id='+d.id}}],...(old.contact||[])]}}).catch(()=>{});
 return result();
 }
 if(d.action!=='order')return reply('Ошибка действия',400);
 if(old)return old.buyer===u.id?reply('Заказ №'+old.num+' уже зарегистрирован.'):reply('Ошибка номера',409);
 const now=Date.now(),rate='r:'+u.id;
 if(now-(await s.get(rate)||0)<30000)return reply('Подождите 30 секунд перед новой заявкой.',429);
 const details=await summary(d);
 if(!details)return reply('Проверьте телефон и обновите корзину. В одном заказе до 12 доступных позиций.',409);
 const manager=await owner(env);
 const num=(await s.get('last')||1000)+1;
 await s.put({last:num,[rate]:now});
 if(!await s.getAlarm())await s.setAlarm(now+86400000);
 const button=(text,action)=>({text,web_app:{url:origin+'/app/?action='+action+'&id='+d.id+'&num='+num}});
 const contact=[[{text:'💬 Написать клиенту',url:u.username?'https://t.me/'+u.username:'tg://user?id='+u.id}]];
 const text='📦 Новый заказ №'+num+'\n\n'+details+'\n\n👤 '+String(u.first_name).replace(/[\r\n]/g,' ').slice(0,64)+'\n📞 '+d.phone;
 const controls=[ [button('✅ Принять заказ','accept')],...contact,[button('❌ Отменить заказ','cancel')] ];
 const result=await send(manager,text,{reply_markup:{inline_keyboard:controls}});
 await s.put(k,{manager,buyer:u.id,num,mid:result.message_id,contact,now,details});
 const note='Заявка №'+num+' передана менеджеру. Дождитесь подтверждения.';
 try{await send(u.id,note+'\n\n'+details);return reply(note)}
 catch(e){
   if(!permissionDenied(e))return reply(note+' Отправка в Telegram не подтверждена.');
   await s.put(k,{...await s.get(k),receiptDenied:true});
   return Response.json({needsAccess:true,message:note+' Разрешите боту отправлять статус заказа.'},{headers});
 }
 }
 async alarm(){
 const now=Date.now();
 let cursor;
 do{
 const batch=await this.s.list({limit:500,...(cursor?{startAfter:cursor}:{})});
 const expired=[];
 for(const [k,v] of batch){cursor=k;if((k.startsWith('o:')&&now-v.now>30*86400000)||(k.startsWith('r:')&&now-v>86400000))expired.push(k)}
 if(expired.length)await this.s.delete(expired);
 if(batch.size<500)break;
 }while(cursor);
 await this.s.setAlarm(now+86400000);
 }
}


const page="<!doctype html><html lang=\"ru\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>Публикации</title>\n<style>body{font:16px system-ui;background:#f4f4f6;color:#19191b;margin:20px auto;padding:0 16px 60px;max-width:540px}button,select,textarea,input[type=file],section{box-sizing:border-box;width:100%;padding:14px;border:0;border-radius:15px;background:white;color:inherit;font:inherit;margin:6px 0}button{background:#19191b;color:white;font-weight:600}button:disabled{opacity:.5}label{display:block;padding:9px}input{accent-color:#19191b}img,video{width:100%;border-radius:13px}article{white-space:pre-wrap;overflow-wrap:anywhere;margin:14px 0}nav{display:grid;grid-template-columns:1fr 1fr;gap:5px}nav span{background:#eeeef2;text-align:center;padding:10px;border-radius:10px;font-size:14px}#send{background:#15764b}#msg{color:#982320}nav span{overflow-wrap:anywhere}nav span:last-child:nth-child(odd){grid-column:1/-1}nav .buy{background:#167645;color:white}nav .chat{background:#1864bd;color:white}#query{width:100%;box-sizing:border-box;border:0;border-radius:14px;padding:14px;font:inherit;margin:6px 0}small{display:block;color:#53535a;margin:10px 0}nav span:last-child:nth-child(odd){grid-column:1/-1}nav span{overflow-wrap:anywhere}button:disabled{opacity:.45}dialog{width:min(80%,340px);border:none;border-radius:20px;padding:20px}dialog::backdrop{background:#0008}#yes{background:#197043}</style>\n<script src=\"https://telegram.org/js/telegram-web-app.js?65\"></script>\n<h2>АЙСТОР · Публикации</h2>@istorecrimea\n<p id=\"msg\">Проверяем доступ…</p>\n<div id=\"editor\" hidden>\n<select id=\"mode\"><option>Из каталога</option><option>Своё фото или видео</option></select>\n<input type=\"search\" id=\"query\" placeholder=\"Поиск по модели, памяти или цвету\"><select id=\"product\"></select><small id=\"hint\"></small><input id=\"file\" type=\"file\" accept=\"image/jpeg,image/png,image/heic,image/heif,.heic,.heif,video/mp4,.mp4\"><small>Фото до 40 МБ · сжатие на устройстве. Видео MP4 до 30 МБ.</small><small id=\"size\" role=\"status\"></small>\n<button id=\"clear\" hidden>Убрать файл</button>\n<textarea id=\"caption\" rows=\"5\" maxlength=\"1024\" placeholder=\"Текст публикации\"></textarea>\n<section id=\"choices\"></section><button id=\"review\">Предпросмотр</button></div>\n<section id=\"preview\" hidden><div id=\"media\"></div><article></article><nav></nav>\n<button id=\"back\">Изменить</button><button id=\"send\">Опубликовать в @istorecrimea</button></section>\n<dialog id=\"ask\"><strong>Опубликовать в @istorecrimea?</strong><p>Подписчики сразу увидят пост.</p><button id=\"yes\">Да, опубликовать</button><button id=\"no\">Отмена</button></dialog><script>\nconst $=id=>document.getElementById(id),tg=window.Telegram?.WebApp\ntg?.ready();tg?.expand()\nlet catalog,draft,local\nasync function api(data){\n const r=await fetch('/publisher',{method:'POST',headers:{'X-Telegram-Init':tg?.initData||''},body:data})\n const result=await r.json()\n if(!r.ok)throw Error(result.error||'Не удалось отправить')\n return result\n}\nfunction message(t){$('msg').textContent=t;window.scrollTo(0,0)}\nfunction change(){\n const manual=$('mode').selectedIndex===1\n $('size').textContent='';$('query').value='';$('file').value='';$('clear').hidden=true\n filter()\n}\nfunction filter(){\n const manual=$('mode').selectedIndex===1\n const terms=$('query').value.toLowerCase().trim().split(/\\s+/)\n const matches=catalog.items.filter(p=>terms.every(t=>p.caption.toLowerCase().includes(t)))\n $('product').replaceChildren(new Option(manual?'Без привязки к товару':'Выберите товар',''))\n matches.forEach(p=>$('product').add(new Option(JSON.parse(p.key).slice(0,3).join(' · '),p.key)))\n if(!manual)$('caption').value=''\n pick()\n}\n$('query').oninput=filter\nconst prepared=new WeakMap()\nconst mb=f=>(f.size/1000000).toLocaleString('ru-RU',{maximumFractionDigits:2})+' МБ'\nasync function prepareMedia(source){\n if(!source.size)throw Error('Файл пуст.')\n if(source.type==='video/mp4'||(!source.type&&/\\.mp4$/i.test(source.name))){\n  if(source.size>30000000)throw Error('Видео занимает '+mb(source)+'. Выберите MP4 до 30 МБ.')\n  return source.type?source:new File([source],'video.mp4',{type:'video/mp4'})\n }\n if(!/^image\\/(jpeg|png|heic|heif)$/i.test(source.type)&&!(!source.type&&/\\.(heic|heif|jpg|jpeg|png)$/i.test(source.name)))throw Error('Выберите фото JPEG, PNG, HEIC или видео MP4. Видео MOV нужно сохранить в MP4.')\n if(source.size>40000000)throw Error('Выберите фото до 40 МБ.')\n if(prepared.has(source))return prepared.get(source)\n const img=new Image(),url=URL.createObjectURL(source),canvas=document.createElement('canvas')\n try{\n  await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error('Фото не открылось. Сохраните его в JPEG или PNG.'));img.src=url})\n  const w=img.naturalWidth,h=img.naturalHeight\n  if(!w||!h||Math.max(w/h,h/w)>20)throw Error('Проверьте размер фото. Слишком длинную панораму нужно обрезать.')\n  const scale=Math.min(1,2560/Math.max(w,h))\n  let result=source\n  if(scale<1||source.size>2000000||!['image/jpeg','image/png'].includes(source.type)){\n   canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale))\n   const ctx=canvas.getContext('2d')\n   if(!ctx)throw Error('Не хватает памяти для фото. Выберите снимок поменьше.')\n   ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height)\n   for(const q of [.9,.78,.62]){\n    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',q))\n    if(blob?.size&&blob.size<=9000000){result=new File([blob],'photo.jpg',{type:'image/jpeg'});break}\n   }\n   if(result===source)throw Error('Не удалось сжать фото. Выберите JPEG или PNG меньшего размера.')\n  }\n  prepared.set(source,result);return result\n }finally{URL.revokeObjectURL(url);canvas.width=canvas.height=0;img.removeAttribute('src')}\n}\n$('file').onchange=()=>{$('size').textContent='';message('');$('clear').hidden=!$('file').files.length}\n$('clear').onclick=()=>{$('size').textContent='';$('file').value='';$('clear').hidden=true}\nfunction pick(){\n const p=catalog.items.find(x=>x.key===$('product').value)\n if(!$('mode').selectedIndex){$('caption').value=p?.caption||'';$('clear').onclick()}\n $('hint').textContent=$('mode').selectedIndex?'Выберите фото или MP4. Привязка к товару необязательна.':p?.needsPhoto?'Нет фото этого цвета. Добавьте своё фото или видео.':p?'Можно заменить фото из каталога. Проверьте цвет перед отправкой.':$('product').options.length===1?'Совпадений нет':'Выберите комплектацию'\n const order=$('mode').selectedIndex===1&&!p\n $('buy').parentElement.lastChild.textContent=order?' Заказать':' Купить'\n $('buy').disabled=!p&&!order\n $('buy').checked=!!p||order\n}\n$('mode').onchange=()=>{$('caption').value='';change()}\n$('product').onchange=pick\napi().then(c=>{\n catalog=c\n for(const [id,text] of Object.entries(c.labels)){\n const l=document.createElement('label'),b=document.createElement('input')\n b.type='checkbox';b.id=id;b.checked=['chat','shop'].includes(id)\n l.append(b,' '+text);$('choices').append(l)\n }\n change();message('');$('editor').hidden=false\n}).catch(()=>message('Откройте раздел через /post с аккаунта владельца.'))\n$('review').onclick=async()=>{\n if($('review').disabled)return\n const source=$('file').files[0],manual=$('mode').selectedIndex,p=catalog.items.find(x=>x.key===$('product').value)\n if((manual||p?.needsPhoto)&&!source)return message('Добавьте фото или видео MP4.')\n if(!manual&&!p)return message('Выберите товар')\n const text=$('caption').value.trim(),ids=Object.keys(catalog.labels).filter(k=>$(k).checked)\n if(!text||!ids.length)return message('Добавьте текст и хотя бы одну кнопку')\n let file\n if(source){\n  $('review').disabled=true;$('editor').inert=true\n  $('size').textContent='Подготовка файла…'\n  try{file=await prepareMedia(source)}\n  catch(e){$('size').textContent='';return message(e.message)}\n  finally{$('review').disabled=false;$('editor').inert=false}\n  if(source!==$('file').files[0]||$('product').value!==(p?.key||'')||manual!==$('mode').selectedIndex)return\n  $('size').textContent=file===source?mb(file):mb(source)+' → '+mb(file)\n }\n const content=JSON.stringify({text,ids,key:p?.key,manual:!!manual})\n if(!draft||draft.content!==content||draft.source!==file){\n  draft=new FormData()\n  draft.content=content;draft.source=file\n  draft.set('post',JSON.stringify({id:crypto.randomUUID(),text,ids,key:p?.key,manual:!!manual,confirmed:false}))\n  if(file)draft.set('file',file)\n }\n if(local)URL.revokeObjectURL(local)\n const el=document.createElement(file&&file.type==='video/mp4'?'video':'img')\n el.controls=true;el.preload='metadata';$('send').disabled=true\n el.onload=el.onloadedmetadata=()=>{if($('media').firstChild===el)$('send').disabled=false}\n el.onerror=()=>message('Файл не открылся. Нажмите «Изменить» и выберите другое фото или MP4.')\n el.src=file?(local=URL.createObjectURL(file)):p.image\n $('media').replaceChildren(el)\n document.querySelector('article').textContent=text\n document.querySelector('nav').replaceChildren(...ids.map(k=>{const b=document.createElement('span');b.className=k;b.textContent=k==='buy'&&manual&&!p?'Заказать':catalog.labels[k];return b}))\n $('editor').hidden=true;$('preview').hidden=false;message('Предпросмотр · ещё не опубликовано'+(file?' · '+$('size').textContent:''))\n}\n$('back').onclick=()=>{$('editor').hidden=false;$('preview').hidden=true;message('')}\n$('send').onclick=async()=>{\n if(!draft||$('send').disabled)return\n $('ask').showModal()\n}\n$('no').onclick=()=>$('ask').close()\n$('yes').onclick=async()=>{\n if(!$('ask').open||!draft||$('send').disabled)return\n $('ask').close()\n draft.set('post',JSON.stringify({...JSON.parse(draft.get('post')),confirmed:true}))\n $('send').disabled=$('back').disabled=true\n try{\n const r=await api(draft)\n draft=null;$('preview').hidden=true;message('Опубликовано')\n const a=document.createElement('a');a.href=r.url;a.textContent='Открыть пост';$('msg').after(a)\n }catch(e){message(e.message+' · Перед повтором проверьте канал.')}\n finally{$('send').disabled=$('back').disabled=false}\n}\n</script></html>"
const labels={buy:'Купить',chat:'Написать менеджеру',shop:'🛍 Открыть магазин',trade:'🔄 Trade-in',repair:'🛠 Записаться на ремонт',site:'🌐 Перейти на сайт'}
const fail=(error,status=400)=>Response.json({error},{status})
function productCode(p){
return 'p_'+encodeURIComponent(p.name).replace(/_/g,'%5F').replace(/[^a-zA-Z0-9%-]/g,c=>'%'+c.charCodeAt(0).toString(16)).replaceAll('%','_')
}
async function composer(req,env){
 if(req.method==='GET')return new Response(page,{headers:{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store'}})
 if(req.method!=='POST'||req.headers.get('Origin')!==new URL(req.url).origin)return fail('Нет доступа',403)
 const user=await auth(req.headers.get('X-Telegram-Init'),botToken(env))
 if(user?.username?.toLowerCase()!=='istore_crimea'||user.id!==await owner(env))return fail('Нет доступа',403)
 if(+req.headers.get('Content-Length')>30200000)return fail('Слишком большой файл')
 return env.ORDERS.get(env.ORDERS.idFromName('channel-composer-v1')).fetch(req)
}
// Match the storefront's model and finish identifiers. Only server-defined URLs are used.
const finishes={Blue:['#394760',"https://store.storeimages.cdn-apple.com/1/as-images.apple.com/is/iphone-17-pro-finish-select-deepblue-202509?wid=600&hei=750&fmt=png-alpha"],Silver:['#dedee3',"https://store.storeimages.cdn-apple.com/1/as-images.apple.com/is/iphone-17-pro-finish-select-silver-202509?wid=600&hei=750&fmt=png-alpha"],Orange:['#ea8040',"https://store.storeimages.cdn-apple.com/1/as-images.apple.com/is/iphone-17-pro-finish-select-cosmicorange-202509?wid=600&hei=750&fmt=png-alpha"]};
const phonePaint={Black:'#29292b',White:'#faf9f5',Blue:'#a8c1db',Gold:'#f1e5c9',Lavender:'#cec8e3',Sage:'#bcc9b2',Silver:'#dedee3',Burgundy:'#6e2638',Glacier:'#c0d6df',Night:'#222938'};
const modelsByFinish={
'iPhone Air':['air','202509',{Black:'spaceblack',Blue:'skyblue',Gold:'lightgold',White:'cloudwhite'}],
'iPhone 17':['17','202509',{Black:'black',Blue:'mistblue',White:'white',Sage:'sage',Lavender:'lavender'}],
'iPhone Duo':['duo','202609',{Night:'night-sky',White:'star-white'}],
'iPhone 18 Pro':['18-pro','202609',{Black:'black',Silver:'silver',Burgundy:'burgundy',Glacier:'glacier'}],
'iPhone 16e':['16e','202502',{Black:'black',White:'white'}]
};
function finish(p,c){
const model=p.name.split(' · ')[0].replace(/ Pro Max$/,' Pro');
if(model==='iPhone 17 Pro')return Object.hasOwn(finishes,c)?finishes[c]:null;
const entry=modelsByFinish[model];
if(!entry||!Object.hasOwn(entry[2],c))return null;
const [id,date,map]=entry;
const file=id==='16e'?'iphone-16e-'+map[c]+'-select-'+date:'iphone-'+id+'-finish-select-'+map[c]+'-'+date;
return [phonePaint[c],map[c]?'https://store.storeimages.cdn-apple.com/1/as-images.apple.com/is/'+file+'?wid=600&hei=750&fmt=png-alpha':null]
}
async function channel(req,s,env){
 const html=await (await fetch(origin+'/catalog.html',{cache:'no-store'})).text()
 const products=JSON.parse(html.match(/<script id="store-products" type="application\/json">([\s\S]*?)<\/script>/)[1]);
 const items=[]
 for(const p of products){
  if(!p.image)continue
  const baseImage=new URL('/'+p.image,origin).href
  if(new URL(baseImage).origin!==origin)continue
  for(const v of p.variants)if(v.status==='in'&&v.price){
   const [model,sim]=p.name.split(' · '),[memory,...rest]=v.name.split(' · ')
   const phone=p.cat==='iPhone'||p.name.startsWith('iPhone')
   const color=phone?rest[0]||'':rest.join(' · ')
   const photo=phone&&color?finish(p,color)?.[1]:null
   const needsPhoto=!!(phone&&color&&!photo&&!v.image)
   const image=photo||(v.image?new URL('/'+v.image,origin).href:needsPhoto?'':baseImage)
   if(image&&!photo&&new URL(image).origin!==origin)continue
   const connection=rest[1]||sim||(p.note==='Только eSIM'?'eSIM':p.note?.includes('SIM + eSIM')?'SIM + eSIM':'')
   const caption=phone?['📱 '+model,'','💾 '+memory,color?'🎨 '+color:null,connection?'📶 '+connection:null,'','💰 '+v.price,'','🔄 Возможен Trade-in'].filter(x=>x!==null).join('\n'):[p.name,v.name,v.price].filter(Boolean).join('\n')
   items.push({caption,image,needsPhoto,code:productCode(p),key:JSON.stringify([p.name,v.name,v.price,image])})
  }
 }
 if(!req.headers.get('Content-Type'))return Response.json({items,labels})
 const data=await req.formData(),file=data.get('file')
 const {id,text,ids,key,manual,confirmed}=JSON.parse(data.get('post'))
 const item=items.find(x=>x.key===key)
 if(confirmed!==true)return fail('Подтвердите отправку')
 if(!/^[a-f0-9-]{36}$/.test(id)||typeof text!=='string'||!text.trim()||text.length>1024||!Array.isArray(ids)||!ids.length||ids.length>6||ids.some(i=>!Object.hasOwn(labels,i)))return fail('Проверьте текст и кнопки')
 if(!item&&(key||!manual))return fail('Товар изменился. Откройте конструктор заново.')
 if((manual||file||item?.needsPhoto)&&(!file?.size||file.size>(file.type==='video/mp4'?30000000:9000000)||!['image/jpeg','image/png','video/mp4'].includes(file.type)))return fail('Проверьте файл')
 const shop='https://t.me/Istore82ShopBot?startapp'
 const urls={buy:item?shop+'='+item.code:manager('Здравствуйте! Хочу заказать товар из публикации.\n'+Array.from(text).slice(0,180).join('')),chat:buttons[3][0].url,shop,trade:buttons[1][0].web_app.url,repair:buttons[2][0].url,site:origin}
 const rows=[]
 ids.forEach((k,i)=>{
  if(i%2===0)rows.push([])
  rows.at(-1).push({text:k==='buy'&&!item?'Заказать':labels[k],url:urls[k],style:k==='buy'?'success':k==='chat'?'primary':undefined})
 })
 const body=new FormData(),video=file&&file.type==='video/mp4'
 body.set('chat_id','@istorecrimea')
 body.set('caption',text)
 body.set('reply_markup',JSON.stringify({inline_keyboard:rows}))
 body.set(video?'video':'photo',file||item.image)
 const old=await s.get(id)
 if(old)return old.url?Response.json(old):fail('Отправка уже запрошена',409)
 await s.put(id,{pending:true})
 const result=await (await fetch('https://api.telegram.org/bot'+botToken(env)+(video?'/sendVideo':'/sendPhoto'),{method:'POST',redirect:'manual',body})).json()
 if(!result.ok){await s.delete(id);return fail('Telegram отклонил пост. Проверьте файл и права бота на публикацию.')}
 const done={url:'https://t.me/istorecrimea/'+result.result.message_id}
 await s.put(id,done)
 return Response.json(done)
}
