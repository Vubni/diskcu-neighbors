const $ = id => document.getElementById(id);
const tg = window.Telegram?.WebApp;
tg?.ready();
tg?.expand();
let demo = false, state = {me:null,neighbors:[]}, checked = false, version = 0, tab = 0;
const form = $('form');
function options(id, name, values) {
  for (const [i,value] of values.entries()) {
    const label = document.createElement('label'), radio = document.createElement('input'), span = document.createElement('span');
    Object.assign(radio,{type:'radio',name,value,checked:i===0});
    span.textContent=value; label.append(radio,span); $(id).append(label);
  }
}
options('wings','wing',['A','B','C','D','E']); options('sides','side',['a','b']);
async function api(route, data={}) {
  const response = await fetch('/api/'+route,{method:'POST',headers:{'Content-Type':'application/json','Authorization':'tma '+(tg?.initData||'')},body:JSON.stringify(data)});
  const result = await response.json();
  if (!response.ok) throw Error(result.error||'Не удалось загрузить данные.');
  return result;
}
function resetCheck() {
  version++; checked=false; $('capacityRow').hidden=true; $('capacity').required=false; $('capacity').value='';
  $('submit').firstChild.textContent='Продолжить '; $('status').textContent=demo?'Демо с вымышленными соседями':'';
}
function edit() {
  showPage('form'); resetCheck(); form.hidden=false; $('directory').hidden=true; $('cancel').hidden=!state.me;
  if(state.me){form.elements.wing.value=state.me.wing; form.elements.side.value=state.me.side; $('num').value=state.me.num;}
}
form.oninput=e=>{if(e.target!==$('capacity')) resetCheck();};
form.onsubmit=async e=>{
  e.preventDefault(); const current=version, data={wing:form.elements.wing.value,side:form.elements.side.value,num:$('num').value};
  $('submit').disabled=true;
  try {
    if(!checked){
      const room=await api('lookup',data); if(current!==version)return;
      if(room.capacity===null){checked=true; $('capacityRow').hidden=false; $('capacity').required=true; $('capacity').focus(); $('submit').firstChild.textContent='Заселиться ';return;}
    }
    const result=await api('join',{...data,capacity:Number($('capacity').value)});
    state=result; tab=0; dashboard(); showPage('profile');
  } catch(err){$('status').textContent=err.message;} finally{$('submit').disabled=false;}
};
function dashboard(){
  const m=state.me; $('visible').checked=Boolean(state.visible); form.hidden=true; $('pages').hidden=false; if(!activePage || activePage==='form') showPage('directory');
  $('headline').textContent=m.wing+' · '+m.num+m.side;
  $('kicker').textContent='Твоя комната · этаж '+Math.floor(m.num/100);
  $('status').textContent=demo?'Демо с вымышленными соседями':'';
  const groups=[p=>p.wing===m.wing&&p.num===m.num&&p.side===m.side,p=>p.wing===m.wing,p=>Math.floor(p.num/100)===Math.floor(m.num/100)];
  $('tabs').replaceChildren(); $('list').replaceChildren();
  ['Комната','Блок','Этаж'].forEach((label,i)=>{
    const people=state.neighbors.filter(groups[i]), btn=document.createElement('button');
    btn.textContent=label+' · '+people.length; btn.classList.toggle('active',tab===i); btn.setAttribute('aria-pressed',String(tab===i));
    btn.onclick=()=>{tab=i;dashboard();}; $('tabs').append(btn);
    if(i!==tab)return;
    if(!people.length){const empty=document.createElement('p');empty.className='empty';empty.textContent='Пока здесь только ты. Соседи появятся, когда укажут свою комнату.';$('list').append(empty);}
    people.forEach(p=>person(p));
  });
}
function person(p,target=$('list')){
  const row=document.createElement(demo?'div':'a'), av=document.createElement('span'), info=document.createElement('div'), name=document.createElement('strong'), sub=document.createElement('small');
  row.className='person'; av.className='avatar';av.textContent=p.name.trim()[0]||'•';
  if(p.photo?.startsWith('https://')){const img=new Image();img.alt='';img.onerror=()=>img.remove();img.onload=()=>av.replaceChildren(img);img.src=p.photo;}
  name.textContent=p.name;sub.textContent=p.wing+' · '+p.num+p.side+(p.username?' · @'+p.username:'');info.append(name,sub);row.append(av,info);
  if(!demo){
    row.href=p.username?'https://t.me/'+encodeURIComponent(p.username):'tg://user?id='+p.id;
    if(p.username&&tg) row.onclick=e=>{e.preventDefault();tg.openTelegramLink(row.href);};
    const arrow=document.createElement('span');arrow.className='arrow';arrow.textContent='↗';row.append(arrow);
  }
  target.append(row);
}
$('edit').onclick=edit; $('cancel').onclick=()=>{resetCheck();dashboard();showPage('profile');};
async function init(){
  try{
    state=await api('state'); demo=state.demo; if(state.me) dashboard();else edit();
  }catch(err){$('status').textContent=err.message;}
}
document.addEventListener('visibilitychange',async()=>{
  if(document.hidden||$('directory').hidden)return;
  try{const fresh=await api('state');if(!$('directory').hidden){state=fresh;dashboard();}}catch(e){$('status').textContent=e.message;}
});

const mediaTheme=window.matchMedia('(prefers-color-scheme: dark)');
function applyTheme(){
  const mode=themeMode;
  for(const btn of themeButtons)btn.setAttribute('aria-pressed',String(btn.dataset.mode===mode));
  const dark=mode==='auto'?(tg?.initData?tg.colorScheme==='dark':mediaTheme.matches):mode==='dark';
  document.documentElement.dataset.theme=dark?'dark':'light';
  const chrome=dark?'#172520':'#f6f5ee';
  document.querySelector('meta[name=theme-color]').content=chrome;
  if(tg?.isVersionAtLeast?.('6.9')){tg.setHeaderColor(chrome);tg.setBackgroundColor(chrome);}
}
const themeButtons=document.querySelectorAll('[data-mode]');
let themeMode='auto';
try{const saved=localStorage.getItem('neighbors-theme');if(['auto','light','dark'].includes(saved))themeMode=saved;}catch{}
for(const btn of themeButtons) btn.onclick=()=>{
  themeMode=btn.dataset.mode;
  try{localStorage.setItem('neighbors-theme',themeMode);}catch{}
  applyTheme();
};
mediaTheme.addEventListener('change',applyTheme);tg?.onEvent('themeChanged',applyTheme);applyTheme();

let activePage='', wing='',floor=0,rooms=[],browseVersion=0,roomVersion=0;
function showPage(page){
  activePage=page;
  for(const id of ['form','directory','profile','explore','roomPage']) $(id).hidden=id!==page;
  $('pages').hidden=page==='form';
  document.querySelector('.hero').hidden=!['form','directory'].includes(page);
  for(const button of $('pages').children){
    const current=button.dataset.page===(page==='roomPage'?'explore':page);
    if(current)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
  }
  if(page==='profile')renderProfile();
  if(page==='explore')loadWing(wing||state.me.wing);
}
for(const button of $('pages').children)button.onclick=()=>showPage(button.dataset.page);
function renderProfile(){
  const m=state.me;
  $('myName').textContent=m.name;$('myHandle').textContent=m.username?'@'+m.username:'';
  $('portrait').textContent=m.name.trim()[0]||'•';
  if(m.photo?.startsWith('https://')){
    const image=new Image();image.alt='';image.onload=()=>$('portrait').replaceChildren(image);image.src=m.photo;
  }
  $('myWing').textContent=m.wing;$('myFloor').textContent=Math.floor(m.num/100);$('myRoom').textContent=m.num+m.side;
  const occupied=1+state.neighbors.filter(p=>p.wing===m.wing&&p.num===m.num&&p.side===m.side).length;
  $('occupancy').textContent='Занято мест: '+occupied+' из '+m.capacity;
  $('visible').checked=Boolean(state.visible);
}
function chips(container,values,current,choose){
  container.replaceChildren();
  for(const v of values){
    const btn=document.createElement('button');btn.textContent=v;
    btn.setAttribute('aria-pressed',String(v===current));btn.onclick=()=>choose(v);container.append(btn);
  }
}
async function loadWing(value){
  const version=++browseVersion;wing=value;rooms=[];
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
function renderRooms(){
  chips($('browseFloor'),[...new Set(rooms.map(r=>Math.floor(r.num/100)))],floor,f=>{floor=f;renderRooms();});
  $('roomList').replaceChildren();
  for(const room of rooms.filter(r=>Math.floor(r.num/100)===floor)){
    const card=document.createElement('button'), title=document.createElement('strong'), count=document.createElement('span');
    card.className='roomCard';title.textContent='Комната '+room.num+room.side;count.textContent=room.occupied+' из '+room.capacity+'  ›';
    card.append(title,count);card.onclick=()=>openRoom(room);$('roomList').append(card);
  }
}
async function openRoom(room){
  const version=++roomVersion;
  showPage('roomPage');$('roomTitle').textContent='Комната '+room.num+room.side;
  $('roomMeta').textContent='Корпус '+wing+' · Этаж '+floor+' · Занято '+room.occupied+' из '+room.capacity;
  const list=$('roomPeople');list.textContent='Загрузка…';
  try{
    const {people}=await api('residents',{wing,num:room.num,side:room.side});if(version!==roomVersion)return;
    list.replaceChildren();if(!people.length)list.textContent=room.occupied?'Пока никто не открыл свой профиль для обзора.':'Пока никто не зарегистрировался.';
    for(const resident of people)person(resident,list);
  }catch(e){if(version===roomVersion)list.textContent=e.message;}
}
$('backRoom').onclick=()=>showPage('explore');
$('visible').onchange=async e=>{
  const checkbox=e.target, next=checkbox.checked;checkbox.disabled=true;
  try{const r=await api('visibility',{visible:next});state.visible=r.visible;}
  catch(err){checkbox.checked=!next;$('status').textContent=err.message;}
  finally{checkbox.disabled=false;}
};
init();
