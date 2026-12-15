const bathroom=(()=>{
  const periods=[...$('bathroom').querySelectorAll('[data-routine]')];
  const scope=()=>state.me.single?'room':'block';
  let address, generation=0;

  function render({routines,rule,week}){
    for(const button of periods){
      const period=button.dataset.routine;
      const group=routines.filter(r=>r.routine==='both' || r.routine===period);
      const mine=group.some(r=>r.mine);
      const names=group.filter(r=>!r.mine).map(r=>r.name);
      if(mine)names.unshift('Ты');
      button.setAttribute('aria-pressed',String(mine));
      button.querySelector('small').textContent=names.join(', ')||'Пока никто не отметился';
    }
    const ruleButton=$('bathRule');
    const title=ruleButton.querySelector('strong');
    const summary=ruleButton.querySelector('span');
    title.textContent=week?.closed?'Заполнение завершено':rule?.pending?'Обсуждаем':rule?'Договорились':'Договориться с соседями';
    if(rule?.accepted){
      summary.textContent=agreements.bathText(rule.accepted,scope());
    }else{
      summary.textContent=rule?'Посмотреть предложение':week?.closed?'Посмотреть итоги и контакты социальных педагогов':'Кто идёт первым и сколько времени занимать ванную, если кто-то ждёт';
    }
  }

  async function load(change={}){
    const id=++generation;
    $('bathContent').inert=true;
    $('bathRetry').hidden=true;
    $('bathError').textContent='';
    try{
      const data=await api('bathroom',{address,...change});
      if(id!==generation)return;
      render(data);
      $('bathContent').hidden=false;
    }catch(error){
      if(id!==generation)return;
      $('bathError').textContent=error.message;
      $('bathContent').hidden=true;
      $('bathRetry').hidden=false;
    }finally{
      if(id===generation){
        $('bathLoading').hidden=true;
        $('bathContent').inert=false;
      }
    }
  }

  function open(){
    const m=state.me;
    address=[m.wing,m.num,m.side];
    $('bathContent').hidden=true;
    $('bathLoading').hidden=false;
    $('bathAddress').textContent=(m.single?'Комната ':'Блок ')+m.wing+' · '+m.num;
    $('bathVisibility').textContent='Отметки видят только соседи по '+(m.single?'комнате.':'блоку.');
    showPage('bathroom');
    load();
  }

  for(const button of periods){
    button.onclick=()=>{
      const selected=periods.filter(b=>(b.getAttribute('aria-pressed')==='true')!==(b===button));
      const routine=selected.length===2?'both':selected[0]?.dataset.routine||'';
      load({action:'routine',routine});
    };
  }
  $('bathBack').onclick=()=>showPage('directory');
  $('bathRetry').onclick=()=>load();
  $('bathRule').onclick=()=>agreements.open(scope(),true);
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden && activePage==='bathroom' && !$('bathContent').inert)load();
  });
  return {open,leave(){generation++;}};
})();
