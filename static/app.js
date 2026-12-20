const $ = id => document.getElementById(id);
const webApp = window.Telegram?.WebApp;
const tg = webApp?.initData ? webApp : null;
webApp?.ready();
tg?.expand();
const demo = !tg;
let state = {me:null,neighbors:[]}, checked = false, version = 0, tab = 0;
let editOrigin='profile';
const reducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)');
let pointerNavigation=false;
document.addEventListener('pointerdown',()=>{pointerNavigation=true;},true);
document.addEventListener('keydown',()=>{pointerNavigation=false;},true);
function reveal(element,direction=1){
  if(!pointerNavigation || reducedMotion.matches || !element.animate)return;
  element.getAnimations().forEach(animation=>animation.cancel());
  element.animate([{opacity:.5,transform:'translateX('+direction*7+'px)'},{opacity:1,transform:'translateX(0)'}],
    {duration:170,easing:'cubic-bezier(.2,.8,.2,1)'});
}
const form = $('form');
function options(id, name, values, selectFirst=false) {
  for (const [i,value] of values.entries()) {
    const label = document.createElement('label'), radio = document.createElement('input'), span = document.createElement('span');
    Object.assign(radio,{type:'radio',name,value,checked:selectFirst && i===0});
    span.textContent=value; label.append(radio,span); $(id).append(label);
  }
}
options('wings','wing',['A','B','C','D','E']); options('sides','side',['a','b']);
options('capacity','beds',[2,3,4]);
// The public preview is self-contained and never reads the resident database.
const samplePeople = [
  [1,'Алексей Новиков','A',302,'a'], [2,'Саша Миронова','A',302,'a'],
  [3,'Миша Ким','A',302,'b'], [4,'Лена Орлова','A',410,'a'],
  [5,'Даниил Волков','B',310,'b'], [6,'Маша Соколова','A',305,'b'],
  [7,'Аня Лебедева','C',208,'a'], [8,'Илья Попов','D',401,'a'],
  [9,'Вера Белова','E',503,'b']
].map(([id,name,wing,num,side])=>({id,name,wing,num,side}));
function linkedRoomNumbers(num){
  const block=num%100, floor=Math.floor(num/100);
  if(floor>=3 && floor<=5 && block>=1 && block<=21)return [300+block,400+block,500+block];
  return [num];
}
function preview(route,data){
  const [me,...others]=samplePeople;
  if(route==='state')return {me:{...me,capacity:3},neighbors:others.filter(p=>p.wing===me.wing && Math.floor(p.num/100)===Math.floor(me.num/100))};
  if(route==='find-people')return {people:samplePeople.filter(p=>p.name.toLowerCase().includes(data.query.toLowerCase()))};
  const residents=samplePeople.filter(p=>p.wing===data.wing);
  if(route==='residents')return {people:residents.filter(p=>p.num===data.num && (!data.side || p.side===data.side))};
  if(route==='browse'){
    const rooms=new Map();
    const catalog=typeof buildingMap==='undefined'?[]:buildingMap.catalog(data.wing);
    const planned=new Set(catalog.map(room=>room.num+room.side));
    for(const person of residents){
      const {num,side}=person, key=num+side;
      for(const linked of linkedRoomNumbers(num)){
        if(linked!==num && !planned.has(linked+side))continue;
        if(!rooms.has(linked+side))rooms.set(linked+side,{num:linked,side,capacity:3,occupied:0,preview:[]});
      }
      const room=rooms.get(key);
      room.occupied++;
      room.preview.push(person);
    }
    for(const room of catalog){
      if(!room.side){
        const aliases=['a','b'].map(s=>rooms.get(room.num+s)).filter(Boolean);
        for(const side of ['a','b'])rooms.delete(room.num+side);
        rooms.set(String(room.num),{...room,capacity:aliases[0]?.capacity??null,
          occupied:aliases.reduce((sum,r)=>sum+r.occupied,0),preview:aliases.flatMap(r=>r.preview).slice(0,3)});
      }else if(!rooms.has(room.num+room.side)){
        rooms.set(room.num+room.side,{...room,capacity:null,occupied:0,preview:[]});
      }
    }
    return {rooms:[...rooms.values()].sort((a,b)=>a.num-b.num || a.side.localeCompare(b.side))};
  }
  throw Error('Указать свою комнату можно в Telegram.');
}
// One short-lived, in-memory snapshot for the map and the building directory.
// Never share it across registrations or keep a failed request for the next tap.
let browseSnapshot=null;
function invalidateBrowse(){
  browseSnapshot?.controller.abort();
  browseSnapshot=null;
}
function browseBuilding(wing){
  if(browseSnapshot?.wing===wing && Date.now()<browseSnapshot.expires)return browseSnapshot.promise;
  invalidateBrowse();
  const entry={wing,controller:new AbortController(),expires:Infinity};
  browseSnapshot=entry;
  entry.promise=api('browse',{wing},entry.controller.signal).then(result=>{
    if(!Array.isArray(result?.rooms))throw Error('Не удалось получить список комнат. Попробуй ещё раз.');
    entry.expires=Date.now()+15000;
    return result.rooms;
  }).catch(error=>{
    if(browseSnapshot===entry)browseSnapshot=null;
    throw error;
  });
  return entry.promise;
}
async function api(route, data={}, signal) {
  if(demo)return preview(route,data);
  const headers = {'Content-Type':'application/json','Authorization':'tma '+tg.initData};
  if(route==='state' && signal)headers['X-Launch-Id']=launchId;
  const controller=new AbortController();
  const abort=()=>controller.abort();
  const timer=setTimeout(abort,route==='market'?60000:route==='admin-export'?35000:12000);
  signal?.addEventListener('abort',abort);
  const changesRooms=['join','resize','remove-profile','evict','resolve-capacity'].includes(route);
  const writing=changesRooms || ['activity','market','birthday'].includes(route) || (['agreements','bathroom'].includes(route) && data.action);
  try{
    const response=await fetch('/api/'+route,{method:'POST',headers,body:JSON.stringify(data),signal:controller.signal});
    const result=await response.json();
    if(!response.ok)throw Object.assign(Error(result.error||'Не удалось загрузить данные. Попробуй ещё раз.'),{status:response.status});
    if(result.week)syncWeek(result.week);
    return result;
  }catch(error){
    if(signal?.aborted)throw error;
    if(controller.signal.aborted || error instanceof TypeError || error instanceof SyntaxError){
      if(route==='market')throw Error('Не удалось подтвердить публикацию. Проверь топик перед повтором.');
      if(route==='admin-export')throw Error('Нет подтверждения отправки. Перед повтором проверь личный чат с ботом.');
      throw Error(writing?'Не удалось подтвердить сохранение. Проверь данные при следующем открытии.':
        'Нет ответа от сервера. Проверь соединение и попробуй ещё раз.');
    }
    throw error;
  }finally{
    clearTimeout(timer);
    signal?.removeEventListener('abort',abort);
    if(changesRooms)invalidateBrowse();
  }
}
function usesUnletteredAddress(wing,num){
  return typeof buildingMap!=='undefined' && buildingMap.isSingleRoom(wing,num);
}
function addressParts(value) {
  const match=value.trim().toLowerCase().match(/^([a-eавсде])?[\s·.-]*(\d{3})[\s·.-]*([abаб])?$/);
  if(!match)return null;
  const aliases={'а':'A','в':'B','с':'C','д':'D','е':'E'};
  return {wing:aliases[match[1]]||match[1]?.toUpperCase(),num:match[2],
    side:match[3]?.replace('а','a').replace('б','b')};
}
function submitCopy(){
  return !checked?'Проверить адрес ':state.me?'Сохранить новый адрес ':'Сохранить комнату ';
}
function resetCheck() {
  version++;checked=false;
  $('capacityRow').hidden=$('confirmAddress').hidden=$('addressHelp').hidden=true;
  for(const field of $('capacity').querySelectorAll('input'))field.checked=false;
  $('formError').textContent='';
  const wing=form.elements.wing.value, num=$('num').value, side=form.elements.side.value;
  const single=usesUnletteredAddress(wing,num);
  $('sides').closest('fieldset').hidden=single;
  $('addressHint').textContent=!wing || num.length!==3?'Для 302а введи 302 и выбери «а».':
    'Корпус '+wing+' · '+num[0]+' этаж · '+num+(single?'':side);
  $('submit').firstChild.textContent=submitCopy();
  $('status').textContent='';
  if(!state.me && state.removedRoom){
    const {wing,num,side}=state.removedRoom;
    $('status').textContent='Регистрация в '+wing+' · '+num+side+' снята. Выбери свою комнату заново.';
  }
}
function edit() {
  if(demo)return;
  editOrigin=activePage==='directory'?'directory':'profile';
  showPage('form');
  const room=state.me;
  if(!room){
    form.reset();
    $('headline').innerHTML='Кто живёт<br>рядом?';
    $('roomCaption').hidden=$('homeMap').hidden=true;
  }else{
    form.elements.wing.value=room.wing;
    form.elements.side.value=room.side;
    $('num').value=room.num;
  }
  $('formTitle').textContent=room?'Сменить комнату':'Твоя комната';
  document.querySelector('.hero').hidden=!!room;
  resetCheck();
  $('privacyConsent').required=!room;
  $('privacyConsentRow').hidden=$('visibilityHint').hidden=!!room;
  $('cancel').hidden=!room;
  $('privacyConsent').checked=false;
}
form.oninput=e=>{
  if(e.target===$('num')){
    const parts=addressParts(e.target.value);
    if(parts){
      e.target.value=parts.num;
      if(parts.wing)form.elements.wing.value=parts.wing;
      if(parts.side)form.elements.side.value=parts.side;
    }
  }
  if(e.target.name!=='beds' && e.target!==$('privacyConsent'))resetCheck();
  else $('formError').textContent='';
};
form.onsubmit=async e=>{
  e.preventDefault();
  if($('submit').disabled)return;
  const data={wing:form.elements.wing.value,side:form.elements.side.value,num:$('num').value};
  const single=usesUnletteredAddress(data.wing,data.num), old=state.me;
  const sameBlock=old && old.wing===data.wing && old.num===Number(data.num);
  if(single)data.side=sameBlock?old.side:'a';
  const address=data.wing+' · '+data.num+(single?'':data.side);
  const error=$('formError');
  error.textContent='';
  if(!data.wing || !data.side){
    error.textContent=!data.wing?'Выбери корпус.':'Выбери букву комнаты.';
    $(!data.wing?'wings':'sides').querySelector('input').focus();
    return;
  }
  if(sameBlock && data.side===old.side){error.textContent='Это уже твоя комната.';return;}
  if($('privacyConsent').checked)data.consent='2026-12-21';
  if(checked && !$('capacityRow').hidden && !form.elements.beds.value){
    error.textContent='Укажи число мест в комнате.';
    $('capacity').querySelector('input').focus();return;
  }
  const lock=busy=>{
    for(const field of form.querySelectorAll('input,button'))field.disabled=busy;
    $('submit').firstChild.textContent=busy?(checked?'Сохраняем… ':'Проверяем… '):submitCopy();
  };
  const capacity=Number(form.elements.beds.value);
  lock(true);
  try {
    if(!checked){
      const room=await api('lookup',data);
      checked=true;
      $('capacityRow').hidden=room.capacity!==null;
      const message=old?old.wing+' · '+profileRoomNumber(old)+' → '+address+'. '+
        (sameBlock?'Голоса в обеих комнатах сбросятся. Договорённости блока и отметки ванной сохранятся.':
        'Голоса в затронутых комнатах и блоках сбросятся. Твои отметки ванной удалятся.')+
        (state.shareRoom?' В поздравлении комнату больше не покажем.':''):
        'Твоя комната — '+address+(room.capacity?' · '+room.capacity+' места':'');
      $('confirmAddress').textContent=message;
      $('confirmAddress').hidden=false;
      $('submit').scrollIntoView({block:'nearest'});
      return;
    }
    const toAgreements=!state.me && new URLSearchParams(location.search).get('open')==='agreements';
    const result=await api('join',{...data,capacity});
    state=result;
    resetDirectory();
    closeRoomSearch();
    $('occupiedOnly').checked=false;
    wing=state.me.wing;floor=Math.floor(state.me.num/100);
    dashboard();
    if(typeof agreements!=='undefined')agreements.clearDrafts();
    if(toAgreements)openNotice('agreements');
    else {showPage('profile');$('joined').hidden=false;}
  } catch(err){
    error.textContent=err.message;
    $('addressHelp').hidden=false;
    error.scrollIntoView({block:'nearest'});
  } finally{
    lock(false);
  }
};
function resetDirectory(){
  tab=0;
  $('neighborQuery').value='';
}
let weekTimer, clockOffset=0, newsHidden=false;
const weekNow=()=>Date.now()+clockOffset;
function syncWeek(week){
  if(week.now)clockOffset=week.now-Date.now();
  clearTimeout(weekTimer);
  const now=weekNow();
  week.closed=week.closed || now>=week.end*1000;
  const next=now<week.start*1000?week.start:week.end;
  if(!week.closed)weekTimer=setTimeout(refreshWeek,Math.min(2147483000,Math.max(1,next*1000-now+25)));
}
function refreshWeek(){
  if(!state.me || !state.week)return;
  const wasClosed=state.week.closed;
  syncWeek({...state.week,now:null});
  if(weekNow()>=state.week.end*1000)state.week.closed=true;
  updateAgreementEntry();
  if(!wasClosed && state.week.closed){
    if($('weekDialog').open)$('weekDialog').close();
    if(activePage==='agreements' && typeof agreements!=='undefined')agreements.finish();
    if(activePage==='bathroom' && typeof bathroom!=='undefined')bathroom.open();
    if(activePage==='profile')refreshActivity();
  }
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshWeek();});
function weekNews(){
  const w=state.week;
  let visible=w?.news && !demo && !state.tester && !w.closed && weekNow()>=w.start*1000 && !newsHidden;
  if(visible){
    try{visible=!localStorage.getItem('readWeek:'+w.start);}catch{}
    $('weekWhen').textContent='До '+w.label;
  }
  $('weekNews').hidden=!visible;
}
$('weekDismiss').onclick=()=>{
  newsHidden=true;
  $('weekNews').hidden=true;
  try{localStorage.setItem('readWeek:'+state.week.start,'1');}catch{}
};
$('weekClose').onclick=()=>$('weekDialog').close();
$('weekGo').onclick=()=>{
  $('weekDialog').close();
  if(tab===2)selectNeighbors(0);
  openNotice('agreements');
};
$('weekRead').onclick=async()=>{
  const dialog=$('weekDialog'), page=$('weekMessage');
  page.textContent='Загружаем объявление…';
  dialog.showModal();
  try{
    const data=await api('agreement-news');
    if(!dialog.open)return;
    const image=document.createElement('img');
    image.alt='Обновлённое соседское соглашение';
    image.src='data:image/png;base64,'+data.cover;
    page.replaceChildren(image);
    const line=(tag,text)=>{
      const el=document.createElement(tag);el.textContent=text;page.append(el);return el;
    };
    line('h2',data.title);
    for(const text of data.body)line('p',text);
    const deadline=document.createElement('strong');
    deadline.textContent=data.deadline;
    line('p','').append(deadline,' '+data.after);
    const link=document.createElement('a');
    Object.assign(link,{href:data.handbook,target:'_blank',rel:'noopener noreferrer',textContent:'Хендбуке'});
    line('p',data.help).append(link,'.');
    page.scrollTop=0;
  }catch(error){page.textContent=error.message;}
};
function updateAgreementEntry(){
  weekNews();
  const entry=$('agreementEntry'), m=state.me;
  const block=state.neighbors.filter(p=>p.wing===m.wing && p.num===m.num);
  const roommates=block.some(p=>m.single || p.side===m.side);
  const closed=state.week?.closed;
  const pending=closed?{}:state.agreementPending||{}, counts=state.agreementCount||{};
  const scope=tab===1 || (block.length && !roommates && !m.single && !state.tester && !counts.room)?'block':'room';
  const progress=state.agreementProgress?.[scope]||{};
  const ready=!!progress.total && progress.done===progress.total;
  const first=!progress.started && !counts[scope];
  const alone=!state.tester && !block.length && first;
  entry.hidden=demo || tab===2;
  entry.classList.toggle('awaitingResponse',!!pending[scope]);
  entry.classList.toggle('firstAgreement',!closed && first && !alone);
  entry.classList.toggle('agReady',ready);
  const group=scope==='room'?'Для комнаты':'Для блока';
  entry.querySelector('strong').textContent=ready?'Все договорились':first?'Договорённости':
    pending[scope]?'Посмотреть предложения':'Наши договорённости';
  entry.querySelector('small').textContent=alone?'Посмотреть темы, пока ждёшь соседей':group+' · '+(ready?'Смотреть итог':
    pending[scope]?'Ждут ответа · '+pending[scope]:first?'Выбрать тему':
    progress.total?'Обсудили '+progress.done+' из '+progress.total:'Открыть архив');
  if(closed)entry.querySelector('small').textContent='Заполнение завершено · Посмотреть итоги';
  else if(state.week)entry.querySelector('small').append(document.createElement('br'),'До '+state.week.label);
  for(const button of $('tabs').children){
    const area=button.dataset.group;
    button.classList.toggle('hasProposal',!!pending[area]);
  }
  entry.onclick=()=>{
    if(typeof agreements==='undefined')return showModuleError('договорённости');
    agreements.open(scope);
  };
}
function profileRoomNumber(m){
  return m.num+(usesUnletteredAddress(m.wing,m.num)?'':m.side);
}
function dashboard(){
  const m=state.me; form.hidden=true; $('pages').hidden=false; if(!activePage || activePage==='form') showPage('directory');
  updateOverflow();
  $('headline').textContent=m.wing+' · '+profileRoomNumber(m);
  $('roomCaption').hidden=false;
  $('roomCaption').textContent=(demo?'Пример':state.tester?'Тестовая комната':'Твоя комната')+' · '+Math.floor(m.num/100)+' этаж';
  $('homeMap').hidden=typeof buildingMap==='undefined'||!buildingMap.hasRoom(m);
  $('status').textContent=demo?'Режим просмотра · Жильцы вымышлены. Указать свою комнату можно в Telegram.':'';
  const floorPeople=state.neighbors.filter(p=>p.wing===m.wing && Math.floor(p.num/100)===Math.floor(m.num/100));
  const blockPeople=floorPeople.filter(p=>p.num===m.num);
  const groups=[m.single?blockPeople:blockPeople.filter(p=>p.side===m.side),blockPeople,floorPeople];
  if(m.single && tab===1)tab=0;
  $('tabs').replaceChildren();
  ['Комната','Блок','Этаж'].forEach((label,i)=>{
    if(i===1 && m.single)return;
    const btn=document.createElement('button');
    const badge=document.createElement('span');badge.className='countBadge';badge.textContent=groups[i].length;btn.append(label+' ',badge);
    btn.classList.toggle('active',tab===i);
    btn.setAttribute('aria-pressed',String(tab===i));
    btn.dataset.group=['room','block','floor'][i];
    btn.onclick=()=>selectNeighbors(i);
    $('tabs').append(btn);
  });
  renderActivity();
  updateAgreementEntry();
  $('bathEntry').hidden=demo || state.tester || tab===2;
  $('bathEntry').onclick=()=>{
    if(typeof bathroom==='undefined')return showModuleError('ванную');
    bathroom.open();
  };
  const people=groups[tab];
  $('neighborSearch').hidden=tab!==2 || !people.length;
  if($('neighborSearch').hidden)$('neighborQuery').value='';
  if(tab!==0)people.sort((a,b)=>a.num-b.num || a.side.localeCompare(b.side));
  $('neighborQuery').oninput=()=>showNeighbors(people);
  showNeighbors(people);
  syncBackButton();
}
function selectNeighbors(next){
  const direction=next<tab?-1:1;
  $('neighborQuery').value='';
  tab=next;
  dashboard();
  reveal($('list'),direction);
}
// Accept Russian and Latin room suffixes, including the dotted label on a plan.
function addressQuery(value){
  return value.trim().toLowerCase().replace(/[.\s·-]/g,'').replace(/а/g,'a').replace(/б/g,'b');
}
function emptyList(container,text,caption,handler){
  const empty=document.createElement('p'), action=document.createElement('button');
  empty.className='empty';
  empty.textContent=text;
  action.className='link';
  action.textContent=caption;
  action.onclick=handler;
  empty.append(action);
  container.append(empty);
}
const graphemes=typeof Intl.Segmenter==='function'?new Intl.Segmenter('ru'):null;
function initialsOf(name){
  const words=name.trim().split(/\s+/).filter(Boolean).slice(0,2);
  const letters=words.map(word=>graphemes?graphemes.segment(word).containing(0).segment:Array.from(word)[0]);
  // Two emoji can be wider than a compact avatar on the floor plan.
  return letters.some(letter=>letter.length>1)?letters[0]:letters.join('')||'•';
}
function showHandle(container,username){
  container.textContent='';
  if(!username)return;
  const handle=document.createElement('bdi');
  handle.dir='ltr';
  handle.append('@');
  username.split('_').forEach((chunk,i)=>{
    if(i)handle.append('_',document.createElement('wbr'));
    handle.append(chunk);
  });
  container.append(handle);
}
function avatar(p){
  const node=document.createElement('span');node.className='avatar';
  node.setAttribute('aria-hidden','true');
  node.dataset.tint=String(p.id%4);
  node.textContent=initialsOf(p.name);
  if(p.photo?.startsWith('https://')){
    const img=new Image();img.alt='';img.decoding='async';img.referrerPolicy='no-referrer';
    img.onload=()=>node.replaceChildren(img);img.src=p.photo;
  }
  return node;
}
function avatarStack(people){
  const stack=document.createElement('span');
  stack.className='avatarStack';stack.setAttribute('aria-hidden','true');
  for(const p of people.slice(0,3))stack.append(avatar(p));
  return stack;
}
function showNeighbors(people){
  const list=$('list'), input=$('neighborQuery');
  list.replaceChildren();
  if(!people.length){
    const next=tab===0 && !state.me.single && state.neighbors.some(p=>p.num===state.me.num)?1:tab!==2 && state.neighbors.length?2:null;
    return emptyList(list,['Здесь пока только ты.',
      'В блоке пока только ты.',
      'На этаже пока только ты.'][tab],
      next===1?'Посмотреть соседей по блоку':next===2?'Посмотреть соседей по этажу':'Открыть комнаты',
      ()=>next===null?showPage('explore'):selectNeighbors(next));
  }
  const query=input.value.trim().toLowerCase().replace(/ё/g,'е');
  const parsed=addressParts(query);
  const number=parsed?parsed.num+(parsed.side||''):addressQuery(query);
  const shown=query?people.filter(p=>p.name.toLowerCase().replace(/ё/g,'е').includes(query)
    || (p.username && ('@'+p.username.toLowerCase()).includes(query))
    || (number && (!parsed?.wing || parsed.wing===p.wing) && profileRoomNumber(p).includes(number))):people;
  if(!shown.length)return emptyList(list,'На твоём этаже совпадений нет.','Сбросить поиск',()=>{
    input.value='';showNeighbors(people);input.focus();
  });
  // Bound initial avatar requests on large floors. Search always covers everyone.
  let index=0;
  function more(){
    const end=Math.min(index+40,shown.length);
    for(;index<end;index++)person(shown[index],list);
    if(index===shown.length)return;
    const button=document.createElement('button');
    button.className='link';
    button.textContent='Показать ещё · '+(shown.length-index);
    button.onclick=()=>{button.remove();more();};
    list.append(button);
  }
  more();
}
function person(p,target=$('list')){
  const row=document.createElement(demo || state.tester?'div':'a'), av=avatar(p), info=document.createElement('div'), name=document.createElement('strong'), sub=document.createElement('small');
  row.className='person';
  name.dir='auto';name.textContent=p.name;
  sub.append(p.wing+' · '+profileRoomNumber(p));
  if(p.username){
    const handle=document.createElement('span');
    showHandle(handle,p.username);
    sub.append(' ',handle);
  }
  info.append(name,sub);row.append(av,info);
  if(!demo && !state.tester){
    row.href=p.username?'https://t.me/'+encodeURIComponent(p.username):'tg://user?id='+p.id;
    if(p.username&&tg) row.onclick=e=>{e.preventDefault();tg.openTelegramLink(row.href);};
    const arrow=document.createElement('span');arrow.className='arrow';arrow.setAttribute('aria-hidden','true');
    arrow.innerHTML='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="M5 19 18 6M6 6h12v12"/></svg>';
    row.append(arrow);
  }
  target.append(row);
}
$('edit').onclick=edit; $('cancel').onclick=()=>{resetCheck();dashboard();showPage(editOrigin);};
$('removeProfile').onclick=()=>{
  $('deleteError').textContent='';
  $('deletePrivacy').showModal();
};
$('deletePrivacy').addEventListener('cancel',event=>{
  if($('confirmRemoval').disabled)event.preventDefault();
});
$('confirmRemoval').onclick=async()=>{
  const cancel=$('deletePrivacy').querySelector('form button');
  cancel.disabled=$('confirmRemoval').disabled=true;
  try{
    await api('remove-profile');
    location.reload();
  }catch(err){$('deleteError').textContent=err.message;}
  finally{cancel.disabled=$('confirmRemoval').disabled=false;}
};
async function init(){
  retryStartup.hidden=true;
  $('status').textContent='Загрузка…';
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),startupTimeoutMs);
  let rendering=false;
  try{
    if(!demo)reportStartup('state_start');
    state=await api('state',{},controller.signal);
    rendering=true;
    $('removeProfile').hidden=demo || state.tester;
    $('edit').hidden=demo;
    if(state.me){
      dashboard();
      const target=new URLSearchParams(location.search).get('open');
      if(!demo && target){
        if(typeof agreements!=='undefined'||document.readyState==='complete')openNotice(target);
        else document.addEventListener('DOMContentLoaded',()=>{
          if(activePage==='directory')openNotice(target);
        },{once:true});
      }
    }else edit();
    reportStartup(demo ? 'preview_ready' : 'ui_ready');
  }catch(err){
    if(rendering){
      reportStartup('render_failed');
      showStartupError('Данные загрузились, но не удалось показать экран.');
    }else{
      reportStartup(controller.signal.aborted ? 'state_timeout' : 'state_failed');
      showStartupError(controller.signal.aborted || err instanceof TypeError
        ? 'Не удалось получить данные. Попробуй ещё раз.' : err.message);
    }
  }finally{
    clearTimeout(timer);
  }
}
document.addEventListener('visibilitychange',async()=>{
  if(demo||document.hidden)return;
  if(activePage==='profile')return refreshActivity();
  if(activePage==='map')return buildingMap.refresh();
  if(activePage!=='directory')return;
  const previous=state, request=++version;
  try{
    const fresh=await api('state');
    if(request!==version || activePage!=='directory' || state!==previous)return;
    state=fresh;
    if(state.me)dashboard();else{invalidateBrowse();edit();}
  }catch(e){if(request===version && activePage==='directory')$('status').textContent=e.message;}
});

const mediaTheme=window.matchMedia('(prefers-color-scheme: dark)');
const themeButtons=document.querySelectorAll('[data-mode]');
let themePreference=null;
try{
  const saved=localStorage.getItem('neighbors-theme');
  if(saved==='light' || saved==='dark') themePreference=saved;
}catch{}
function applyTheme(){
  const systemTheme=mediaTheme.matches?'dark':'light';
  const mode=themePreference || (['light','dark'].includes(tg?.colorScheme)?tg.colorScheme:systemTheme);
  for(const btn of themeButtons)btn.setAttribute('aria-pressed',String(btn.dataset.mode===mode));
  document.documentElement.dataset.theme=mode;
  const chrome=getComputedStyle(document.documentElement).getPropertyValue('--paper').trim();
  document.querySelector('meta[name=theme-color]').content=chrome;
  if(tg?.isVersionAtLeast?.('6.9')){tg.setHeaderColor(chrome);tg.setBackgroundColor(chrome);}
}
for(const btn of themeButtons) btn.onclick=()=>{
  themePreference=btn.dataset.mode;
  try{localStorage.setItem('neighbors-theme',themePreference);}catch{}
  applyTheme();
};
mediaTheme.addEventListener('change',applyTheme);tg?.onEvent('themeChanged',applyTheme);applyTheme();

let activePage='', wing='',floor=0,rooms=[],browseVersion=0,roomVersion=0;
let exploreScroll=0;
const telegramBack=tg?.isVersionAtLeast?.('6.1') && tg.BackButton;
function syncBackButton(){
  if(!telegramBack)return;
  const nested=activePage==='directory' && tab!==0;
  if((activePage!=='directory' && state.me) || nested || document.querySelector('dialog[open]'))telegramBack.show();
  else telegramBack.hide();
}
if(telegramBack){
  telegramBack.onClick(()=>{
    const dialog=document.querySelector('dialog[open]');
    if(dialog){
      if(dialog===capacityDialog && saveCapacity.disabled)return;
      if(dialog===$('deletePrivacy') && $('confirmRemoval').disabled)return;
      return dialog.close();
    }
    if(activePage==='bathroom')return $('bathBack').click();
    if(activePage==='market')return $('marketBack').click();
    if(activePage==='form')return $('cancel').click();
    if(activePage==='roomPage')return $('backRoom').click();
    if(activePage==='directory'){
      if($('neighborQuery').value){
        $('neighborQuery').value='';$('neighborQuery').oninput();
      }else selectNeighbors(0);
      window.scrollTo(0,0);
      return;
    }
    if(activePage==='explore' && !$('roomSearch').hidden)return $('toggleRoomSearch').click();
    if(activePage==='map' && !$('mapBlockSheet').hidden)return $('mapBlockSheet').querySelector('[data-close-sheet]').click();
    if(activePage==='map' && !$('backToRoom').hidden)return $('backToRoom').click();
    if(activePage==='agreements'){
      if($('agreements').inert)return;
      return $('agreements').querySelector('[data-action="back"],[data-action="exit"]')?.click();
    }
    showPage('directory');
  });
  for(const dialog of document.querySelectorAll('dialog')){
    new MutationObserver(syncBackButton).observe(dialog,{attributes:true,attributeFilter:['open']});
  }
}
function showModuleError(name){
  $('status').textContent='Не удалось загрузить '+name+'. Обнови приложение, чтобы попробовать снова.';
  retryStartup.hidden=false;
  retryStartup.textContent='Обновить приложение';
  retryStartup.onclick=()=>location.reload();
  window.scrollTo(0,0);
}
function showPage(page,target){
  if(page==='map' && typeof buildingMap==='undefined')return showModuleError('карту');
  $('adminPanel').hidden=!state.admin || !state.me || page!=='profile';
  const previous=activePage;activePage=page;
  syncBackButton();
  for(const id of ['form','directory','profile','explore','map','roomPage','agreements','bathroom','market']) $(id).hidden=id!==page;
  $('pages').hidden=page==='form' || page==='market';
  document.body.classList.toggle('hasBottomNav',!$('pages').hidden);
  if(previous!==page){
    $('joined').hidden=true;
    if(previous==='explore'){
      browseVersion++;
      if(page!=='roomPage')closeRoomSearch();
    }
    if(previous==='roomPage')roomVersion++;
    if(previous==='map')buildingMap.leave();
    if(previous==='bathroom')bathroom.leave();
    if(previous==='agreements' && typeof agreements!=='undefined')agreements.keepDraft();
    window.scrollTo(0,0);
  }
  document.querySelector('.hero').hidden=!['form','directory'].includes(page);
  for(const button of $('pages').children){
    const current=button.dataset.page===(page==='roomPage'?'explore':['agreements','bathroom','market'].includes(page)?'directory':page);
    if(current)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
  }
  if(previous && page!==previous)reveal($(page),previous==='roomPage'?-1:1);
  updateOverflow();
  if(page==='profile'){renderProfile();refreshActivity();}
  if(page==='map'){
    $('backToRoom').hidden=previous!=='roomPage' || !target;
    buildingMap.open(target);
  }
  if(page==='explore'){
    if(previous==='roomPage')window.scrollTo(0,exploreScroll);
    else {
      if(target?.wing){
        closeRoomSearch();
        $('occupiedOnly').checked=false;
      }
      loadWing(target?.wing||wing||state.me.wing);
    }
  }
}
for(const button of $('pages').children)button.onclick=()=>{
  if(button.dataset.page===activePage){
    if(activePage==='map'){
      $('backToRoom').hidden=true;
      buildingMap.open();
    }
    if(activePage==='directory' && tab!==0)selectNeighbors(0);
    if(activePage==='explore' && !$('roomSearch').hidden)$('toggleRoomSearch').click();
    window.scrollTo(0,0);
    return;
  }
  showPage(button.dataset.page);
};
$('seeNeighbors').onclick=()=>showPage('directory');
$('homeMap').onclick=()=>showPage('map',state.me);
function ownOccupancy(m){
  return (state.tester?0:1)+state.neighbors.filter(p=>p.wing===m.wing && p.num===m.num && (m.single || p.side===m.side)).length;
}
function updateOverflow(){
  const m=state.me;
  const occupied=m?ownOccupancy(m):0;
  $('overfull').hidden=demo || state.tester || !m || occupied<=m.capacity || !['directory','profile'].includes(activePage);
  if($('overfull').hidden)return;
  const residents={one:'жилец',few:'жильца',many:'жильцов'}[new Intl.PluralRules('ru').select(occupied)];
  $('overflowCount').textContent=occupied+' '+residents+' на '+m.capacity+' места';
}
$('move').onclick=edit;
const capacityDialog=$('capacityDialog'), resizeForm=$('resizeForm');
const saveCapacity=$('saveCapacity'), cancelResize=$('cancelResize');
options('capacityOptions','capacity',[2,3,4],true);
function openCapacityDialog(){
  const m=state.me;
  if(demo || state.tester || !m)return;
  $('capacityAddress').textContent='Корпус '+m.wing+' · Комната '+profileRoomNumber(m);
  $('capacityError').textContent='';
  resizeForm.elements.capacity.value=String(m.capacity);
  capacityDialog.showModal();
  resizeForm.querySelector('input:checked')?.focus();
}
for(const button of document.querySelectorAll('[data-resize]'))button.onclick=openCapacityDialog;
cancelResize.onclick=()=>capacityDialog.close();
capacityDialog.addEventListener('cancel',event=>{
  if(saveCapacity.disabled)event.preventDefault();
});
resizeForm.onsubmit=async event=>{
  event.preventDefault();
  if(saveCapacity.disabled)return;
  const {wing:roomWing,num,side}=state.me;
  const capacity=Number(resizeForm.elements.capacity.value);
  const choices=$('capacityOptions').closest('fieldset');
  saveCapacity.disabled=cancelResize.disabled=choices.disabled=true;
  $('capacityError').textContent='';
  try{
    state=await api('resize',{wing:roomWing,num,side,capacity});
    const cachedRoom=wing===roomWing && rooms.find(room=>room.num===num && (!room.side || room.side===side));
    if(cachedRoom){
      cachedRoom.capacity=state.me.capacity;
      renderRooms();
      if(activePage==='roomPage')renderRoomMeta(roomWing,cachedRoom);
    }
    capacityDialog.close();
    dashboard();
    if(activePage==='profile')renderProfile();
  }catch(error){
    $('capacityError').textContent=error.message;
  }finally{
    saveCapacity.disabled=cancelResize.disabled=choices.disabled=false;
  }
};
for(const panel of [$('birthdayPanel'),$('activityPanel')]){
  panel.addEventListener('toggle',()=>{
    if(panel.open && activePage==='profile' && panel.getBoundingClientRect().bottom>$('pages').getBoundingClientRect().top){
      panel.scrollIntoView({block:'start'});
    }
  });
}
function birthdayPreview(){
  const m=state.me;
  if(!m)return;
  $('leapHint').hidden=$('birthdayDate').value!=='29.02';
  const tag=$('birthdayTag').checked && m.username?' @'+m.username:'';
  const room=$('birthdayRoom').checked?' — '+m.wing+' · '+profileRoomNumber(m):'';
  const photo=$('birthdayPhoto').checked;
  $('birthdayPreview').textContent=m.name+tag+room+(photo?'\nНа шарике будет фото, если оно доступно боту.':'\nНа шарике будет первая буква имени.');
  $('birthdayAll').textContent=photo && room && (tag || !m.username)?'Снять всё':'Выбрать всё';
}
$('birthdayAll').onclick=()=>{
  const all=$('birthdayPhoto').checked && $('birthdayRoom').checked && (!state.me.username || $('birthdayTag').checked);
  $('birthdayPhoto').checked=$('birthdayRoom').checked=!all;
  $('birthdayTag').checked=!all && !!state.me.username;
  birthdayPreview();
};
function showBirthday(){
  const value=state.birthday || '';
  const m=state.me;
  const unconfirmed=value && !state.birthdaySource;
  $('birthdayPanel').hidden=demo || state.tester;
  $('birthdayCurrent').textContent=value;
  $('birthdaySummary').textContent=unconfirmed?'Подтверди дату':!value?'Поздравления выключены':
    state.sharePhoto?'Во «Флудилке» с аватаркой':
    state.shareTag || state.shareRoom?'Во «Флудилке» без фото':'Во «Флудилке» только имя';
  $('birthdaySource').textContent=unconfirmed?'Источник даты неизвестен. Проверь и сохрани её, чтобы получать поздравления.':
    state.birthdaySource==='telegram'?'Дата из профиля Telegram':state.birthdaySource==='sheet'?'Дата из таблицы соседей':'';
  if(state.sharePhoto && ['telegram','sheet'].includes(state.birthdaySource)){
    $('birthdaySource').textContent+='. Аватарка включена по умолчанию. Чтобы убрать её, сними галочку и сохрани изменения.';
  }
  $('birthdaySource').hidden=!$('birthdaySource').textContent;
  $('birthdayDate').value=value;
  $('birthdayDelete').hidden=!value;
  $('birthdayRoom').checked=!!state.shareRoom;
  $('birthdayTag').checked=!!state.shareTag;
  $('birthdayPhoto').checked=!!state.sharePhoto;
  $('birthdayTag').closest('label').hidden=!m.username;
  $('birthdayHandle').textContent=m.username?'@'+m.username:'';
  $('birthdayAddress').textContent='Комната '+m.wing+' · '+profileRoomNumber(m);
  $('birthdayStatus').textContent='';
  $('birthdayForm').querySelector('.primary').textContent=unconfirmed?'Подтвердить дату':value?'Сохранить изменения':'Включить поздравления';
  birthdayPreview();
}
$('birthdayForm').oninput=birthdayPreview;
$('birthdayDate').oninput=e=>{
  const field=e.target;
  const digits=field.value.replace(/\D/g,'').slice(0,4);
  if(digits.length>2)field.value=digits.slice(0,2)+'.'+digits.slice(2);
};
async function saveBirthday(birthday){
  const buttons=$('birthdayForm').querySelectorAll('button,input');
  if($('birthdayDate').disabled)return;
  const m=state.me;
  buttons.forEach(b=>b.disabled=true);
  try{
    const result=await api('birthday',{birthday,shareRoom:$('birthdayRoom').checked,
      shareTag:$('birthdayTag').checked,sharePhoto:$('birthdayPhoto').checked,address:[m.wing,m.num,m.side]});
    if(m!==state.me)return;
    Object.assign(state,result);
    showBirthday();
    $('birthdayStatus').textContent=birthday?'Сохранено.':'Поздравления отключены.';
  }catch(error){$('birthdayStatus').textContent=error.message;}
  finally{buttons.forEach(b=>b.disabled=false);}
}
$('birthdayForm').onsubmit=e=>{e.preventDefault();saveBirthday($('birthdayDate').value.trim());};
$('birthdayDelete').onclick=()=>saveBirthday('');
let openingNotice=false;
async function openNotice(target){
  if(!state.me || state.tester)return;
  if(target==='neighbors'){
    if(openingNotice)return;
    const origin=activePage, prior=state;
    openingNotice=true;
    $('activityError').textContent='';
    try{
      const fresh=await api('state');
      if(origin!==activePage || prior!==state)return;
      if(!fresh.me){state=fresh;edit();return;}
      if(!Array.isArray(fresh.neighbors))throw Error('Не удалось обновить соседей.');
      state=fresh;
      invalidateBrowse();
      tab=state.me.single?0:1;
      $('neighborQuery').value='';
      showPage('directory');
      dashboard();
      const token=state.activity?.neighbor?.unread;
      if(token)await changeActivity({kind:'neighbor',read:token});
    }catch(error){
      if(origin!==activePage)return;
      const status=origin==='profile'?$('activityError'):$('status');
      const retry=document.createElement('button');
      retry.className='link';retry.textContent='Повторить';
      retry.onclick=()=>{status.replaceChildren();openNotice(target);};
      status.replaceChildren(error.message+' ',retry);
    }finally{openingNotice=false;}
  }else if(target==='birthday'){
    showPage('profile');
    $('birthdayPanel').open=true;
  }else if(target==='agreements'){
    $('agreementEntry').click();
  }else if(target==='block'||target==='room'){
    if(typeof agreements==='undefined')return showModuleError('договорённости');
    agreements.open(state.me.single?'room':target);
  }
}
function renderActivity(){
  const panel=$('activityPanel');
  panel.hidden=demo || !!state.tester;
  const badge=document.querySelector('[data-page="profile"]');
  badge.classList.remove('unread');
  if(panel.hidden)return;
  for(const kind of ['neighbor','agreement','telegram']){
    const input=$(kind+'Alert');
    input.checked=state.activity?.[kind]?.enabled??true;
    input.onchange=()=>changeActivity({kind,enabled:input.checked});
  }
  const alertsEnabled=$('neighborAlert').checked || $('agreementAlert').checked;
  $('alertSummary').textContent=!alertsEnabled?'Выключены':
    $('telegramAlert').checked?'В приложении и Telegram':'Только в приложении';
  const events=$('events');
  events.replaceChildren();
  const items=Object.entries(state.activity||{}).filter(([,item])=>item.unread)
    .sort((a,b)=>(b[1].created||0)-(a[1].created||0));
  for(const [kind,item] of items){
    const row=document.createElement('div'), open=document.createElement('button');
    const title=document.createElement('strong'), link=document.createElement('span');
    const read=document.createElement('button');
    const neighbor=kind==='neighbor';
    row.className='notice'+(item.event==='ready'?' agReady':'');
    title.textContent=item.title || (neighbor?'В блоке появился сосед':'Новое предложение');
    link.textContent=(item.label||'Открыть')+' →';
    open.append(title,link);
    open.onclick=()=>openNotice(neighbor?'neighbors':kind==='block'?'block':'room');
    read.className='noticeRead';
    read.setAttribute('aria-label','Отметить прочитанным. '+title.textContent);
    read.innerHTML='<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m5 12 4 4 10-10"/></svg>';
    read.onclick=()=>changeActivity({kind,read:item.unread});
    row.append(open,read);
    events.append(row);
  }
  badge.classList.toggle('unread',items.length>0);
  $('activityCount').textContent=items.length||'';
  $('noActivity').hidden=!!items.length;
}
let activityVersion=0;
async function refreshActivity(){
  if(demo || state.tester || $('activityPanel').inert)return;
  const request=++activityVersion,current=state;
  try{
    const result=await api('activity');
    if(request!==activityVersion || state!==current)return;
    if(JSON.stringify(state.activity)!==JSON.stringify(result)){
      state.activity=result;
      renderActivity();
    }
  }catch{ /* Keep the last known preferences when offline. */ }
}
async function changeActivity(change){
  const request=++activityVersion,current=state;
  $('activityPanel').inert=true;
  $('activityError').textContent='';
  try{
    const result=await api('activity',change);
    if(current===state && request===activityVersion)state.activity=result;
  }catch(error){if(request===activityVersion)$('activityError').textContent=error.message;}
  finally{if(request===activityVersion){$('activityPanel').inert=false;renderActivity();}}
}
function renderProfile(){
  renderActivity();
  showBirthday();
  const m=state.me;
  $('profileResize').hidden=demo || state.tester;
  $('edit').hidden=demo || state.tester;
  $('removeProfile').hidden=demo || state.tester;
  $('myName').dir='auto';$('myName').textContent=m.name;
  showHandle($('myHandle'),m.username);
  $('portrait').textContent=initialsOf(m.name);
  if(m.photo?.startsWith('https://')){
    const image=new Image();image.alt='';image.onload=()=>$('portrait').replaceChildren(image);image.src=m.photo;
  }
  $('myWing').textContent=m.wing;$('myFloor').textContent=Math.floor(m.num/100);$('myRoom').textContent=profileRoomNumber(m);
  $('occupancy').textContent='Занято '+occupancyRatio(ownOccupancy(m),m.capacity);
}
function chips(container,values,current,choose){
  container.replaceChildren();
  for(const v of values){
    const btn=document.createElement('button');btn.textContent=v;
    btn.setAttribute('aria-pressed',String(v===current));btn.onclick=()=>choose(v);container.append(btn);
  }
}
let searchTimer, searchRequest;
function searchDirectory(){
  clearTimeout(searchTimer);
  searchRequest?.abort();
  const query=$('roomQuery').value.trim();
  const address=addressParts(query);
  const byName=!!query && !address && !/^\d+[ab]?$/.test(addressQuery(query)) && !state.tester;
  $('roomResults').hidden=byName;
  $('peopleResults').hidden=!byName;
  $('foundPeople').replaceChildren();
  if(address?.wing && address.wing!==wing)return loadWing(address.wing);
  if(!byName)return renderRooms();
  if(query.replace(/^@/,'').trim().length<2){
    $('foundNote').textContent='Введи хотя бы два символа.';
    return;
  }
  $('foundNote').textContent='Ищем во всех корпусах…';
  const request=searchRequest=new AbortController();
  searchTimer=setTimeout(async()=>{
    try{
      const {people,more}=await api('find-people',{query},request.signal);
      if(request.signal.aborted)return;
      $('foundNote').textContent=more?'Первые 20 совпадений · уточни запрос':
        people.length?'Все корпуса · найдено '+people.length:'Никого не нашли. Проверь имя или @username.';
      for(const p of people)person(p,$('foundPeople'));
    }catch(error){if(!request.signal.aborted)$('foundNote').textContent=error.message;}
  },250);
}
function closeRoomSearch(){
  clearTimeout(searchTimer);
  searchRequest?.abort();
  $('foundPeople').replaceChildren();
  $('roomResults').hidden=false;
  $('peopleResults').hidden=true;
  $('roomQuery').value='';
  $('roomSearch').hidden=true;
  $('toggleRoomSearch').setAttribute('aria-expanded','false');
  $('toggleRoomSearch').querySelector('span').textContent='Поиск';
}
$('toggleRoomSearch').onclick=()=>{
  if(!$('roomSearch').hidden){
    closeRoomSearch();
    renderRooms();
    return;
  }
  $('roomQuery').placeholder=state.tester?'Номер блока или комнаты':'Комната, имя или @username';
  $('roomSearch').hidden=false;
  $('toggleRoomSearch').setAttribute('aria-expanded','true');
  $('toggleRoomSearch').querySelector('span').textContent='Закрыть';
  $('roomQuery').focus();
};
$('roomQuery').oninput=searchDirectory;
async function loadWing(value){
  const version=++browseVersion;wing=value;rooms=[]; $('totals').hidden=true; $('occupancyNote').hidden=true;
  chips($('browseWing'),['A','B','C','D','E'],wing,loadWing);
  $('browseFloor').replaceChildren();$('roomList').replaceChildren();$('browseNote').textContent='Загрузка…';
  $('retryBrowse').hidden=true;
  $('floorFilter').hidden=true;
  $('roomFilter').hidden=true;
  try{
    const result=await browseBuilding(wing);if(version!==browseVersion)return;
    rooms=result;
    const floors=[...new Set(rooms.map(r=>Math.floor(r.num/100)))];
    if(!floors.includes(floor))floor=floors.includes(Math.floor(state.me.num/100))?Math.floor(state.me.num/100):floors[0];
    $('browseNote').textContent=rooms.length?'':'В корпусе пока нет зарегистрированных комнат.';
    if($('peopleResults').hidden)renderRooms();
  }catch(e){
    if(version!==browseVersion)return;
    $('browseNote').textContent=e.message;
    $('retryBrowse').hidden=false;
  }
}
$('retryBrowse').onclick=()=>loadWing(wing);
$('occupiedOnly').onchange=renderRooms;
const minimumRoomCapacity=2;
function occupancyRatio(occupied,capacity,estimated=capacity==null){
  return occupied+'/'+(capacity??minimumRoomCapacity)+(estimated?'+':'');
}
function totalOccupancy(items){
  const occupied=items.reduce((sum,room)=>sum+room.occupied,0);
  const capacity=items.reduce((sum,room)=>sum+(room.capacity??minimumRoomCapacity),0);
  return occupancyRatio(occupied,capacity,items.some(room=>room.capacity==null));
}
function displayTotal(prefix,label,items){
  $(prefix+'Label').textContent=label;
  $(prefix+'Count').textContent=items.reduce((sum,room)=>sum+room.occupied,0);
}
function renderRooms(){
  $('roomList').replaceChildren();
  if(!rooms.length)return;
  const value=$('roomQuery').value, parts=addressParts(value);
  const query=parts?parts.num+(parts.side||''):addressQuery(value);
  $('floorFilter').hidden=$('totals').hidden=$('occupancyNote').hidden=!!query;
  const floorRooms=rooms.filter(room=>query?String(room.num+room.side).startsWith(query):Math.floor(room.num/100)===floor);
  if(!query){
    chips($('browseFloor'),[...new Set(rooms.map(r=>Math.floor(r.num/100)))],floor,f=>{floor=f;renderRooms();reveal($('roomList'));});
    displayTotal('wing','Корпус '+wing,rooms);
    displayTotal('floor','Этаж '+floor,floorRooms);
    $('estimateNote').hidden=!rooms.some(r=>r.capacity==null);
  }
  $('roomFilter').hidden=false;
  if(!floorRooms.length){
    return emptyList($('roomList'),'В списке корпуса '+wing+' такой комнаты нет.','Сбросить поиск',()=>{
      $('roomQuery').value='';renderRooms();$('roomQuery').focus();
    });
  }
  const blocks=new Map(), occupiedOnly=$('occupiedOnly').checked;
  for(const room of floorRooms){
    if(!blocks.has(room.num))blocks.set(room.num,[]);
    blocks.get(room.num).push(room);
  }
  if(occupiedOnly && !floorRooms.some(room=>room.occupied)){
    return emptyList($('roomList'),query?'В найденных комнатах пока нет жильцов.':'На этом этаже пока никто не зарегистрировался.',
      'Снять фильтр',()=>{$('occupiedOnly').checked=false;renderRooms();});
  }
  for(const [number,blockRooms] of blocks){
    if(occupiedOnly && !blockRooms.some(room=>room.occupied))continue;
    const group=document.createElement('section'), heading=document.createElement('h3');
    heading.className='blockHeading';
    heading.append('Блок '+number+' ');
    const blockCount=document.createElement('span');
    blockCount.className='blockCount';
    blockCount.textContent=totalOccupancy(blockRooms);
    heading.append(blockCount);
    if(blockRooms[0].side)group.append(heading);
    for(const room of blockRooms){
      if(occupiedOnly && !room.occupied)continue;
      const card=document.createElement('button'), title=document.createElement('strong'), count=document.createElement('span');
      card.className='roomCard';title.textContent='Комната '+room.num+room.side;count.textContent=occupancyRatio(room.occupied,room.capacity);
      card.append(title);
      if(room.preview?.length)card.append(avatarStack(room.preview));
      const arrow=document.createElement('span');
      arrow.className='chevron';
      arrow.setAttribute('aria-hidden','true');
      card.append(count,arrow);card.onclick=()=>openRoom(room);group.append(card);
    }
    $('roomList').append(group);
  }
}
function renderRoomMeta(roomWing,room){
  $('roomMeta').textContent='Корпус '+roomWing+' · Этаж '+Math.floor(room.num/100)+' · Занято '+occupancyRatio(room.occupied,room.capacity);
}
async function openRoom(room){
  const version=++roomVersion;
  if(activePage==='explore')exploreScroll=window.scrollY;
  showPage('roomPage');window.scrollTo(0,0);$('roomTitle').textContent='Комната '+room.num+room.side;
  const list=$('roomPeople');list.textContent='Загрузка…';
  const address={wing,num:room.num,side:room.side};
  $('roomOnMap').hidden=typeof buildingMap==='undefined'||!buildingMap.hasRoom(address);
  $('roomOnMap').onclick=()=>{
    $('backToRoom').textContent='← К комнате '+address.wing+' · '+room.num+room.side;
    $('backToRoom').onclick=()=>openRoom(room);
    showPage('map',address);
  };
  const m=state.me;
  $('roomResize').hidden=demo || state.tester || m.wing!==wing || m.num!==room.num || (room.side && m.side!==room.side);
  renderRoomMeta(address.wing,room);
  try{
    let {people}=await api('residents',address);
    if(version!==roomVersion)return;
    const status=document.createElement('p');
    status.setAttribute('role','status');
    function renderResidents(){
      list.replaceChildren();
      if(!people.length)list.textContent='Пока никто не зарегистрировался.';
      for(const resident of people){
        person(resident,list);
        if(state.admin)list.append(evictButton(resident,status,()=>{
          people=people.filter(p=>p.id!==resident.id);
          room.occupied=people.length;
          room.preview=people.slice(0,3);
          if(rooms.includes(room))renderRooms();
          if(version===roomVersion)renderResidents();
        }));
      }
      list.append(status);
      const preview=people.slice(0,3);
      if(room.occupied!==people.length || preview.some((p,i)=>room.preview?.[i]?.id!==p.id)){
        room.occupied=people.length;
        room.preview=preview;
        renderRooms();
      }
      renderRoomMeta(address.wing,room);
    }
    renderResidents();
  }catch(e){
    if(version!==roomVersion)return;
    list.textContent=e.message;
    const retry=document.createElement('button');
    retry.className='link';
    retry.textContent='Повторить загрузку';
    retry.onclick=()=>openRoom(room);
    list.append(document.createElement('br'),retry);
  }
}
$('backRoom').onclick=()=>showPage('explore');
let adminPeople=[], adminConflicts=[], adminTab=null, adminLoading=false;
let statsModule;
async function openAdminStats(){
  const section=$('adminStats');
  if(!state.admin || demo || !state.me)return;
  try{
    if(!statsModule){
      const style=document.createElement('link');
      style.rel='stylesheet';style.href=section.dataset.style;
      const loaded=new Promise((resolve,reject)=>{
        style.onload=resolve;
        style.onerror=()=>{style.remove();reject();};
      });
      document.head.append(style);
      statsModule=Promise.all([import(section.dataset.script),loaded]);
    }
    const [stats]=await statsModule;
    if(adminTab==='stats' && $('adminPanel').open)stats.open();
  }catch{
    statsModule=null;
    $('statsTime').textContent='Не удалось загрузить статистику.';
    $('statsRefresh').onclick=openAdminStats;
  }
}
function showAdminTab(tab){
  adminTab=tab;
  for(const [name,button,section] of [
    ['stats',$('adminStatsTab'),$('adminStats')],
    ['conflicts',$('adminConflictsTab'),$('capacityConflicts')],
    ['residents',$('adminResidentsTab'),$('adminResidents')]
  ]){
    const selected=tab===name;
    button.classList.toggle('active',selected);
    button.setAttribute('aria-pressed',String(selected));
    section.hidden=!selected;
  }
  if(tab==='stats')openAdminStats();
  if(tab==='residents')renderAdmin();
}
function updateAdminCounts(){
  for(const [tab,label,total] of [
    [$('adminResidentsTab'),'Жильцы',adminPeople.length],
    [$('adminConflictsTab'),'Расхождения',adminConflicts.length]
  ]){
    const count=document.createElement('span');
    count.className='countBadge';
    count.textContent=total;
    tab.replaceChildren(label+' ',count);
  }
}
$('adminConflictsTab').onclick=()=>showAdminTab('conflicts');
$('adminResidentsTab').onclick=()=>showAdminTab('residents');
$('adminStatsTab').onclick=()=>showAdminTab('stats');
function confirmAdmin(title,target,text,action,danger=false){
  const dialog=$('adminConfirm');
  if(dialog.open)return false;
  $('adminConfirmTitle').textContent=title;
  $('adminConfirmTarget').textContent=target;
  $('adminConfirmText').textContent=text;
  $('adminConfirmAction').textContent=action;
  $('adminConfirmAction').classList.toggle('danger',danger);
  dialog.returnValue='';
  dialog.showModal();
  return new Promise(resolve=>{
    dialog.addEventListener('close',()=>resolve(dialog.returnValue==='confirm'),{once:true});
  });
}
function evictButton(resident,status,onEvicted){
  const button=document.createElement('button');
  button.type='button';
  button.className='removeResident';
  button.title='Снять регистрацию';
  button.setAttribute('aria-label',button.title+' · '+resident.name);
  button.innerHTML='<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="9" cy="7" r="4"/><path d="M2 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1m0-11h6"/></svg>';
  if(onEvicted)button.append(button.title);
  button.onclick=async()=>{
    const {id,wing,num,side}=resident;
    const room=wing+' · '+profileRoomNumber(resident);
    if(!await confirmAdmin('Снять регистрацию?',resident.name+' · '+room+' · ID '+id,
      'Профиль и дата рождения удалятся. Голоса по договорённостям в комнате и блоке сбросятся.','Снять',true))return;
    button.disabled=true;
    try{
      await api('evict',{id,wing,num,side});
      adminPeople=adminPeople.filter(person=>person.id!==id);
      renderAdmin();
      const conflict=adminConflicts.find(group=>group.wing===wing && group.side===side && group.occupied?.[num]>0);
      if(conflict){
        conflict.occupied[num]--;
        renderConflicts();
      }
      onEvicted?.();
      status.textContent=resident.name+' больше не в комнате '+room+'.';
      state=await api('state');
      if(state.me){dashboard();if(activePage==='profile')renderProfile();}else edit();
    }catch(error){status.textContent=error.message;button.disabled=false;}
  };
  return button;
}
function renderAdmin(limit=40){
  const list=$('adminList'), query=$('adminSearch').value.trim().toLowerCase();
  list.replaceChildren();
  updateAdminCounts();
  for(const resident of adminPeople){
    const room=profileRoomNumber(resident);
    const searchText=[resident.name,resident.id,resident.wing+room,resident.wing+' '+room].join(' ').toLowerCase();
    if(!searchText.includes(query) && !addressQuery(resident.wing+room).includes(addressQuery(query)))continue;
    if(list.childElementCount===limit){
      const more=document.createElement('button');
      more.className='link';more.type='button';more.textContent='Показать ещё';
      more.onclick=()=>renderAdmin(limit+40);
      list.append(more);
      break;
    }
    const row=document.createElement('div'), info=document.createElement('div');
    const name=document.createElement('strong'), address=document.createElement('small');
    row.className='adminResident';
    name.dir='auto';name.textContent=resident.name;
    address.textContent=resident.wing+' · '+room+' · ID '+resident.id;
    info.append(name,address);
    row.append(avatar(resident),info,evictButton(resident,$('adminStatus')));list.append(row);
  }
  if(!list.childElementCount){
    const empty=document.createElement('p');
    empty.className='empty';
    empty.textContent=query?'Жильцов не найдено.':'Зарегистрированных жильцов пока нет.';
    list.append(empty);
  }
}
function renderConflicts(){
  const list=$('conflictList');
  list.replaceChildren();
  updateAdminCounts();
  $('conflictsHint').hidden=!adminConflicts.length;
  if(!adminConflicts.length){
    const empty=document.createElement('p');
    empty.className='empty';
    empty.textContent='Все расхождения разобраны.';
    list.append(empty);
    return;
  }
  for(const group of adminConflicts){
    const {wing,num,side,reports,occupied}=group;
    const row=document.createElement('fieldset'), label=document.createElement('legend');
    row.className='adminConflict';
    const block=String(num%100).padStart(2,'0');
    label.textContent='Корпус '+wing+' · блок '+block+' · комната '+side;
    const values=document.createElement('dl');
    values.className='adminReports';
    for(const report of reports){
      const cell=document.createElement('div');
      const room=document.createElement('dt'), size=document.createElement('dd');
      room.textContent=report.num+side;
      size.textContent=occupancyRatio(occupied[report.num],report.capacity);
      cell.append(room,size);
      values.append(cell);
    }
    const actions=document.createElement('div'), message=document.createElement('p');
    actions.className='adminCapacityActions';
    message.className='adminFeedback';
    message.setAttribute('role','status');
    row.append(label,values,actions,message);
    for(const capacity of [2,3,4]){
      const button=document.createElement('button');
      button.type='button';
      button.textContent=capacity+' места';
      button.onclick=async()=>{
        const addresses=reports.map(r=>r.num+side).join(', ');
        if(!await confirmAdmin('Изменить вместимость?','Корпус '+wing+' · '+addresses,
          'В каждой из этих комнат станет по '+capacity+' места.','Сохранить'))return;
        row.disabled=true;
        message.textContent='Сохраняем…';
        try{
          const result=await api('resolve-capacity',{wing,num,side,reports,capacity});
          adminConflicts=result.conflicts;
          renderConflicts();
          $('adminStatus').textContent='Вместимость синхронизирована.';
          state=await api('state');
          if(state.me){dashboard();if(activePage==='profile')renderProfile();}
          else edit();
        }catch(error){
          row.disabled=false;
          (row.isConnected?message:$('adminStatus')).textContent=error.message;
        }
      };
      actions.append(button);
    }
    list.append(row);
  }
}
$('adminSearch').oninput=()=>renderAdmin();
async function loadAdmin(){
  if(adminLoading)return;
  adminLoading=true;
  $('adminSections').hidden=true;
  $('adminRetry').hidden=true;
  $('adminStatus').textContent='Загрузка…';
  try{
    const result=await api('admin-list');
    $('approvalSection').hidden=!result.approvals;
    adminPeople=result.people;
    adminConflicts=result.conflicts;
    renderConflicts();
    showAdminTab(adminTab || (adminConflicts.length?'conflicts':'stats'));
    $('adminStatus').textContent='';
    $('adminSections').hidden=false;
    if(activePage==='profile' && $('adminPanel').open)$('adminPanel').scrollIntoView({block:'start'});
  }catch(error){
    $('adminStatus').textContent=error.message;
    $('adminRetry').hidden=false;
  }finally{adminLoading=false;}
}
$('approvalForm').onsubmit=async event=>{
  event.preventDefault();
  const id=Number($('approvalId').value), parts=addressParts($('approvalAddress').value);
  const msg=$('approvalStatus');
  if(!Number.isSafeInteger(id) || id<=0 || !parts?.wing ||
      (!parts.side && !usesUnletteredAddress(parts.wing,parts.num))){
    msg.textContent='Укажи Telegram ID и полный адрес, например A · 302a.';
    return;
  }
  const form=$('approvalForm'), revoke=event.submitter?.value==='revoke';
  if(form.inert)return;
  const address={wing:parts.wing,num:Number(parts.num),side:parts.side||'a'};
  if(!await confirmAdmin(revoke?'Отозвать доступ?':'Разрешить регистрацию?',
    'ID '+id+' · '+address.wing+' · '+profileRoomNumber(address),
    revoke?'Зарегистрироваться по этому разрешению больше не получится.':'Доступ действует один раз в течение суток и заменит прежнее разрешение.',
    revoke?'Отозвать':'Разрешить',revoke))return;
  form.inert=true;
  try{
    await api('approve-room',{id,...address,revoke});
    msg.textContent=revoke?'Разрешение отозвано.':'Регистрация для ID '+id+' разрешена на 24 часа.';
    $('approvalForm').reset();
  }catch(e){msg.textContent=e.message;}
  finally{form.inert=false;}
};
$('adminRetry').onclick=loadAdmin;
$('adminPanel').ontoggle=()=>{
  if($('adminPanel').open)loadAdmin();
};
clearTimeout(scriptLoadTimer);
const launchParams=window.Telegram?.WebView?.initParams;
if(!webApp){
  reportStartup('sdk_missing');
  showStartupError('Не удалось загрузить скрипт Telegram. Попробуй открыть ещё раз.');
}else if(!tg && (launchParams?.tgWebAppVersion || launchParams?.tgWebAppPlatform || window.TelegramWebviewProxy || window.external?.notify)){
  reportStartup('init_data_missing');
  showStartupError('Telegram не передал данные входа. Закрой приложение и открой его кнопкой в чате с ботом.');
  retryStartup.hidden=true;
}else{
  retryStartup.onclick=init;
  init();
  // The directory can already be visible while the deferred map script is loading.
  document.addEventListener('DOMContentLoaded',()=>{
    if(state.me && typeof buildingMap!=='undefined')$('homeMap').hidden=!buildingMap.hasRoom(state.me);
  },{once:true});
}
