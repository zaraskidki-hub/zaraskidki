// Telegram executes the JSON method only when it receives this webhook response.
// No token, outgoing requests, update storage or logging required.
const manager = text => 'https://t.me/iStore_Crimea?text=' + encodeURIComponent(text);
const buttons = [
  [{ text:'🛍 Открыть магазин', web_app:{ url:'https://istore82.ru/app/' } }],
  [{ text:'🔄 Trade-in', web_app:{ url:'https://istore82.ru/app/?section=trade' } }],
  [{ text:'🛠 Записаться на ремонт', url:manager('Здравствуйте! Хочу записаться на ремонт.\nМодель устройства: \nЧто случилось: \nУдобное время: ') }],
  [{ text:'💬 Связаться с менеджером', url:manager('Здравствуйте! Помогите, пожалуйста, с выбором товара.') }],
  [{ text:'📢 Наш канал', url:'https://t.me/istorecrimea' }]
];
export default {
  async fetch(request) {
    const path = new URL(request.url).pathname;
    if (path === '/health' && request.method === 'GET') return Response.json({service:'Istore82ShopBot',version:1});
    if (path !== '/telegram' || request.method !== 'POST') return new Response(null,{status:404});
    const update = await request.json().catch(()=>null);
    const msg = update?.message;
    if (msg?.chat?.type !== 'private' || msg.from?.is_bot || !Number.isSafeInteger(msg.chat.id)
        || msg.chat.id !== msg.from?.id || !/^\/(start|menu|help)(@Istore82ShopBot)?(?:\s|$)/i.test(msg.text||'')) {
      return new Response(null,{status:204});
    }
    return Response.json({
      method:'sendMessage',chat_id:msg.chat.id,
      text:'Добро пожаловать в АЙСТОР! 👋\n\nВ магазине можно проверить цены и наличие, выбрать комплектацию и собрать заказ. Для оценки устройства или записи на ремонт выберите услугу ниже.\n\nЧтобы снова открыть это меню, отправьте /menu.',
      reply_markup:{inline_keyboard:buttons}
    });
  }
};
