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
  resetCheck(); form.hidden=false; $('directory').hidden=true; $('cancel').hidden=!state.me;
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
    state=result; tab=0; dashboard();
  } catch(err){$('status').textContent=err.message;} finally{$('submit').disabled=false;}
};
function dashboard(){
  const m=state.me; form.hidden=true; $('directory').hidden=false;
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
    people.forEach(person);
  });
}
function person(p){
  const row=document.createElement(demo?'div':'a'), av=document.createElement('span'), info=document.createElement('div'), name=document.createElement('strong'), sub=document.createElement('small');
  row.className='person'; av.className='avatar';av.textContent=p.name.trim()[0]||'•';
  if(p.photo?.startsWith('https://')){const img=new Image();img.alt='';img.onerror=()=>img.remove();img.onload=()=>av.replaceChildren(img);img.src=p.photo;}
  name.textContent=p.name;sub.textContent=p.wing+' · '+p.num+p.side+(p.username?' · @'+p.username:'');info.append(name,sub);row.append(av,info);
  if(!demo){
    row.href=p.username?'https://t.me/'+encodeURIComponent(p.username):'tg://user?id='+p.id;
    if(p.username&&tg) row.onclick=e=>{e.preventDefault();tg.openTelegramLink(row.href);};
    const arrow=document.createElement('span');arrow.className='arrow';arrow.textContent='↗';row.append(arrow);
  }
  $('list').append(row);
}
$('edit').onclick=edit; $('cancel').onclick=()=>{resetCheck();dashboard();};
async function init(){
  try{
    demo=(await (await fetch('/config')).json()).demo;
    state=await api('state'); if(state.me) dashboard();else edit();
  }catch(err){$('status').textContent=err.message;}
}
document.addEventListener('visibilitychange',async()=>{
  if(document.hidden||$('directory').hidden)return;
  try{const fresh=await api('state');if(!$('directory').hidden){state=fresh;dashboard();}}catch(e){$('status').textContent=e.message;}
});
init();
