const agreements=(()=>{
const icons={home:'M3 11 12 3l9 8v10h-7v-7h-4v7H3z',light:'m8 3-4 11h16L16 3z M12 14v7 M8 21h8',guests:'M3 21h17 M5 20V3h12v17 M8 4l6 2v13l-6 1z M11 12h.2 M19 7l2-1 M20 10h2',things:'M12 9a5 5 0 1 1-10 0 5 5 0 0 1 10 0 M11 12l8 8 3-3-2-2-2 2',air:'M3 3h17v18H3z M12 3v18 M3 12h9 M12 3l6 3v12l-6 3 M14 11v2',bath:'M2 13h20 M4 13V6a3 3 0 0 1 6 0 M4 13q0 7 6 7h5q5 0 5-7 M7 20v2 M17 20v2',plate:'M18 12a6 6 0 1 1-12 0 6 6 0 0 1 12 0 M2 4v16 M22 4v16',food:'M5 3h14v18H5z M5 10h14 M8 6v2 M8 13v3',bin:'M4 6h16 M8 6V3h8v3 M6 6l1 15h10l1-15 M10 10v7 M14 10v7',people:'M2 21v-3q0-5 5-5h3q5 0 5 5v3 M12 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M17 4q6 2 2 7 M18 14q4 1 4 6',map:'m2 6 6-3 8 3 6-3v15l-6 3-8-3-6 3z M8 3v15 M16 6v15',profile:'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M3 21v-2q0-5 6-5h6q6 0 6 5v2z',lock:'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3'};
const svg=k=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+icons[k]+'"/></svg>';
const themes=[
  ['Тишина и свет','light','Что делаем с общим светом и звуком, пока кто-то отдыхает?','#764a39','#f4e3d4',[
    ['Когда приглушаем свет и звук?','22:00','22:30','23:00','00:00','Когда кто-то ложится','Договариваемся на месте'],
    ['Какой свет оставляем?','Настольная лампа','Свет в прихожей','Без света','Спрашиваем у соседа'],
    ['Что со звуком?','В наушниках','Выключаем звук','Уточняем на месте']
  ],([time,light,sound],scope)=>{
    if(time===5)return 'Когда кому-то нужна тишина, вместе решаем, какой свет оставить и что делать со звуком.';
    const start=time===4?'Когда кто-то ложится спать,':'После '+['22:00','22:30','23:00','00:00'][time];
    const lamps=['оставляем настольную лампу.','оставляем свет только в прихожей.',scope==='room'?'гасим свет в комнате.':'гасим свет в общей зоне.','спрашиваем, какой свет оставить.'];
    return start+' '+lamps[light]+' '+['Видео и музыку слушаем в наушниках.','На телефоне и ноутбуке выключаем звук.','Громкость согласуем на месте.'][sound];
  }],
  ['Гости в комнате','guests','Как поступаем, когда хочется позвать друзей?','#823e47','#f5e1e1',[
    ['Перед визитом','Спрашиваем в чате','Спрашиваем лично','Встречаемся вне комнаты','Созваниваемся заранее'],
    ['Когда пишем?','За час','С утра','Накануне','Как только узнаем']
  ],([rule,time],scope)=>{
    const group=scope==='room'?'комнаты':'блока';
    return ['Встречаемся с гостями за пределами '+group+'.','До визита созваниваемся и получаем согласие всех соседей по комнате.'][rule-2]||
      ['За час до визита','Утром в день визита','Накануне','Как только узнаём о визите,'][time]+' '+
      ['спрашиваем согласия всех соседей в чате '+group+'.','лично спрашиваем согласия всех соседей по комнате.'][rule];
  }],
  ['Личные вещи','things','Что можно взять и когда вернуть?','#685279','#ece4f0',[
    ['Что можно взять?','Только зарядку','Только посуду','Сначала спрашиваем','Пользуемся только своим'],
    ['Когда возвращаем?','После использования','До конца дня','Как условимся с хозяином']
  ],([rule,time])=>rule===3?'Каждый пользуется своими вещами.':[
    'Без спроса можно взять только зарядку.','Без спроса можно взять только посуду.','Перед тем как взять вещь, спрашиваем хозяина.'
  ][rule]+' '+['Возвращаем сразу после использования.','Возвращаем до конца дня.','Срок возврата обсуждаем с хозяином.'][time]],
  ['Проветривание','air','Когда окно открыто, а когда оставляем его закрытым?','#386358','#ddece4',[
    ['Как поступаем с окном?','Перед сном','После пар','Утром','Оставляем закрытым','Только по согласию всех','Когда никого нет в комнате'],
    ['На сколько открываем?','5 минут','10 минут','15 минут','Решаем по погоде']
  ],([rule,time],scope)=>{
    const place=scope==='room'?'в комнате':'в общей зоне';
    if(rule===3)return 'Держим окно '+place+' закрытым.';
    const start=['Перед сном открываем окно','После пар открываем окно','Утром открываем окно','','Открываем окно, только если все согласны','Проветриваем, когда никого нет '+place][rule];
    const duration=['5 минут','10 минут','15 минут'][time];
    return start+'. '+(duration?'Закрываем через '+duration+'.':'Сколько проветривать, решаем по погоде.');
  }],
  ['Ванная','bath','Как делим время, если ванная нужна сразу нескольким соседям?','#306473','#dfedf0',[
    ['Как занимаем очередь?','По очереди в чате','Кто раньше встал','Решаем утром на месте'],
    ['Когда кто-то ждёт','До 10 минут','До 15 минут','Без лимита']
  ],([rule,time],scope)=>['Вечером пишем в чат '+(scope==='room'?'комнаты':'блока')+', кому когда нужна ванная.','Первым в ванную идёт тот, кто раньше встал.','Если ванная нужна одновременно, договариваемся об очереди на месте.'][rule]+' '+
    ['Когда есть очередь, занимаем ванную до 10 минут.','Когда есть очередь, занимаем ванную до 15 минут.','Лимита по времени нет. Если нужно надолго, предупреждаем соседей.'][time]],
  ['Посуда','plate','Когда моем свою посуду и кто отвечает за общую?','#76592e','#f2e8ce',[
    ['Когда моем свою посуду?','Сразу после еды','До конца дня','Перед уходом из блока'],
    ['Что с общей посудой?','Моет тот, кто пользовался','Моем по очереди','Общей посуды нет']
  ],([time,rule])=>'Свою посуду моем '+['сразу после еды.','до конца дня.','перед уходом из блока.'][time]+' '+['Общую моет тот, кто ей пользовался.','Общую посуду моем по очереди.','Общей посуды у нас нет.'][rule]],
  ['Продукты','food','Что можно взять к завтраку без вопроса в чат?','#46633b','#e2ebd8',[
    ['Какие продукты общие?','Только чай','Чай и масло','У каждого свои','Купленные вместе'],
    ['Как делим холодильник?','Полки по комнатам','Подписываем своё','Без закреплённых полок']
  ],([food,shelves],scope)=>['Чай общий. Остальное берём с разрешения хозяина.','Чай и масло общие. Остальное берём с разрешения хозяина.','У каждого свои продукты. Прежде чем что-то взять, спрашиваем.','Общими считаем продукты, на которые скинулись.'][food]+' '+
    [scope==='room'?'У каждого своя полка.':'Полки в холодильнике делим по комнатам.','Свои продукты в холодильнике подписываем.','Продукты ставим на свободное место.'][shelves]],
  ['Мусор','bin','Кто заберёт пакет сегодня?','#785744','#f0e2d6',[
    ['Кто выносит?','По очереди между комнатами','По очереди между жильцами','Кто первым выходит','Решаем в тот же день'],
    ['Как отмечаем?','В чате блока','Без отметок']
  ],([rule,report],scope)=>[scope==='room'?'Каждый день по очереди выносим мусор из комнаты.':'Каждый день выносим мусор по очереди между комнатами.','Каждый день выносим мусор по очереди между жильцами.','Пакет берёт тот, кто первым за день выходит из '+(scope==='room'?'комнаты':'блока')+'.','Каждый день договариваемся, кто вынесет мусор.'][rule]+' '+
    ['Кто вынес пакет, пишет в чат '+(scope==='room'?'комнаты':'блока')+'.','Обходимся без отметок в чате.'][report]]
];
function hiddenDetail(id, firstChoice) {
  return (id===0 && firstChoice===5) || (id===1 && firstChoice>=2) ||
    (id===2 && firstChoice===3) || (id===3 && firstChoice===3);
}
const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const panel=$('agreements');
let scope, address, model, topic, draft, view, request=0, fromBath=false;
const textLimit=500;
const drafts=new Map();
const draftKey=()=>JSON.stringify([address,scope,topic,model.items[topic]?.revision]);
function keepDraft(){
  if(view!=='edit' || !draft || !model)return;
  drafts.set(draftKey(),draft);
}
function clearDrafts(){drafts.clear();draft=null;}
function campusRule(id){
  const text=id===0?'С 23:00 до 08:00 верхний свет, музыка и телевизор — только с согласия соседей по комнате.':
    id===1?'До визита нужны согласие соседей по комнате и заявка. На входе — регистрация и пропуск. Гости могут быть с тобой с 08:00 до 23:00.':'';
  return text?'<p class="agHint campusRule">'+text+' <a href="/rules#visits" target="_blank" rel="noopener">Правила</a></p>':'';
}
const icon=id=>'<span class="agIcon" style="--wash:'+themes[id][4]+';--tone:'+themes[id][3]+'">'+svg(themes[id][1])+'</span>';
const sentence=(id,answer)=>{
  if(typeof answer==='string')return answer;
  if(id!==1)return themes[id][6](answer,scope);
  // Older agreements stored guest choices as indices. Preserve the wording people voted on.
  const [rule,time]=answer, group=scope==='room'?'комнаты':'блока';
  return ['Встречаемся с гостями за пределами '+group+'.','Каждый визит обсуждаем лично с соседями.'][rule-2]||
    ['За час до визита','Утром в день визита','Накануне','Как только узнаём о визите,'][time]+' '+
    ['спрашиваем в чате '+group+', всем ли удобно принять гостей.','предупреждаем соседей в чате '+group+'.'][rule];
};
const draftSentence=()=>themes[topic][6](draft.choices,scope);
const label=()=>address[0]+' · '+address[1]+(scope==='room'&&!state.me.single?address[2]:'');
const scopeLabel=()=> (scope==='room'?'Комната ':'Блок ')+label();
const topicTitle=id=>id===1&&scope==='block'?'Гости в блоке':themes[id][0];
const done=row=>row.test || (model.total>=2 && row.count===model.total);
const closed=()=>!!model?.week?.closed;
function deadline(){
  if(!model.week)return '';
  return '<div class="agDate" role="status"><svg aria-hidden="true" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="4"/><path d="M7 3v4m10-4v4M3 10h18m-13 5 2 2 5-4"/></svg><span>'+
    (closed()?'Приём ответов завершён':'Заполнить можно до')+' <strong>'+esc(model.week.label)+'</strong></span></div>';
}
function help(){
  const team=model.support;
  if(!team)return '';
  return '<details class="agHelp"><summary><span class="agHelpIcon">'+svg('people')+'</span>'+
    '<span>Не получается договориться?<small>Контакты социальных педагогов</small></span><i class="chevron" aria-hidden="true"></i></summary>'+
    '<p>Социальный педагог поможет обсудить ситуацию с соседями и найти общее решение.</p>'+
    '<p class="agOffice">'+esc(team.office)+'</p>'+
    '<h3>Написать в Time</h3>'+team.staff.map((p,i)=>
      '<div class="agContact"><strong>'+esc(p.name)+'</strong><small>'+esc(p.area)+'</small>'+
      '<span>'+esc(p.time)+'</span><button type="button" data-copy="'+i+'" aria-label="Скопировать логин '+esc(p.time)+'">'+
      '<svg aria-hidden="true" viewBox="0 0 24 24"><rect x="8" y="8" width="13" height="13" rx="3"/><path d="M15 5V4a2 2 0 0 0-2-2H5a3 3 0 0 0-3 3v8a2 2 0 0 0 2 2h1"/></svg></button></div>').join('')+
    '<p class="agCopyResult" role="status"></p><a class="agBook" href="'+esc(team.handbook)+'" target="_blank" rel="noopener noreferrer">Открыть Хендбук <span aria-hidden="true">↗</span></a></details>';
}
async function copyTime(b){
  const value=model.support.staff[Number(b.dataset.copy)].time;
  const result=b.closest('.agHelp').querySelector('.agCopyResult');
  try{
    await navigator.clipboard.writeText(value);
    result.textContent='Логин '+value+' скопирован';
    const path=b.querySelector('path');
    const original=path.getAttribute('d');
    b.classList.add('copied');
    b.disabled=true;
    path.setAttribute('d','m5 12 4 4 10-10');
    setTimeout(()=>{b.classList.remove('copied');path.setAttribute('d',original);b.disabled=false;},1800);
  }catch{
    const range=document.createRange(), selection=window.getSelection();
    range.selectNodeContents(b.previousElementSibling);
    selection.removeAllRanges();selection.addRange(range);
    result.textContent='Скопируй выделенный логин и вставь его в поиск Time.';
  }
}
const action=(text,name,main=false,disabled=false)=>'<button class="'+(main?'agPrimary':'agSecondary')+'" data-action="'+name+'"'+(disabled?' disabled':'')+'>'+text+'</button>';
function topicRow(id){
  const row=model.items[id];
  const description=closed() && row?sentence(id,row.a):!row?themes[id][2]:done(row)?sentence(id,row.a):
    (row.mine?'Твой ответ учтён':'Посмотреть предложение')+' · '+row.count+' из '+model.total;
  return '<button class="agRow" data-topic="'+id+'">'+icon(id)+'<span><strong>'+topicTitle(id)+'</strong><small>'+esc(description)+'</small></span><i>›</i></button>';
}
function overview(){
  const ids=model.topics;
  const archive=Object.keys(model.items).map(Number).filter(i=>!ids.includes(i));
  const progress=state.agreementProgress[scope];
  const ready=ids.length>0 && progress.done===ids.length;
  const scopes=state.me.single && !state.agreementCount?.block && scope==='room'?'':'<div class="agSwitch" role="group" aria-label="С кем договориться">'+
    [['room','Комната'],['block','Блок']].map(([value,title])=>
      '<button data-scope="'+value+'" aria-pressed="'+(value===scope)+'">'+title+
      (!closed() && state.agreementPending[value]?' <span class="agPending" aria-label="Ждут ответа">'+state.agreementPending[value]+'</span>':'')+'</button>').join('')+'</div>';
  const heading=!ids.length?'Архив':ready?(state.tester?'Готовые пункты':'Все договорились'):
    closed()?'Итоги обсуждения':!progress.started?'О чём договоримся?':'Наши договорённости';
  const hint=ready?'Подтверждено '+progress.done+' из '+ids.length+' · '+scopeLabel():
    closed()?'Согласовано '+progress.done+' из '+ids.length+' · '+scopeLabel():
    model.total<2?'Пока здесь только ты. Можно посмотреть темы. Предложить правило получится, когда зарегистрируется сосед.':
    !progress.started?'Предложи свой вариант. Когда все согласятся, он появится в разделе «Обсуждено».':
    'Обсудили '+progress.done+' из '+ids.length+' · '+scopeLabel();
  let html=scopes+'<div class="agHero'+(ready?' agReady':'')+'"><h2>'+heading+'</h2>'+
    (ids.length?'<p>'+hint+'</p>':'')+deadline()+
    (ids.length && progress.started?'<div class="agSteps" aria-hidden="true">'+ids.map((_,i)=>'<i'+(i<progress.done?' class="filled"':'')+'></i>').join('')+'</div>':'')+'</div>';
  const sections=closed()?[
    ['Обсуждено',ids.filter(i=>model.items[i]&&done(model.items[i]))],
    ['Не все подтвердили',ids.filter(i=>model.items[i]&&!done(model.items[i]))]
  ]:[
    ['Ждут твоего ответа',ids.filter(i=>model.items[i]&&!done(model.items[i])&&!model.items[i].mine)],
    ['Ждём соседей',ids.filter(i=>model.items[i]&&!done(model.items[i])&&model.items[i].mine)],
    [state.tester?'Готовые пункты':'Обсуждено',ids.filter(i=>model.items[i]&&done(model.items[i]))],
    [progress.started?'Что ещё обсудим?':'Выбери тему',ids.filter(i=>!model.items[i])]];
  for(const [title,group] of sections){
    if(group.length)html+='<h3 class="agGroup">'+title+'</h3>'+group.map(topicRow).join('');
  }
  const missing=ids.filter(i=>!model.items[i]);
  if(closed() && missing.length)html+='<h3 class="agGroup">Без предложений</h3><p class="agHint">'+missing.map(topicTitle).join(' · ')+'</p>';
  if(archive.length)html+='<details class="agArchive"><summary>Ранее обсуждали · '+archive.length+'</summary>'+
    archive.map(i=>'<h3>'+topicTitle(i)+'</h3><p>'+esc(sentence(i,model.items[i].a))+'</p>'+
      (model.items[i].prior?'<p>Предыдущий вариант — '+esc(sentence(i,model.items[i].prior))+'</p>':'')).join('')+'</details>';
  return html;
}
function startEdit(){
  const answer=model.items[topic]?.a;
  const custom=typeof answer==='string';
  draft=drafts.get(draftKey())||{custom,text:custom?answer:'',choices:Array.isArray(answer)?answer.slice():themes[topic][5].map(()=>0)};
  view='edit';
}
function optionText(id,j,k,text){
  if(scope==='room'&&id===6&&j===1&&k===0)return 'У каждого своя полка';
  return text;
}
function item(){
  const t=themes[topic], row=model.items[topic];
  let html='<div class="agTitle">'+icon(topic)+'<small>'+scopeLabel()+'</small><h2>'+topicTitle(topic)+'</h2><p>'+t[2]+'</p>'+deadline()+'</div>';
  html+=campusRule(topic);
  if(topic===4 && !state.tester && !fromBath && typeof bathroom!=='undefined'){
    html+=action('Кто когда ходит в ванную','bathroom');
  }
  if(closed()){
    if(row){
      html+='<div class="agQuote'+(done(row)?' agReady':'')+'"><small>'+(done(row)?'Договорились':'Не все подтвердили')+'</small><p>'+esc(sentence(topic,row.a))+'</p></div>';
      if(row.prior)html+='<div class="agPrior"><small>Последний согласованный вариант</small><p>'+esc(sentence(topic,row.prior))+'</p></div>';
    }else html+='<p class="agHint">По этой теме не было предложений.</p>';
    if(view==='edit' && draft){
      const local=draft.custom?draft.text:draftSentence();
      if(local)html+='<div class="agPrior"><small>Твой черновик · не отправлен</small><p>'+esc(local)+'</p></div>';
    }
  }else if(view==='edit'){
    if(draft.review && row){
      html+='<div class="agQuote"><small>Пункт изменился. Сейчас у соседей</small><p>'+esc(sentence(topic,row.a))+'</p></div>'+
        '<p class="agHint">Твой черновик остался ниже. Сравни варианты перед отправкой.</p>'+
        action('Вернуться к варианту соседей','discard');
    }
    html+='<div class="agSwitch" role="group" aria-label="Вариант формулировки">'+
      '<button data-mode-choice="preset" aria-pressed="'+!draft.custom+'">Готовые варианты</button>'+
      '<button data-mode-choice="custom" aria-pressed="'+draft.custom+'">Свой вариант</button></div>';
    if(draft.custom){
      html+='<label class="agTextLabel" for="agCustomText">Что предлагаешь?</label>'+
        '<textarea id="agCustomText" class="agText" rows="4" dir="auto" aria-describedby="agLength">'+esc(draft.text)+'</textarea>'+
        '<p id="agLength" class="agHint" role="status"></p>';
    }else{
      html+=t[5].map((q,j)=>'<fieldset '+(j>0 && hiddenDetail(topic,draft.choices[0])?'hidden':'')+'><legend>'+q[0]+'</legend>'+q.slice(1).map((text,k)=>
        '<button class="agOption" data-q="'+j+'" data-k="'+k+'" aria-pressed="'+(draft.choices[j]===k)+'">'+optionText(topic,j,k,text)+'</button>').join('')+'</fieldset>').join('');
      html+='<div class="agQuote"><small>Так будет записано</small><p data-preview>'+esc(draftSentence())+'</p></div>';
    }
    if(model.total<2)html+='<p class="agHint">Предложить пункт можно, когда зарегистрируется ещё один сосед.</p>';
    html+=action(state.tester?'Сохранить для теста':row?'Предложить изменения':'Предложить соседям','save',true,model.total<2||(draft.custom&&!draft.text.trim()));
  }else{
    html+='<div class="agQuote'+(done(row)?' agReady':'')+'"><small>'+(row.test?'✓ Сохранено для теста':done(row)?'✓ Договорились':row.prior?'Предложена правка':'Обсуждаем')+'</small><p>'+esc(sentence(topic,row.a))+'</p></div>';
    if(row.prior)html+='<div class="agPrior"><small>Пока действует</small><p>'+esc(sentence(topic,row.prior))+'</p></div>';
    if(!row.test)html+='<div class="agProgress"><i style="width:'+100*row.count/model.total+'%"></i></div><small>Подходит '+row.count+' из '+model.total+'</small>';
    if(model.total<2)html+='<p class="agHint">Когда зарегистрируется сосед, вы сможете снова подтвердить этот пункт.</p>';
    else if(!done(row))html+=row.mine?'<p class="agHint">Твой ответ учтён. Ждём остальных соседей.</p>':action('Мне подходит','confirm',true);
    if(!fromBath && done(row) && state.agreementProgress[scope].done===model.topics.length)
      html+=action('Посмотреть итог','back',true);
    if(row.mine && !row.test && model.total>=2)html+=action('Отозвать мой ответ','withdraw');
    html+=action('Предложить другой вариант','edit');
  }
  return html+'<p class="agError" role="alert" data-ag-error></p><p class="agHint">'+(state.tester?'Твои тестовые изменения видны только тебе. ':
    'Текст видят зарегистрированные жильцы '+(scope==='room'?'комнаты':'блока')+' '+label()+'. Администратору доступен статус подтверждения по каждой теме. ')+
    '<a class="link" href="/privacy" target="_blank" rel="noopener">О данных и подтверждениях</a></p>';
}
function render(){
  panel.innerHTML='<button class="link" data-action="back">← '+(fromBath?'К отметкам':view==='home'?'К соседям':'К договорённостям')+'</button>'+
    (view==='home'?overview():item())+help();
  if(view==='edit' && !closed() && draft.custom)updateLength();
}
function finish(){
  if(!model || !model.week || activePage!=='agreements')return;
  model.week.closed=true;
  state.week=model.week;
  updateAgreementEntry();
  render();
}
function updateLength(){
  // Match Python's length check, including non-BMP characters, without cutting pasted text.
  const length=Array.from(draft.text.trim()).length, over=length>textLimit;
  $('agCustomText').setAttribute('aria-invalid',String(over));
  $('agLength').textContent=over?'Сократи текст на '+(length-textLimit)+' · '+length+' / '+textLimit:length+' / '+textLimit;
  panel.querySelector('[data-action="save"]').disabled=model.total<2||!length||over;
}
async function load(data={},next='home'){
  const sequence=++request;
  panel.setAttribute('inert','');
  try{
    const result=await api('agreements',{...data,scope,address,format:2});
    const me=state.me;
    if(sequence!==request || !me || me.wing!==address[0] || me.num!==address[1] || me.side!==address[2])return;
    if(data.action==='propose' || next==='review')drafts.delete(draftKey());
    model=result;
    if(result.week)state.week=result.week;
    state.agreementCount??={};
    state.agreementCount[scope]=Object.keys(result.items).length;
    state.agreementPending??={};
    const active=model.topics.map(i=>result.items[i]).filter(Boolean);
    state.agreementPending[scope]=active.filter(row=>!row.mine && !done(row)).length;
    state.agreementProgress[scope]={done:active.filter(done).length,total:model.topics.length,started:active.length};
    if(!$('activityPanel').inert){state.activity=result.activity;renderActivity();}
    updateAgreementEntry();
    if(activePage!=='agreements')return;
    if(next==='review'){
      view='edit';
      draft.review=true;
      keepDraft();
    }else if(next==='bathRule'){
      topic=4;
      if(model.items[topic])view='detail';
      else if(closed())view='home';
      else startEdit();
    }else view=next==='detail' && !model.items[topic]?'home':next;
    render();window.scrollTo(0,0);
    const kind=scope==='block'?'block':'agreement';
    const token=result.activity[kind]?.unread;
    if(token && view==='home')changeActivity({kind,read:token});
  }catch(error){
    if(sequence!==request)return;
    if(error.status===410 && model)return finish();
    const message=panel.querySelector('[data-ag-error]');
    if((data.action||next==='review')&&message){
      message.textContent=error.message;
      if(error.status===409 || next==='review'){
        const review=view==='edit';
        message.insertAdjacentHTML('beforeend',action(review?'Обновить и сохранить черновик':'Обновить пункт',review?'review':'refresh'));
      }
      message.scrollIntoView({block:'nearest'});
      return;
    }
    panel.innerHTML='<p role="status"></p>'+action('Обновить','reload')+action('К соседям','exit');
    panel.firstChild.textContent=error.message;
  }finally{if(sequence===request)panel.removeAttribute('inert');}
}
function open(area, bathRule=false){
  fromBath=bathRule;
  view='home';model=null;draft=null;
  scope=area;address=[state.me.wing,state.me.num,state.me.side];showPage('agreements');
  panel.textContent='Загружаем договорённости…';load({},fromBath?'bathRule':'home');
}
panel.onclick=e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.copy!==undefined)return copyTime(b);
  if(b.dataset.scope){
    if(scope===b.dataset.scope)return;
    scope=b.dataset.scope;
    return load();
  }
  if(b.dataset.topic!==undefined){
    topic=Number(b.dataset.topic);
    if(model.items[topic])view='detail';
    else startEdit();
  }else if(b.dataset.modeChoice){
    const custom=b.dataset.modeChoice==='custom';
    if(draft.custom===custom)return;
    draft.custom=custom;
    render();
    panel.querySelector(custom?'#agCustomText':'[data-mode-choice="preset"]').focus({preventScroll:true});
    return;
  }else if(b.dataset.q!==undefined){
    draft.choices[+b.dataset.q]=+b.dataset.k;
    for(const choice of b.parentNode.querySelectorAll('button'))choice.setAttribute('aria-pressed',String(choice===b));
    for(const field of [...panel.querySelectorAll('fieldset')].slice(1))field.hidden=hiddenDetail(topic,draft.choices[0]);
    panel.querySelector('[data-preview]').textContent=draftSentence();return;
  }else{
    const act=b.dataset.action, row=model?.items[topic];
    if(act==='back'||act==='bathroom')keepDraft();
    if(act==='bathroom'||(fromBath && act==='back'))return bathroom.open();
    if(act==='exit'||(act==='back'&&view==='home')){showPage('directory');return;}
    if(act==='back'||act==='reload'){load({},fromBath?'bathRule':'home');return;}
    if(act==='review'||act==='refresh')return load({},act==='review'?'review':'detail');
    if(act==='discard'){drafts.delete(draftKey());view='detail';}
    if(act==='edit')startEdit();
    if(act==='save'){
      const answer=draft.custom?{text:draft.text}:topic===1?{text:draftSentence()}:{choices:draft.choices};
      return load({action:'propose',topic,...answer,revision:row?.revision??null},'detail');
    }
    if(act==='withdraw'){
      if(window.confirm('Отозвать ответ? Пункт вернётся на обсуждение.'))return load({action:'withdraw',topic,revision:row.revision},'detail');
      return;
    }
    if(act==='confirm')return load({action:'confirm',topic,revision:row.revision},'detail');
  }
  render();window.scrollTo(0,0);
};
panel.oninput=e=>{
  if(e.target.id!=='agCustomText')return;
  draft.text=e.target.value;
  updateLength();
  const error=panel.querySelector('[data-ag-error]');
  if(!error.childElementCount)error.textContent='';
};
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden && activePage==='agreements' && view!=='edit' && !panel.inert && !panel.querySelector('.agHelp[open]'))load({},view);
});
return {open, keepDraft, clearDrafts, finish, bathText:(value,area)=>typeof value==='string'?value:themes[4][6](value,area)};
})();
