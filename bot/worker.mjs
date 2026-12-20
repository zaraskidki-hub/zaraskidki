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
    if (path === '/health' && request.method === 'GET') return Response.json({service:'Istore82ShopBot',version:2});
    if (path !== '/telegram' || request.method !== 'POST') return new Response(null,{status:404});
    const update = await request.json().catch(()=>null);
    const msg = update?.message;
    if (msg?.chat?.type !== 'private' || msg.from?.is_bot || !Number.isSafeInteger(msg.chat.id)
        || msg.chat.id !== msg.from?.id || !/^\/(start|menu|help|admin)(@Istore82ShopBot)?(?:\s|$)/i.test(msg.text||'')) {
      return new Response(null,{status:204});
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
 if(!r.ok)throw Object.assign(Error('Telegram'),{code:r.status});
 const j=await r.json();
 if(!j.ok)throw Object.assign(Error('Telegram'),{code:j.error_code});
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
const status={accept:'принят',cancel:'отменён'};
export class Orders {
 constructor(ctx,env){this.s=ctx.storage;this.env=env;this.tail=Promise.resolve()}
 fetch(req){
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
       rows.push({id:key.slice(2),num:v.num,now:v.now,state:v.state||'new',details:v.details,paid:v.paid,paidAt:v.paidAt,contact:v.contact?.[0]?.[0]?.url});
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
 if(['accept','cancel'].includes(d.action)){
 if(!old||old.manager!==u.id||await owner(env)!==u.id)return reply('Нет доступа к заказу.',403);
 if(old.state&&old.state!==d.action)return reply('Заказ уже '+status[old.state]+'.',409);
 old.state=d.action;
 await s.put(k,old);
 const text='Заказ №'+old.num+' '+status[old.state]+'.';
 if(!old.notified){
 try{await send(old.buyer,text);old.notified=true;await s.put(k,old)}
 catch{return reply(text+' Не удалось уведомить клиента. Напишите ему лично.',502)}
 }
 await api(env,'editMessageReplyMarkup',{chat_id:u.id,message_id:old.mid,reply_markup:{inline_keyboard:[[{text:text,web_app:{url:origin+'/app/?action='+old.state+'&id='+d.id}}],...old.contact]}}).catch(()=>{});
 return reply(text+' Клиент уведомлён.');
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
 catch{return reply(note+' Чтобы получать уведомления, нажмите /start в чате с ботом.')}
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

