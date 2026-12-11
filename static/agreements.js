const agreements=(()=>{
const icons={home:'M3 11 12 3l9 8v10h-7v-7h-4v7H3z',light:'m8 3-4 11h16L16 3z M12 14v7 M8 21h8',guests:'M3 21h17 M5 20V3h12v17 M8 4l6 2v13l-6 1z M11 12h.2 M19 7l2-1 M20 10h2',things:'M12 9a5 5 0 1 1-10 0 5 5 0 0 1 10 0 M11 12l8 8 3-3-2-2-2 2',air:'M3 3h17v18H3z M12 3v18 M3 12h9 M12 3l6 3v12l-6 3 M14 11v2',bath:'M2 13h20 M4 13V6a3 3 0 0 1 6 0 M4 13q0 7 6 7h5q5 0 5-7 M7 20v2 M17 20v2',plate:'M18 12a6 6 0 1 1-12 0 6 6 0 0 1 12 0 M2 4v16 M22 4v16',food:'M5 3h14v18H5z M5 10h14 M8 6v2 M8 13v3',bin:'M4 6h16 M8 6V3h8v3 M6 6l1 15h10l1-15 M10 10v7 M14 10v7',people:'M2 21v-3q0-5 5-5h3q5 0 5 5v3 M12 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M17 4q6 2 2 7 M18 14q4 1 4 6',map:'m2 6 6-3 8 3 6-3v15l-6 3-8-3-6 3z M8 3v15 M16 6v15',profile:'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M3 21v-2q0-5 6-5h6q6 0 6 5v2z',lock:'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3'};
const svg=k=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+icons[k]+'"/></svg>';
const themes=[
  ['Тишина и свет','light','Что делаем с общим светом и звуком, пока кто-то отдыхает?','#764a39','#f4e3d4',[
    ['Когда переходим на тихий режим?','22:00','22:30','23:00','00:00','Когда кто-то ложится','Договариваемся на месте'],
    ['Какой свет оставляем?','Настольная лампа','Свет в прихожей','Без света','Спрашиваем у соседа'],
    ['Что со звуком?','В наушниках','Выключаем звук','Уточняем на месте']
  ],([time,light,sound])=>{
    if(time===5)return 'Когда кому-то нужна тишина, вместе решаем, какой свет оставить и что делать со звуком.';
    const start=time===4?'Когда кто-то ложится спать,':'После '+['22:00','22:30','23:00','00:00'][time];
    const lamps=['оставляем настольную лампу.','оставляем свет только в прихожей.','гасим свет в комнате.','спрашиваем, какой свет оставить.'];
    return start+' '+lamps[light]+' '+['Видео и музыку слушаем в наушниках.','На телефоне и ноутбуке выключаем звук.','Громкость согласуем на месте.'][sound];
  }],
  ['Гости в комнате','guests','Как поступаем, когда хочется позвать друзей?','#823e47','#f5e1e1',[
    ['Перед визитом','Спрашиваем всех','Предупреждаем','Встречаемся вне комнаты','Решаем при встрече'],
    ['Когда пишем?','За час','С утра','Накануне','Как только узнаем']
  ],([rule,time])=>['Встречаемся с гостями за пределами комнаты.','Каждый визит обсуждаем лично с соседями.'][rule-2]||
    ['За час до визита','Утром в день визита','Накануне','Как только узнаём о визите,'][time]+' '+['спрашиваем в чате комнаты, всем ли удобно принять гостей.','предупреждаем соседей в чате комнаты.'][rule]],
  ['Личные вещи','things','Что можно взять и когда вернуть?','#685279','#ece4f0',[
    ['Что можно взять?','Только зарядку','Только посуду','Сначала спрашиваем','Пользуемся только своим'],
    ['Когда возвращаем?','После использования','До конца дня','Как условимся с хозяином']
  ],([rule,time])=>rule===3?'Каждый пользуется своими вещами.':[
    'Без спроса можно взять только зарядку.','Без спроса можно взять только посуду.','Перед тем как взять вещь, спрашиваем хозяина.'
  ][rule]+' '+['Возвращаем сразу после использования.','Возвращаем до конца дня.','Срок возврата обсуждаем с хозяином.'][time]],
  ['Проветривание','air','Когда окно открыто, а когда оставляем его закрытым?','#386358','#ddece4',[
    ['Как поступаем с окном?','Перед сном','После пар','Утром','Оставляем закрытым','Только по согласию всех','Когда никого нет в комнате'],
    ['На сколько открываем?','5 минут','10 минут','15 минут','Решаем по погоде']
  ],([rule,time])=>{
    if(rule===3)return 'Держим окно в комнате закрытым.';
    const start=['Перед сном открываем окно','После пар открываем окно','Утром открываем окно','','Открываем окно, только если все согласны','Проветриваем, когда никого нет в комнате'][rule];
    const duration=['5 минут','10 минут','15 минут'][time];
    return start+'. '+(duration?'Закрываем через '+duration+'.':'Сколько проветривать, решаем по погоде.');
  }],
  ['Ванная утром','bath','Как успеть собраться, если пары начинаются одновременно?','#306473','#dfedf0',[
    ['Как занимаем очередь?','По очереди в чате','Кто раньше встал','Решаем утром на месте'],
    ['Когда кто-то ждёт','До 10 минут','До 15 минут','Без лимита']
  ],([rule,time])=>['Вечером пишем в чат блока, кому когда нужна ванная.','Первым в ванную идёт тот, кто раньше встал.','Если ванная нужна одновременно, договариваемся об очереди на месте.'][rule]+' '+
    ['Когда есть очередь, занимаем ванную до 10 минут.','Когда есть очередь, занимаем ванную до 15 минут.','Лимита по времени нет. Если нужно надолго, предупреждаем соседей.'][time]],
  ['Посуда','plate','Когда моем свою посуду и кто отвечает за общую?','#76592e','#f2e8ce',[
    ['Когда моем свою посуду?','Сразу после еды','До конца дня','Перед уходом из блока'],
    ['Что с общей посудой?','Моет тот, кто пользовался','Моем по очереди','Общей посуды нет']
  ],([time,rule])=>'Свою посуду моем '+['сразу после еды.','до конца дня.','перед уходом из блока.'][time]+' '+['Общую моет тот, кто ей пользовался.','Общую посуду моем по очереди.','Общей посуды у нас нет.'][rule]],
  ['Продукты','food','Что можно взять к завтраку без вопроса в чат?','#46633b','#e2ebd8',[
    ['Какие продукты общие?','Только чай','Чай и масло','У каждого свои','Купленные вместе'],
    ['Как делим холодильник?','Полки по комнатам','Подписываем своё','Без закреплённых полок']
  ],([food,shelves])=>['Чай общий. Остальное берём с разрешения хозяина.','Чай и масло общие. Остальное берём с разрешения хозяина.','У каждого свои продукты. Прежде чем что-то взять, спрашиваем.','Общими считаем продукты, на которые скинулись.'][food]+' '+
    ['Полки в холодильнике делим по комнатам.','Свои продукты в холодильнике подписываем.','Продукты ставим на свободное место.'][shelves]],
  ['Мусор','bin','Кто заберёт пакет сегодня?','#785744','#f0e2d6',[
    ['Кто выносит?','По очереди между комнатами','По очереди между жильцами','Кто первым выходит','Решаем в тот же день'],
    ['Как отмечаем?','В чате блока','Без отметок']
  ],([rule,report])=>['Каждый день выносим мусор по очереди между комнатами.','Каждый день выносим мусор по очереди между жильцами.','Пакет берёт тот, кто первым за день выходит из блока.','Каждый день договариваемся, кто вынесет мусор.'][rule]+' '+
    ['Кто вынес пакет, пишет в чат блока.','Обходимся без отметок в чате.'][report]]
];
function hiddenDetail(id, firstChoice) {
  return (id===0 && firstChoice===5) || (id===1 && firstChoice>=2) ||
    (id===2 && firstChoice===3) || (id===3 && firstChoice===3);
}
const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const panel=$('agreements');
let scope, address, model, topic, draft, view, request=0;
const icon=id=>'<span class="agIcon" style="--wash:'+themes[id][4]+';--tone:'+themes[id][3]+'">'+svg(themes[id][1])+'</span>';
const sentence=(id,choices)=>themes[id][6](choices);
const label=()=>state.me.wing+' · '+state.me.num+(scope==='room'&&!state.me.single?state.me.side:'');
const done=row=>row.test || (model.total>=2 && row.count===model.total);
const action=(text,name,main=false)=>'<button class="'+(main?'agPrimary':'agSecondary')+'" data-action="'+name+'">'+text+'</button>';
function topicRow(id){
  const row=model.items[id];
  const description=!row?themes[id][2]:done(row)?sentence(id,row.a):
    (row.mine?'Твой ответ учтён':'Посмотреть предложение')+' · '+row.count+' из '+model.total;
  return '<button class="agRow" data-topic="'+id+'">'+icon(id)+'<span><strong>'+themes[id][0]+'</strong><small>'+esc(description)+'</small></span><i>›</i></button>';
}
function overview(){
  const ids=scope==='room'?[0,1,2,3]:[4,5,6,7];
  if(!Object.keys(model.items).length){
    return '<div class="agHero"><small>'+(scope==='room'?'Комната ':'Блок ')+label()+
      '</small><h2>О чём договоримся?</h2><p>Предложи один пункт. Когда он подойдёт всем соседям, здесь появится ваша первая договорённость.</p></div>'+
      '<h3 class="agGroup">Выбери тему</h3>'+ids.map(topicRow).join('');
  }
  let html='<div class="agHero"><small>'+ (scope==='room'?'Комната ':'Блок ')+label()+'</small><h2>Наши договорённости</h2><p>Выберите, как вам удобно жить вместе.</p></div>';
  for(const [title,group] of [
    ['Обсуждаем',ids.filter(i=>model.items[i]&&!done(model.items[i]))],
    [state.tester?'Готовые пункты':'Договорились',ids.filter(i=>model.items[i]&&done(model.items[i]))],
    ['Что обсудим?',ids.filter(i=>!model.items[i])]]){
    if(group.length)html+='<h3 class="agGroup">'+title+'</h3>'+group.map(topicRow).join('');
  }
  return html;
}
function item(){
  const t=themes[topic], row=model.items[topic];
  let html='<div class="agTitle">'+icon(topic)+'<small>'+label()+'</small><h2>'+t[0]+'</h2><p>'+t[2]+'</p></div>';
  if(view==='edit'){
    html+=t[5].map((q,j)=>'<fieldset '+(j>0 && hiddenDetail(topic,draft[0])?'hidden':'')+'><legend>'+q[0]+'</legend>'+q.slice(1).map((text,k)=>
      '<button class="agOption" data-q="'+j+'" data-k="'+k+'" aria-pressed="'+(draft[j]===k)+'">'+text+'</button>').join('')+'</fieldset>').join('');
    html+='<div class="agQuote"><small>Так будет записано</small><p data-preview>'+esc(sentence(topic,draft))+'</p></div>';
    html+=action(state.tester?'Сохранить для теста':row?'Предложить изменения':'Предложить соседям','save',true);
  }else{
    html+='<div class="agQuote"><small>'+(row.test?'✓ Сохранено для теста':done(row)?'✓ Договорились':row.prior?'Предложена правка':'Обсуждаем')+'</small><p>'+esc(sentence(topic,row.a))+'</p></div>';
    if(row.prior)html+='<div class="agPrior"><small>Пока действует</small><p>'+esc(sentence(topic,row.prior))+'</p></div>';
    if(!row.test)html+='<div class="agProgress"><i style="width:'+100*row.count/model.total+'%"></i></div><small>Подходит '+row.count+' из '+model.total+'</small>';
    if(!done(row))html+=row.mine?'<p class="agHint">Твой ответ учтён. Ждём остальных соседей.</p>':action('Мне подходит','confirm',true);
    html+=action('Предложить другой вариант','edit');
  }
  return html+'<p class="agHint">'+(state.tester?'Твои тестовые изменения видны только тебе. ':
    'Видно зарегистрированным жильцам '+(scope==='room'?'комнаты':'блока')+' '+label()+'. ')+
    '<a class="link" href="/privacy" target="_blank" rel="noopener">О данных и подтверждениях</a></p>';
}
function render(){
  panel.innerHTML='<button class="link" data-action="back">← '+(view==='home'?'К соседям':'К договорённостям')+'</button>'+
    (view==='home'?overview():item());
}
async function load(data={},next='home'){
  const sequence=++request;
  panel.setAttribute('inert','');
  try{
    const result=await api('agreements',{...data,scope,address});
    if(sequence!==request||activePage!=='agreements')return;
    model=result;
    state.agreementCount??={};
    state.agreementCount[scope]=Object.keys(result.items).length;
    state.agreementPending??={};
    state.agreementPending[scope]=Object.values(result.items).filter(row=>!row.mine && !done(row)).length;
    updateAgreementEntry();
    view=next;render();window.scrollTo(0,0);
  }catch(error){
    if(sequence!==request)return;
    panel.innerHTML='<p role="status"></p>'+action('Обновить','reload')+action('К соседям','exit');
    panel.firstChild.textContent=error.message;
  }finally{if(sequence===request)panel.removeAttribute('inert');}
}
function open(area){
  scope=area;address=[state.me.wing,state.me.num,state.me.side];showPage('agreements');
  panel.textContent='Загружаем договорённости…';load();
}
panel.onclick=e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.topic!==undefined){
    topic=Number(b.dataset.topic);
    draft=model.items[topic]?.a.slice()||themes[topic][5].map(()=>0);
    view=model.items[topic]?'detail':'edit';
  }else if(b.dataset.q!==undefined){
    draft[+b.dataset.q]=+b.dataset.k;
    for(const choice of b.parentNode.querySelectorAll('button'))choice.setAttribute('aria-pressed',String(choice===b));
    for(const field of [...panel.querySelectorAll('fieldset')].slice(1))field.hidden=hiddenDetail(topic,draft[0]);
    panel.querySelector('[data-preview]').textContent=sentence(topic,draft);return;
  }else{
    const act=b.dataset.action, row=model?.items[topic];
    if(act==='exit'||(act==='back'&&view==='home')){showPage('directory');return;}
    if(act==='back'||act==='reload'){load();return;}
    if(act==='edit'){draft=row.a.slice();view='edit';}
    if(act==='save'||act==='confirm'){
      load({action:act==='save'?'propose':'confirm',topic,choices:draft,revision:row?.revision??null},'detail');return;
    }
  }
  render();window.scrollTo(0,0);
};
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden && activePage==='agreements' && view!=='edit' && !panel.inert)load();
});
return {open};
})();
