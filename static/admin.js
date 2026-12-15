let report, controller, debounce, sending=false, needsRetry=false;
const keys=['full','partial','none','alone'];
const selected=()=>({
  wing:$('statsWing').value, floor:Number($('statsFloor').value),
  status:$('statsStatus').value, topic:Number($('statsTopic').value),
  answer:$('statsAnswer').value, query:$('statsQuery').value.trim()
});
const count=v=>v.toLocaleString('ru-RU');
const percent=(n,total)=>total?Math.round(n*100/total)+'%':'—';
const shortDate=iso=>iso.slice(8)+'.'+iso.slice(5,7);
const ready=()=>state.admin && state.me && !demo && $('adminPanel').open && adminTab==='stats';
const matchesSelection=filters=>Object.entries(selected()).every(([key,value])=>filters[key]===value);
const current=()=>report && !needsRetry && matchesSelection(report.filters);
const el=(tag,text,cls)=>{
  const node=document.createElement(tag);
  if(text!=null)node.textContent=text;
  if(cls)node.className=cls;
  return node;
};
function button(label,click,cls='link'){
  const node=el('button',label,cls);
  node.type='button';
  node.onclick=click;
  return node;
}
function row(title,value,cls=''){
  const line=el('div',null,'statRow '+cls);
  line.append(el('span',title),el('strong',value));
  return line;
}
function title(parent,label,link,handler){
  const line=el('div',null,'statsLine');
  line.append(el('h3',label));
  if(link)line.append(button(link,handler));
  parent.append(line);
}
function meter(items,total){
  const bar=el('div',null,'statsMeter');
  bar.setAttribute('aria-hidden','true');
  for(const [color,value] of items){
    if(!value || !total)continue;
    const piece=el('span',null,'statsColor '+color);
    piece.style.width=(100*value/total)+'%';
    bar.append(piece);
  }
  return bar;
}
function resetPeople(status='',topic=-1,answer=''){
  $('statsQuery').value='';
  $('statsStatus').value=status;
  $('statsTopic').value=String(topic);
  $('statsAnswer').value=answer;
  $('statsAnswer').disabled=topic<0;
}
function showPeople(status='',topic=-1,answer=''){
  resetPeople(status,topic,answer);
  load(true);
  $('statsPeople').scrollIntoView({block:'start'});
}
function participation(){
  const target=$('statsParticipation'), s=report.summary;
  target.replaceChildren();
  title(target,'Договорённости','По жильцам',()=>showPeople());
  if(report.week)target.append(el('p',(report.week.closed?'Приём ответов завершён ':'Заполнить можно до ')+report.week.label,'hint'));
  const chart=el('div',null,'statsOverview');
  chart.append(row('Зарегистрировано',count(s.total),'statTotal'),
    meter(keys.map(k=>[k,s[k]]),s.total));
  const labels=['Подтвердили все 7 тем','Подтвердили часть','Без подтверждений','Пока без соседей'];
  keys.forEach((key,i)=>{
    const line=button(null,()=>showPeople(key),'statLegend');
    line.append(el('i',null,'statsColor '+key),el('span',labels[i]),el('strong',count(s[key])),
      el('small',percent(s[key],s.total)));
    chart.append(line);
  });
  const result=button(null,()=>showPeople('agreed'),'statResult');
  result.append(el('span','Согласовали с соседями все 7 тем'),el('strong',count(s.agreed)));
  chart.append(result);
  target.append(chart);
  const info=el('details',null,'statsHelp');
  const summary=el('summary','Как считаются ответы');
  summary.append(el('span',null,'chevron'));
  info.append(summary,el('p','Учитываются действующие подтверждения, включая голос автора. После правки или смены соседей пункт нужно подтвердить заново.','hint'),
    el('p','Четыре темы обсуждают в комнате, три — в блоке. В комнате без блока доступны все семь. Для каждой темы нужны хотя бы два зарегистрированных участника.','hint'),
    row('Есть хотя бы одно подтверждение',count(s.active)),
    row('Ответили на все доступные темы',count(s.available)),
    row('Ждём ответа хотя бы по одной теме',count(s.waiting)));
  target.append(info);
}
function audience(){
  if(!report)return;
  const reach=$('statsDays').value==='7'?report.reach?.week:report.reach;
  const target=$('statsReach'), metric=$('statsMetric');
  target.replaceChildren();
  for(const option of metric.options)option.disabled=!reach && option.value!=='registrations';
  if(!reach)metric.value='registrations';
  metric.hidden=!reach;
  if(reach){
    target.append(row('Пользователи бота и приложения',count(reach.unique),'statTotal'),
      row('Запустили бота через /start',count(reach.start)),row('Открыли приложение',count(reach.app)),
      row('Подтверждали пункты',count(reach.vote)),
      el('p','Учёт с '+shortDate(reach.since)+' по Москве. Каждый человек в общем итоге учтён один раз, даже без регистрации.','hint'));
  }else{
    target.append(el('p','Новые профили по выбранному адресу. Запуски бота и приложения считаются только для всех корпусов и этажей.','hint'));
  }
  drawDays();
}
function drawDays(){
  if(!report)return;
  const plot=$('statsPlot'), key=$('statsMetric').value;
  const days=report.days.slice(-Number($('statsDays').value));
  const max=Math.max(1,...days.map(d=>d[key]??0));
  const bars=el('div',null,'statsBars'+(days.length===7?' week':' month'));
  const label=d=>shortDate(d.day)+' — '+(d[key]===null?'нет данных':count(d[key]));
  const select=i=>{
    Array.from(bars.children).forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
    $('statsDay').textContent=label(days[i]);
  };
  days.forEach((d,i)=>{
    const b=button(null,()=>select(i),'statsBar');
    b.setAttribute('aria-label',label(d));
    b.title=label(d);
    const mark=el('i');
    if(d[key]===null)b.classList.add('unknown');
    mark.style.height=(100*(d[key]||0)/max)+'%';
    if(days.length===7)mark.append(el('span',d[key]??'—'));
    b.append(mark);
    bars.append(b);
  });
  const axis=el('div',null,'statsAxis');
  const ticks=days.length===7?days:[days[0],days[14],days[29]];
  for(const d of ticks)axis.append(el('span',shortDate(d.day)));
  plot.replaceChildren(bars,axis);
  select(days.length-1);
  $('statsNote').textContent=key==='registrations'?
    'Только действующие профили с известной датой. Без даты — '+report.summary.unknown+'.':
    'За день один человек учитывается один раз. До начала учёта данных нет.';
}
function topics(){
  const target=$('statsTopics');
  target.replaceChildren();
  title(target,'По темам');
  target.append(el('p','Нажми на тему, чтобы увидеть, кто подтвердил пункт. Учитываются жильцы, у которых есть соседи.','hint'));
  const legend=el('div',null,'statsKey');
  for(const [color,label] of [['full','Подтвердили'],['partial','Ждём ответа'],['unstarted','Нет предложения']]){
    const item=el('span',label);
    item.prepend(el('i',null,'statsColor '+color));
    legend.append(item);
  }
  target.append(legend);
  report.topics.forEach((t,i)=>{
    const b=button(null,()=>showPeople('',i,'confirmed'),'statsTopicRow');
    b.append(row(t.title,count(t.votes)+' из '+count(t.eligible)),
      meter([['full',t.votes],['partial',t.pending]],t.eligible),
      el('span','Ждём ответа — '+t.pending+' · Договорились '+t.agreed+' из '+t.groups+' групп','hint'));
    target.append(b);
  });
}
function wings(){
  const target=$('statsWings');
  target.replaceChildren();
  title(target,'По корпусам');
  if(!report.wings.length){
    target.append(el('p','По этому адресу нет зарегистрированных жильцов.','hint'));
    return;
  }
  target.append(el('p','Участники с подтверждениями из всех зарегистрированных','hint'));
  for(const w of report.wings){
    const r=el('div',null,'statsWing');
    r.append(el('strong',w.wing),meter([['full',w.active]],w.total),el('span',w.active+' из '+w.total));
    target.append(r);
  }
}
function list(target,items,render){
  target.replaceChildren();
  if(!items.length){
    target.append(el('p','Ничего не найдено. Проверь фильтры.','hint'));
    return;
  }
  let offset=0;
  const more=button('Показать ещё',append);
  function append(){
    more.remove();
    const end=Math.min(offset+20,items.length);
    for(;offset<end;offset++)target.append(render(items[offset]));
    if(offset<items.length)target.append(more);
  }
  append();
}
function expandable(name,description,total){
  const detail=el('details',null,'statsDetail');
  const summary=el('summary'), label=el('span');
  const primary=el('strong',name);
  primary.dir='auto';
  label.append(primary,el('small',description));
  summary.append(label,el('b',total),el('i',null,'chevron'));
  detail.append(summary);
  return detail;
}
function groups(){
  if(!report)return;
  const q=addressQuery($('statsAddress').value).replace(/^[авсде]/,ch=>({'а':'a','в':'b','с':'c','д':'d','е':'e'})[ch]);
  const s=report.summary;
  const filtered=report.groups.filter(g=>addressQuery(g.wing+g.room).includes(q));
  const target=$('statsGroupsList');
  list(target,filtered,g=>{
    const d=expandable(g.kind+' '+g.wing+' · '+g.room,'Жильцов — '+g.size+' · Тем с предложением — '+g.started,g.agreed+' / '+g.total);
    g.counts.forEach((answer,i)=>{if(answer)d.append(row(report.topics[i].title,answer));});
    return d;
  });
  target.prepend(el('p','Все темы согласованы в '+s.readyRooms+' из '+s.rooms+' комнат и в '+s.readyBlocks+' из '+s.blocks+' блоков.','hint'));
}
function people(){
  const {people,summary,topics,answers}=report;
  $('statsFound').textContent='Найдено '+count(people.length)+' из '+count(summary.total);
  list($('statsPeopleList'),people,p=>{
    const detail=expandable(p.name,p.wing+' · '+p.room+(p.username?' · @'+p.username:''),
      p.eligible?p.votes+' / '+p.eligible:'Нет соседей');
    detail.append(el('p','ID '+p.id+' · Подтверждено лично '+p.votes+' из '+p.eligible+' доступных. Согласовано с соседями '+p.agreed+' из 7.','hint'));
    p.answers.forEach((answer,i)=>detail.append(row(topics[i].title,answers[answer],answer)));
    return detail;
  });
}
function configureExport(){
  const excel=$('statsFormat').value==='xlsx', section=$('statsSection');
  section.disabled=excel||sending;
  section.options[0].disabled=!excel;
  if(excel)section.value='all';
  else if(section.value==='all')section.value='people';
  $('statsSend').disabled=sending || !current() || !!controller;
  $('statsFormat').disabled=sending;
  $('statsExportPeople').disabled=sending || !current() || !!controller;
  if(!report)return;
  const f=report.filters, scope=(f.wing?'Корпус '+f.wing:'Все корпуса')+(f.floor?', '+f.floor+' этаж':'');
  $('statsScope').textContent=scope+'. '+(excel?'В Excel шесть листов. Фильтры по людям действуют только на лист «Жильцы». ':'')+
    (excel || section.value==='people'?'В списке '+report.people.length+' из '+report.summary.total+'. Включены имена, адреса и статусы по темам. ':'')+
    (section.value==='days'?'Выгрузка за последние 30 дней. ':'')+
    'Бот отправит файл в твой личный чат.';
}
async function send(){
  if(!ready() || sending || !current() || controller)return;
  const format=$('statsFormat').value, section=$('statsSection').value;
  const filters=selected(), receipt=$('statsReceipt');
  sending=true;
  configureExport();
  receipt.textContent='Готовим файл…';
  try{
    const result=await api('admin-export',{format,section,filters,confirm:true});
    if(!result.ok)throw Error('Проверь личный чат с ботом перед повтором.');
    receipt.textContent='Файл '+format.toUpperCase()+' отправлен в личный чат с ботом.';
  }catch(error){receipt.textContent=error.message;}
  finally{sending=false;configureExport();}
}
async function load(onlyPeople=false){
  clearTimeout(debounce);
  controller?.abort();
  if(!ready())return;
  const request=new AbortController();
  controller=request;
  const filters=selected();
  if(!sending)$('statsReceipt').textContent='';
  const partial=onlyPeople && report && report.filters.wing===filters.wing && report.filters.floor===filters.floor && !$('statsContent').hidden;
  if(!partial)$('statsContent').hidden=true;
  $('statsTime').textContent='Обновляем…';
  $('statsFound').textContent='Ищем…';
  $('statsPeopleList').replaceChildren();
  $('statsRefresh').disabled=true;
  configureExport();
  try{
    const next=await api('admin-stats',{filters},request.signal);
    if(request!==controller || !ready() || !matchesSelection(filters))return;
    report=next;
    needsRetry=false;
    if($('statsTopic').options.length===1)next.topics.forEach((t,i)=>$('statsTopic').add(new Option(t.title,i)));
    participation();
    audience();
    topics();
    wings();
    if($('statsGroups').open)groups();
    people();
    const time=new Date(report.at*1000).toLocaleTimeString('ru-RU',{timeZone:'Europe/Moscow',hour:'2-digit',minute:'2-digit'});
    $('statsTime').textContent='Данные на '+time+' МСК';
    $('statsContent').hidden=false;
  }catch(error){
    if(request!==controller || request.signal.aborted)return;
    $('statsTime').textContent=error.message;
    needsRetry=true;
    if(partial){
      $('statsFound').textContent='Не удалось обновить список.';
      $('statsPeopleList').replaceChildren(button('Повторить',()=>load(true)));
    }else{
      report=null;
      $('statsContent').hidden=true;
    }
  }finally{
    if(request===controller){
      controller=null;
      $('statsRefresh').disabled=false;
      configureExport();
    }
  }
}
function search(){
  clearTimeout(debounce);
  controller?.abort();
  $('statsFound').textContent='Ищем…';
  $('statsPeopleList').replaceChildren();
  $('statsSend').disabled=$('statsExportPeople').disabled=true;
  debounce=setTimeout(()=>load(true),250);
}
for(const wing of 'ABCDE')$('statsWing').add(new Option('Корпус '+wing,wing));
for(let f=1;f<=5;f++)$('statsFloor').add(new Option(f+' этаж',f));
for(const id of ['statsWing','statsFloor'])$(id).onchange=()=>{
  resetPeople();
  $('statsAddress').value='';
  load();
};
$('statsQuery').oninput=search;
$('statsTopic').onchange=()=>{
  $('statsAnswer').disabled=$('statsTopic').value==='-1';
  $('statsAnswer').value=$('statsAnswer').disabled?'':'confirmed';
  load(true);
};
for(const id of ['statsStatus','statsAnswer'])$(id).onchange=()=>load(true);
$('statsReset').onclick=()=>showPeople();
$('statsDays').onchange=audience;
$('statsMetric').onchange=drawDays;
$('statsGroups').ontoggle=()=>{if($('statsGroups').open)groups();};
$('statsAddress').oninput=groups;
$('statsSend').onclick=send;
$('statsFormat').onchange=$('statsSection').onchange=()=>{
  $('statsReceipt').textContent='';
  configureExport();
};
$('statsExportPeople').onclick=()=>{
  $('statsFormat').value='csv';
  $('statsSection').value='people';
  $('statsExport').open=true;
  $('statsReceipt').textContent='';
  configureExport();
  $('statsExport').scrollIntoView({block:'start'});
};
export function open(){
  $('statsRefresh').onclick=()=>load();
  load();
}
