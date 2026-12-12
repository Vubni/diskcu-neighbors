const $ = id => document.getElementById(id);
const webApp = window.Telegram?.WebApp;
const tg = webApp?.initData ? webApp : null;
webApp?.ready();
tg?.expand();
const demo = !tg;
let state = {me:null,neighbors:[]}, checked = false, version = 0, tab = 0;
let selectedBlock=null, selectedSide=null;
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
function changeNeighbors(direction=1){dashboard();reveal($('list'),direction);}
const neighborScroll = [];
function openNeighbor(open){
  neighborScroll.push(window.scrollY);
  open();
  changeNeighbors();
  $('list').scrollIntoView({block:'start'});
}
const form = $('form');
function options(id, name, values) {
  for (const [i,value] of values.entries()) {
    const label = document.createElement('label'), radio = document.createElement('input'), span = document.createElement('span');
    Object.assign(radio,{type:'radio',name,value,checked:i===0});
    span.textContent=value; label.append(radio,span); $(id).append(label);
  }
}
options('wings','wing',['A','B','C','D','E']); options('sides','side',['a','b']);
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
  const residents=samplePeople.filter(p=>p.wing===data.wing);
  if(route==='residents')return {people:residents.filter(p=>p.num===data.num && (!data.side || p.side===data.side))};
  if(route==='browse'){
    const rooms=new Map();
    for(const person of residents){
      const {num,side}=person, key=num+side;
      for(const linked of linkedRoomNumbers(num)){
        if(!rooms.has(linked+side))rooms.set(linked+side,{num:linked,side,capacity:3,occupied:0,preview:[]});
      }
      const room=rooms.get(key);
      room.occupied++;
      room.preview.push(person);
    }
    for(const room of buildingMap.catalog(data.wing)){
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
async function api(route, data={}, signal) {
  if(demo)return preview(route,data);
  const headers = {'Content-Type':'application/json','Authorization':'tma '+tg.initData};
  if(route==='state' && signal)headers['X-Launch-Id']=launchId;
  const response = await fetch('/api/'+route,{method:'POST',headers,body:JSON.stringify(data),signal});
  const result = await response.json();
  if (!response.ok) throw Error(result.error||'Не удалось загрузить данные.');
  return result;
}
function usesUnletteredAddress(wing,num){
  return (wing==='D' || (wing==='A' && Math.floor(num/100)===1)) && buildingMap.isSingleRoom(wing,num);
}
function resetCheck() {
  version++; checked=false; $('capacityRow').hidden=true; $('capacity').required=false; $('capacity').value='';
  $('sides').closest('fieldset').hidden=usesUnletteredAddress(form.elements.wing.value,$('num').value);
  $('submit').firstChild.textContent='Продолжить '; $('status').textContent=demo?'Режим просмотра · Жильцы вымышлены. Указать свою комнату можно в Telegram.':'';
  if(!state.me && state.removedRoom){
    const {wing,num,side}=state.removedRoom;
    $('status').textContent='Мы обновили список комнат. Регистрация по адресу '+wing+' · '+num+side+
      ' снята. Выбери свою комнату, чтобы снова видеть соседей.';
  }
}
function edit() {
  if(demo)return;
  showPage('form'); form.hidden=false; $('directory').hidden=true; $('cancel').hidden=!state.me;
  const room=state.me;
  if(room){form.elements.wing.value=room.wing;form.elements.side.value=room.side;$('num').value=room.num;}
  resetCheck();
  $('privacyConsent').required=!state.me;
  $('privacyConsentRow').hidden=!!state.me;
  $('privacyConsent').checked=false;
}
form.oninput=e=>{if(e.target!==$('capacity')) resetCheck();};
form.onsubmit=async e=>{
  e.preventDefault(); const current=version, data={wing:form.elements.wing.value,side:form.elements.side.value,num:$('num').value};
  if(usesUnletteredAddress(data.wing,data.num)){
    data.side=state.me?.wing===data.wing&&state.me.num===Number(data.num)?state.me.side:'a';
  }
  if($('privacyConsent').checked)data.consent='2026-12-11';
  $('submit').disabled=true;
  try {
    if(!checked){
      const room=await api('lookup',data); if(current!==version)return;
      if(room.capacity===null){checked=true; $('capacityRow').hidden=false; $('capacity').required=true; $('capacity').focus(); $('submit').firstChild.textContent='Заселиться ';return;}
    }
    const result=await api('join',{...data,capacity:Number($('capacity').value)});
    state=result; tab=0; selectedBlock=null; selectedSide=null; neighborScroll.length=0; dashboard(); showPage('profile');
  } catch(err){$('status').textContent=err.message;} finally{$('submit').disabled=false;}
};
function updateAgreementEntry(){
  const entry=$('agreementEntry'), pending=state.agreementPending?.[tab===0?'room':'block']||0;
  const empty=!state.agreementCount?.[tab===0?'room':'block'];
  entry.classList.toggle('awaitingResponse',pending>0);
  entry.classList.toggle('firstAgreement',empty);
  entry.querySelector('small').textContent=pending?'Ждут твоего ответа · '+pending:
    empty?'Выбери тему для первой договорённости':(tab===0?'Свет, гости и личные вещи':'Ванная, продукты и уборка');
}
function profileRoomNumber(m){
  return m.num+(usesUnletteredAddress(m.wing,m.num)?'':m.side);
}
function dashboard(){
  const m=state.me; form.hidden=true; $('pages').hidden=false; if(!activePage || activePage==='form') showPage('directory');
  updateOverflow();
  $('headline').textContent=m.wing+' · '+profileRoomNumber(m);
  $('kicker').textContent=(demo?'Пример комнаты':state.tester?'Тестовый доступ':'Твоя комната')+' · этаж '+Math.floor(m.num/100);
  $('status').textContent=demo?'Режим просмотра · Жильцы вымышлены. Указать свою комнату можно в Telegram.':'';
  const floorPeople=state.neighbors.filter(p=>p.wing===m.wing && Math.floor(p.num/100)===Math.floor(m.num/100));
  const blockPeople=floorPeople.filter(p=>p.num===m.num);
  const groups=[m.single?blockPeople:blockPeople.filter(p=>p.side===m.side),blockPeople,floorPeople];
  $('tabs').replaceChildren(); $('list').replaceChildren();
  ['Комната','Блок','Этаж'].forEach((label,i)=>{
    const btn=document.createElement('button');
    const badge=document.createElement('span');badge.className='countBadge';badge.textContent=groups[i].length;btn.append(label+' ',badge);
    btn.classList.toggle('active',tab===i);
    btn.setAttribute('aria-pressed',String(tab===i));
    btn.onclick=()=>{const direction=i<tab?-1:1;tab=i;neighborScroll.length=0;selectedBlock=null;selectedSide=null;changeNeighbors(direction);};
    $('tabs').append(btn);
  });
  const people=groups[tab];
  const entry=$('agreementEntry');
  entry.hidden=demo || tab===2 || selectedSide!==null || (!state.tester && !people.length);
  updateAgreementEntry();
  entry.onclick=()=>agreements.open(tab===0?'room':'block');
  if(tab===0 || !people.length){
    showNeighbors(people);
    return;
  }
  if(tab===2 && selectedBlock===null){
    const blocks=[...new Set(people.map(p=>p.num))].sort((a,b)=>a-b);
    for(const num of blocks){
      neighborCard('Блок '+num,people.filter(p=>p.num===num),()=>{selectedBlock=num;});
    }
    return;
  }
  const num=tab===1?m.num:selectedBlock;
  const residents=people.filter(p=>p.num===num);
  if(tab===2 || selectedSide!==null){
    const back=document.createElement('button');
    back.className='link';
    back.textContent=selectedSide!==null?'← К комнатам блока '+num:'← К блокам этажа';
    back.onclick=()=>{if(selectedSide!==null)selectedSide=null;else selectedBlock=null;changeNeighbors(-1);window.scrollTo(0,neighborScroll.pop() ?? 0);};
    $('list').append(back);
  }
  if(usesUnletteredAddress(m.wing,num)){
    showNeighbors(residents);
    return;
  }
  if(selectedSide!==null){
    const title=document.createElement('h3');
    title.textContent='Комната '+num+selectedSide;
    $('list').append(title);
    showNeighbors(residents.filter(p=>p.side===selectedSide));
    return;
  }
  for(const side of ['a','b']){
    const roommates=residents.filter(p=>p.side===side);
    if(roommates.length)neighborCard('Комната '+num+side,roommates,()=>{selectedSide=side;});
  }
}
function avatar(p){
  const node=document.createElement('span');node.className='avatar';
  node.setAttribute('aria-hidden','true');
  node.dataset.tint=String(p.id%4);
  node.textContent=p.name.trim().split(/\s+/).slice(0,2).map(word=>Array.from(word)[0]).join('');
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
function neighborCard(title,people,open){
  const button=document.createElement('button'), copy=document.createElement('div'), name=document.createElement('strong');
  const total=document.createElement('small'), arrow=document.createElement('span');
  button.className='roomCard neighborCard';name.textContent=title;
  total.textContent=people.length+' '+({one:'сосед',few:'соседа',many:'соседей'})[residentForms.select(people.length)];
  arrow.className='chevron';arrow.setAttribute('aria-hidden','true');
  copy.append(name,total);button.append(copy,avatarStack(people),arrow);button.onclick=()=>openNeighbor(open);$('list').append(button);
}
function showNeighbors(people){
  if(people.length){people.forEach(p=>person(p));return;}
  const empty=document.createElement('p');empty.className='empty';
  empty.textContent='Здесь пока нет зарегистрированных соседей.';$('list').append(empty);
}
function person(p,target=$('list'),label=p.name){
  const row=document.createElement(demo?'div':'a'), av=avatar(p), info=document.createElement('div'), name=document.createElement('strong'), sub=document.createElement('small');
  row.className='person';
  name.textContent=label;sub.textContent=p.wing+' · '+profileRoomNumber(p)+(p.username?' · @'+p.username:'');info.append(name,sub);row.append(av,info);
  if(!demo){
    row.href=p.username?'https://t.me/'+encodeURIComponent(p.username):'tg://user?id='+p.id;
    if(p.username&&tg) row.onclick=e=>{e.preventDefault();tg.openTelegramLink(row.href);};
    const arrow=document.createElement('span');arrow.className='arrow';arrow.textContent='↗';row.append(arrow);
  }
  target.append(row);
}
$('edit').onclick=edit; $('cancel').onclick=()=>{resetCheck();dashboard();showPage('profile');};
$('removeProfile').onclick=()=>$('deletePrivacy').showModal();
$('confirmRemoval').onclick=async()=>{
  $('confirmRemoval').disabled=true;
  try{
    await api('remove-profile');
    location.reload();
  }catch(err){$('deleteError').textContent=err.message;}
  finally{$('confirmRemoval').disabled=false;}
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
    if(state.me) dashboard();else edit();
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
  if(demo||document.hidden||$('directory').hidden)return;
  try{const fresh=await api('state');if(!$('directory').hidden){state=fresh;if(state.me)dashboard();else edit();}}catch(e){$('status').textContent=e.message;}
});

const mediaTheme=window.matchMedia('(prefers-color-scheme: dark)');
const themeButtons=document.querySelectorAll('[data-mode]');
let themePreference=null;
try{
  const saved=localStorage.getItem('neighbors-theme');
  if(saved==='light' || saved==='dark') themePreference=saved;
}catch{}
function applyTheme(){
  const systemTheme=tg?.initData?tg.colorScheme:(mediaTheme.matches?'dark':'light');
  const mode=themePreference || systemTheme;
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
function showPage(page){
  $('adminPanel').hidden=!state.admin || !['profile','form'].includes(page);
  const previous=activePage;activePage=page;
  for(const id of ['form','directory','profile','explore','map','roomPage','agreements']) $(id).hidden=id!==page;
  $('pages').hidden=page==='form';
  document.body.classList.toggle('hasBottomNav',!$('pages').hidden);
  if(previous && page!==previous && (page==='map' || previous==='map'))window.scrollTo(0,0);
  document.querySelector('.hero').hidden=!['form','directory'].includes(page);
  for(const button of $('pages').children){
    const current=button.dataset.page===(page==='roomPage'?'explore':page==='agreements'?'directory':page);
    if(current)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
  }
  if(previous && page!==previous)reveal($(page),previous==='roomPage'?-1:1);
  updateOverflow();
  if(page==='profile')renderProfile();
  if(page==='map')buildingMap.open();
  if(page==='explore'){
    if(previous==='roomPage')window.scrollTo(0,exploreScroll);
    else loadWing(wing||state.me.wing);
  }
}
for(const button of $('pages').children)button.onclick=()=>showPage(button.dataset.page);
function updateOverflow(){
  const m=state.me;
  const occupied=m?1+state.neighbors.filter(p=>p.num===m.num&&p.side===m.side&&p.wing===m.wing).length:0;
  $('overfull').hidden=demo || state.tester || !m || occupied<=m.capacity || !['directory','profile'].includes(activePage);
  if($('overfull').hidden)return;
  $('overflowCount').textContent='Занято '+occupancyRatio(occupied,m.capacity)+'. Проверь, правильно ли указана комната.';
}
$('move').onclick=edit;
const capacityDialog=$('capacityDialog'), resizeForm=$('resizeForm');
const saveCapacity=$('saveCapacity'), cancelResize=$('cancelResize');
options('capacityOptions','capacity',[2,3,4]);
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
    const cachedRoom=wing===roomWing && rooms.find(room=>room.num===num && room.side===side);
    if(cachedRoom){
      const linked=linkedRoomNumbers(num);
      for(const room of rooms){
        if(room.side===side && linked.includes(room.num))room.capacity=state.me.capacity;
      }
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
function showBirthday(){
  const value=state.birthday || '';
  $('birthdayPanel').hidden=demo || state.tester;
  $('birthdayCurrent').textContent=value;
  $('birthdayDate').value=value;
  $('birthdayDelete').hidden=!value;
  $('birthdayStatus').textContent=value && !state.shareRoom?'Сейчас в поздравлении будет только имя. Чтобы добавить комнату и тег, сохрани дату ещё раз.':'';
}
async function saveBirthday(birthday){
  const buttons=$('birthdayForm').querySelectorAll('button');
  buttons.forEach(b=>b.disabled=true);
  try{
    const result=await api('birthday',{birthday,shareRoom:true});
    state.birthday=result.birthday; state.shareRoom=!!result.birthday;
    showBirthday();
    $('birthdayStatus').textContent=birthday?'Дата сохранена.':'Поздравления отключены.';
  }catch(error){$('birthdayStatus').textContent=error.message;}
  finally{buttons.forEach(b=>b.disabled=false);}
}
$('birthdayForm').onsubmit=e=>{e.preventDefault();saveBirthday($('birthdayDate').value.trim());};
$('birthdayDelete').onclick=()=>saveBirthday('');
function renderProfile(){
  showBirthday();
  const m=state.me;
  $('profileResize').hidden=demo || state.tester;
  $('edit').hidden=demo || state.tester;
  $('removeProfile').hidden=demo || state.tester;
  $('myName').textContent=m.name;$('myHandle').textContent=m.username?'@'+m.username:'';
  $('portrait').textContent=m.name.trim()[0]||'•';
  if(m.photo?.startsWith('https://')){
    const image=new Image();image.alt='';image.onload=()=>$('portrait').replaceChildren(image);image.src=m.photo;
  }
  $('myWing').textContent=m.wing;$('myFloor').textContent=Math.floor(m.num/100);$('myRoom').textContent=profileRoomNumber(m);
  const occupied=(state.tester?0:1)+state.neighbors.filter(p=>p.wing===m.wing&&p.num===m.num&&p.side===m.side).length;
  $('occupancy').textContent='Занято '+occupancyRatio(occupied,m.capacity);
}
function chips(container,values,current,choose){
  container.replaceChildren();
  for(const v of values){
    const btn=document.createElement('button');btn.textContent=v;
    btn.setAttribute('aria-pressed',String(v===current));btn.onclick=()=>choose(v);container.append(btn);
  }
}
async function loadWing(value){
  const version=++browseVersion;wing=value;rooms=[]; $('totals').hidden=true; $('occupancyNote').hidden=true;
  chips($('browseWing'),['A','B','C','D','E'],wing,loadWing);
  $('browseFloor').replaceChildren();$('roomList').replaceChildren();$('browseNote').textContent='Загрузка…';
  try{
    const result=await api('browse',{wing});if(version!==browseVersion)return;
    rooms=result.rooms;const floors=[...new Set(rooms.map(r=>Math.floor(r.num/100)))];
    if(!floors.includes(floor))floor=floors.includes(Math.floor(state.me.num/100))?Math.floor(state.me.num/100):floors[0];
    $('browseNote').textContent=rooms.length?'':'В корпусе пока нет зарегистрированных комнат.';
    renderRooms();
  }catch(e){if(version===browseVersion)$('browseNote').textContent=e.message;}
}
const residentForms=new Intl.PluralRules('ru');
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
  $(prefix+'Count').textContent=totalOccupancy(items);
}
function renderRooms(){
  chips($('browseFloor'),[...new Set(rooms.map(r=>Math.floor(r.num/100)))],floor,f=>{floor=f;renderRooms();reveal($('roomList'));});
  $('roomList').replaceChildren();
  if(!rooms.length)return;
  const floorRooms=rooms.filter(room=>Math.floor(room.num/100)===floor);
  displayTotal('wing','Корпус '+wing,rooms);
  displayTotal('floor','Этаж '+floor,floorRooms);
  $('totals').hidden=false;
  $('occupancyNote').hidden=false;
  const blocks=new Map();
  for(const room of floorRooms){
    if(!blocks.has(room.num))blocks.set(room.num,[]);
    blocks.get(room.num).push(room);
  }
  for(const [number,blockRooms] of blocks){
    const group=document.createElement('section'), heading=document.createElement('h3');
    heading.className='blockHeading';
    heading.append('Блок '+number+' ');
    const blockCount=document.createElement('span');
    blockCount.className='blockCount';
    blockCount.textContent=totalOccupancy(blockRooms);
    heading.append(blockCount);
    const preview=blockRooms.flatMap(room=>room.preview || []);
    if(preview.length)heading.append(avatarStack(preview));
    group.append(heading);
    for(const room of blockRooms){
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
  exploreScroll=window.scrollY;
  showPage('roomPage');window.scrollTo(0,0);$('roomTitle').textContent='Комната '+room.num+room.side;
  const list=$('roomPeople');list.textContent='Загрузка…';
  const address={wing,num:room.num,side:room.side};
  const m=state.me;
  $('roomResize').hidden=demo || m.wing!==wing || m.num!==room.num || (room.side && m.side!==room.side);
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
      room.occupied=people.length;
      renderRoomMeta(address.wing,room);
    }
    renderResidents();
  }catch(e){if(version===roomVersion)list.textContent=e.message;}
}
$('backRoom').onclick=()=>showPage('explore');
let adminPeople=[], adminConflicts=[], adminTab='conflicts', adminLoading=false;
function showAdminTab(tab){
  adminTab=tab;
  for(const [name,button,section] of [
    ['conflicts',$('adminConflictsTab'),$('capacityConflicts')],
    ['residents',$('adminResidentsTab'),$('adminResidents')]
  ]){
    const selected=tab===name;
    button.classList.toggle('active',selected);
    button.setAttribute('aria-pressed',String(selected));
    section.hidden=!selected;
  }
}
function updateAdminCounts(){
  $('adminConflictsTab').textContent='Расхождения '+adminConflicts.length;
  $('adminResidentsTab').textContent='Жильцы '+adminPeople.length;
}
$('adminConflictsTab').onclick=()=>showAdminTab('conflicts');
$('adminResidentsTab').onclick=()=>showAdminTab('residents');
function evictButton(resident,status,onEvicted){
  const button=document.createElement('button');
  button.className='link';button.textContent='Выселить';
  button.setAttribute('aria-label','Выселить '+resident.name);
  button.onclick=async()=>{
    const {id,wing,num,side}=resident;
    const room=wing+' · '+num+side;
    if(!window.confirm('Выселить '+resident.name+' из комнаты '+room+'?'))return;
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
function renderAdmin(){
  const list=$('adminList'), query=$('adminSearch').value.trim().toLowerCase();
  list.replaceChildren();
  updateAdminCounts();
  for(const resident of adminPeople){
    const room=resident.num+resident.side;
    const searchText=[resident.name,resident.id,resident.wing+room,resident.wing+' '+room].join(' ').toLowerCase();
    if(!searchText.includes(query))continue;
    const row=document.createElement('div'), info=document.createElement('div');
    const name=document.createElement('strong'), address=document.createElement('small');
    row.className='adminResident';
    name.textContent=resident.name;
    address.textContent='Корпус '+resident.wing+' · '+room+' · ID '+resident.id;
    info.append(name,address);
    row.append(info,evictButton(resident,$('adminStatus')));list.append(row);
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
        if(!window.confirm('Установить '+capacity+' места для комнат блока '+block+side+' на этажах 3–5 корпуса '+wing+'?'))return;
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
$('adminSearch').oninput=renderAdmin;
async function loadAdmin(){
  if(adminLoading)return;
  adminLoading=true;
  $('adminSections').hidden=true;
  $('adminRetry').hidden=true;
  $('adminStatus').textContent='Загрузка…';
  try{
    const result=await api('admin-list');
    adminPeople=result.people;
    adminConflicts=result.conflicts;
    renderConflicts();
    renderAdmin();
    showAdminTab(adminTab);
    $('adminStatus').textContent='';
    $('adminSections').hidden=false;
  }catch(error){
    $('adminStatus').textContent=error.message;
    $('adminRetry').hidden=false;
  }finally{adminLoading=false;}
}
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
}
