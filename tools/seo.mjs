// Run from repository root after editing store-products: node tools/seo.mjs 2026-12-29
import {readFileSync as read, writeFileSync, mkdirSync} from 'node:fs';
import {originURL as base,model,slug,options,minimum,variants,productSchema,esc} from '../products-view.mjs';
const date=process.argv[2];
if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||new Date(date).toISOString().slice(0,10)!==date)throw Error('Pass the price list date YYYY-MM-DD');
let catalog=read('catalog.html','utf8'),home=read('index.html','utf8');
const data=JSON.parse(catalog.split('<script id="store-products" type="application/json">')[1].split('</script>')[0]);
const names=[...new Set(data.map(model))];
const paths=['/','/catalog'];
const ld=(v,id='')=>'<script type="application/ld+json"'+(id?' id="'+id+'"':'')+'>'+JSON.stringify(v).replaceAll('<','\\u003c')+'</script>';
const brand={'@context':'https://schema.org','@type':'Organization',name:'АЙСТОР',url:base+'/',telephone:'+79788425672',areaServed:'Симферополь',sameAs:['https://t.me/istorecrimea','https://www.instagram.com/istore_crimea_/']};
const meta=(title,desc,path)=>'<title>'+esc(title)+'</title>\n  <meta name="description" content="'+esc(desc)+'">\n  <link rel="canonical" href="'+base+path+'">';
const link=(path,name)=>'<a href="'+path+'">'+esc(name)+'</a>';
const button=(url,title)=>'<a class="button" href="'+esc(url)+'">'+title+' ↗</a>';
const ask=(s,t)=>button('https://wa.me/79788425672?text='+encodeURIComponent(s),t);
const page=(id,name,title,desc,image,content,related,schema,product=false)=>{
  const path='/'+id+'/';
  if(!id||paths.includes(path)||['app','bot','assets','tools','catalog'].includes(id))throw Error(id);
  paths.push(path);
  mkdirSync(id,{recursive:true});
  const picture=image?'<div class="photo"><img src="/'+esc(image)+'" alt="'+esc(name)+'"></div>':'';
  const markup='<!doctype html>\n<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+meta(title,desc,path)+'<link rel="stylesheet" href="/detail.css">'+ld(schema,product?'offers':'')+
    (product?'<script type="module" src="/products-view.mjs"></script>':'')+'</head>\n<body'+(product?' data-product="'+esc(name)+'"':'')+'><header><nav><a class="logo" href="/">АЙ<span>СТОР</span></a><a href="/catalog">Каталог</a><a href="tel:+79788425672">Позвонить</a></nav></header>'+
    '<main><div class="crumbs"><a href="/">Главная</a> / '+(product?'<a href="/catalog">Каталог</a> / ':'')+esc(name)+'</div><section class="panel">'+picture+'<div class="'+(image?'details':'plain')+'"><div class="tag">АЙСТОР · Симферополь</div><h1>'+esc(name)+'</h1>'+content+'</div></section>'+
    '<h2>Смотрите также</h2><div class="links">'+related+'<a href="/catalog">Весь каталог →</a></div></main>'+
    '<footer>АЙСТОР · Симферополь · <a href="tel:+79788425672">+7 (978) 842-56-72</a> · <a href="/#contact">Контакты</a> · <a href="/privacy.html">Конфиденциальность</a><p>Информационный сайт. Наличие, стоимость и условия покупки или ремонта согласовываются с менеджером.</p></footer></body></html>\n';
  writeFileSync(id+'/index.html',markup);
};
const groups={};
for(const name of names){
 const p=data.find(x=>model(x)===name),rows=options(data,name);
 if(rows.some(v=>v.status==='in'&&(!v.prices.length||v.prices.some(n=>!(n>0)))))throw Error(name);
 const phone=p.cat==='iPhone';
 const info=phone?[...new Set(rows.map(v=>v.label.split(' · ')[0]))].join(', '):p.note;
 const summary=({
   'iPhone Air':'Эта модель работает только с eSIM. Перед покупкой уточните у оператора, как перенести номер со старого телефона.',
   'iPhone Duo':'Сравните цвета Night и White при одинаковом объёме памяти. Перед покупкой уточните у менеджера тип SIM для выбранного устройства.',
   'Dyson HS08':'Для стайлера Red Velvet уточните набор насадок, тип вилки и условия акции у менеджера.',
   'DJI Mic Mini 2':'Вариант 2TX+1RX включает два передатчика и один приёмник. Укажите модель телефона или камеры, чтобы уточнить совместимость подключения.',
   'Apple Pencil':'Для проверки совместимости укажите точную модель и поколение вашего iPad. Их можно найти в настройках в разделе «Об этом устройстве».',
   'MacBook Neo 13″':'Указан диапазон цен для комплектации с 8 ГБ оперативной памяти и накопителем 256 ГБ. Уточните цвет и итоговую цену перед визитом.'
 })[name] || (phone && rows.some(v=>v.label.includes('eSIM')) ? 'Для физической SIM-карты выбирайте вариант SIM + eSIM. Если нужен только цифровой номер, уточните поддержку eSIM у оператора.' : 'Уточните комплектацию и наличие у менеджера перед визитом.');
 const details=rows.filter(v=>v.status==='in').slice(0,2).map(v=>v.label).join(', ');
 const more=names.filter(n=>n!==name&&data.some(x=>model(x)===n&&x.cat===p.cat&&x.variants.some(v=>v.status==='in'))).slice(0,4).map(n=>link('/'+slug(n)+'/',n)).join('');
 const description=name+' в АЙСТОР, Симферополь. '+(details||p.note)+'. Цены, комплектации и наличие. Связаться с магазином.';
 page(slug(name),name,name+' в Симферополе — цены и наличие | АЙСТОР',description,p.image,
   '<p>'+esc(phone?'Память: '+info:info)+'</p><p class="money" id="start-price">'+minimum(rows)+'</p>'+
   ask('Здравствуйте! Интересует '+name+'. Подскажите цену и наличие.','Уточнить наличие')+
   '<h2>Комплектации и цены</h2><ul id="variants">'+variants(rows)+'</ul><p>'+summary+'</p>',
   more+(phone?link('/trade-in/','Trade-in')+link('/remont-iphone/','Ремонт iPhone'):''),productSchema(p,rows),true);
 (groups[p.cat]??=[]).push(link('/'+slug(name)+'/',name));
}
const service=(id,name,desc,image,html,links)=>page(id,name,name+' в Симферополе | АЙСТОР',desc,image,'<p>'+desc+'</p>'+html,links,{'@context':'https://schema.org','@type':'Service',name,description:desc,url:base+'/'+id+'/',areaServed:'Симферополь',provider:{'@type':'Organization',name:'АЙСТОР',url:base+'/'}});
const battery=link('/zamena-akkumulyatora-iphone/','Замена аккумулятора'),screen=link('/zamena-ekrana-iphone/','Замена экрана'),repair=link('/remont-iphone/','Ремонт iPhone'),trade=link('/trade-in/','Trade-in');
service('remont-iphone','Ремонт iPhone','Бесплатная первичная диагностика iPhone в Симферополе. Согласуем цену и срок до начала ремонта. Гарантия на работы — 90 дней.','service-board.png',
 '<h2>Что случилось с телефоном?</h2><p>Треснуло стекло или пропало изображение? Узнайте, как проходит '+link('/zamena-ekrana-iphone/','замена дисплея')+'. Если телефон быстро разряжается, начните с '+link('/zamena-akkumulyatora-iphone/','проверки аккумулятора')+'.</p><h2>После попадания воды</h2><p>Сообщите, когда это произошло и как ведёт себя телефон. Мастер проверит состояние платы и разъёмов. После ремонта проверим основные функции устройства.</p>'+ask('Здравствуйте! Нужна диагностика iPhone. Модель и проблема: ','Записаться на диагностику'),battery+screen+trade);
service('zamena-ekrana-iphone','Замена экрана iPhone','Замена стекла и дисплея iPhone в Симферополе. Проверим изображение и отклик сенсора. Первичная диагностика бесплатная.','service-display.png',
 '<h2>Стекло или дисплей?</h2><p>Если стекло треснуло, но картинка и сенсор работают, сообщите об этом мастеру. Полосы, пятна или пропавший отклик тоже помогут определить характер повреждения.</p><h2>Как узнать цену</h2><p>Пришлите модель и фото повреждения. Стоимость и срок согласуем после проверки. На работу даём гарантию 90 дней.</p>'+ask('Здравствуйте! Хочу узнать стоимость замены экрана iPhone. Модель: ','Узнать стоимость'),repair+battery);
service('zamena-akkumulyatora-iphone','Замена аккумулятора iPhone','Проверка и замена батареи iPhone в Симферополе. Первичная диагностика бесплатно, гарантия на работу 90 дней.','service-battery.png',
 '<h2>Когда стоит проверить батарею</h2><p>Если заряда перестало хватать на день или iPhone неожиданно выключается, мастер проверит аккумулятор и выяснит причину.</p><h2>Что сообщить мастеру</h2><p>Укажите модель, симптомы и максимальную ёмкость батареи, если она отображается в настройках аккумулятора. До замены согласуем стоимость и срок.</p>'+ask('Здравствуйте! Нужна проверка аккумулятора iPhone. Модель: ','Спросить мастера'),repair+screen);
service('trade-in','Trade-in iPhone','Оценка старого телефона для обмена на новый в Симферополе. Менеджер АЙСТОР уточнит состояние устройства и размер доплаты.','assets/products/normalized/iphonePro.png',
 '<h2>Как узнать доплату</h2><p>Укажите модель, объём памяти и состояние телефона. Добавьте, какой iPhone хотите взамен. Если пока выбираете, посмотрите '+link('/catalog','цены в каталоге')+'.</p><p>Форма подготовит сообщение. Вы сможете проверить его перед отправкой в Telegram.</p>'+button('/app/?section=trade','Оценить устройство'),repair+link('/iphone-17/','iPhone 17')+link('/iphone-18-pro/','iPhone 18 Pro'));
const dir='<details class="model-links wrap"><summary>Все модели по категориям</summary>'+Object.entries(groups).map(([cat,links])=>'<h3>'+esc(cat)+'</h3>'+links.join(' · ')).join('')+'</details>';
const metas=(s,m)=>s.replace(/<title>[\s\S]*?<meta name="description"[^>]*>(?:\s*<link rel="canonical"[^>]*>)?(?:<script type="application\/ld\+json">.*?<\/script>)?/,()=>m);
catalog=metas(catalog,meta('Каталог техники в Симферополе — iPhone, Samsung, Dyson | АЙСТОР','Цены и наличие новых смартфонов, планшетов, ноутбуков и аксессуаров в Симферополе. Сравните память, цвета и комплектации в АЙСТОР.','/catalog'));
catalog=catalog.replace(/<b>\d\d\.\d\d\.\d{4}<\/b> обновление цен/,'<b>'+date.split('-').reverse().join('.')+'</b> обновление цен')
 .replace(/<details class="model-links wrap">.*?<\/details>/,'').replace('</main>',()=>dir+'</main>')
 .replace('Техника и аксессуары в наличии','Техника и аксессуары в Симферополе в наличии');
if(!catalog.includes('const modelPaths=')){
 catalog=catalog.replace('</head>','<style>.model-links{display:block;padding:20px 0 48px;line-height:2}.model-links summary{cursor:pointer;font-weight:600}.model-links h3{margin-top:16px}.model-links a:hover,.card-body h2 a:hover{text-decoration:underline}</style></head>')
 .replace('<h2>${esc(p.name)}</h2>','<h2><a href="${modelPaths[p.name]}">${esc(p.name)} ↗</a></h2>')
 .replace('function card(p,i){','const modelPaths={};\nfunction card(p,i){');
}
catalog=catalog.replace(/const modelPaths=.*?;\n/,()=> 'const modelPaths='+JSON.stringify(Object.fromEntries(data.map(p=>[p.name,'/'+slug(model(p))+'/'])))+';\n');
home=metas(home,meta('Купить iPhone и отремонтировать технику Apple в Симферополе | АЙСТОР','Магазин техники и сервис АЙСТОР в Симферополе. Цены на iPhone, MacBook, AirPods и Dyson. Trade-in, ремонт экрана и замена аккумулятора.','/')+ld(brand));
home=home.replace('Техника Apple, аксессуары и сервис в Крыму','Магазин техники Apple и ремонт в Симферополе')
 .replace('<div class="footer-links"><a href="#repair">Ремонт</a>','<div class="footer-links">'+repair+trade)
 .replace('без лишних работ и неожиданных доплат.</p>','без лишних работ и неожиданных доплат. <a href="/remont-iphone/" style="text-decoration:underline">Подробнее о ремонте iPhone</a></p>')
 .replace(/цены обновлены \d+ [а-я]+/,'цены обновлены '+new Date(date).toLocaleDateString('ru-RU',{day:'numeric',month:'long',timeZone:'UTC'}))
 .replace(/<div class="iphone-info"><h3>.*?<\/h3>.*?<small>.*?<\/small>/g,part=>{
  const name=part.split('</h3>')[0].split('<h3>')[1].replace(/<[^>]*>/g,'');
  if(!names.includes(name))throw Error(name);
  const rows=options(data,name),live=rows.filter(v=>v.status==='in').sort((a,b)=>a.prices[0]-b.prices[0]);
  const specs=live.length?live[0].label.split(' · ').map(s=>'<span>'+esc(s)+'</span>').join(''):'<span>Нет в наличии</span>';
  return part.replace(/<h3>.*?<\/h3>/,'<h3>'+link('/'+slug(name)+'/',name)+'</h3>').replace(/<small>.*?<\/small>/,'<small>'+minimum(rows)+'</small>').replace(/<div class="iphone-specs">.*?<\/div>/,'<div class="iphone-specs">'+specs+'</div>');
 });
writeFileSync('index.html',home);writeFileSync('catalog.html',catalog);
writeFileSync('robots.txt','User-agent: *\nAllow: /\n\nSitemap: '+base+'/sitemap.xml\n');
writeFileSync('sitemap.xml','<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+paths.map(p=>'  <url><loc>'+base+p+'</loc></url>').join('\n')+'\n</urlset>\n');
console.log(paths.length+' URLs');
