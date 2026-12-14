(()=>{
  const form=$('listing'), preview=$('marketPreview'), picker=$('photos'), photos=[];
  const mode=$('priceMode'), price=$('itemPrice'), upper=$('itemPriceMax'), title=$('itemTitle');
  const compact=value=>value.trim().replace(/\s+/g,' ');
  const kind=()=>form.elements.kind.value;
  const focus=element=>element.focus({preventScroll:true});
  const visibleText=value=>value.replace(/[\u200b-\u200f\u2060\ufeff]/g,'').trim();
  let draft, busy=false, loading=false, removed, formScroll=0, protectedDraft=false;

  // Keep the draft in this Mini App session. Never send photos to build a preview.
  function updateDraft(){
    const dirty=!!(photos.length || removed || title.value || price.value || upper.value ||
      Object.values(prices).some(item=>item!==prices[kind()] && (item.value || item.max)) ||
      $('itemDescription').value || $('itemWhen').value || $('showWing').checked);
    $('discardListing').hidden=!dirty;
    if(protectedDraft!==dirty && tg?.isVersionAtLeast?.('6.2')){
      if(dirty)tg.enableClosingConfirmation?.();
      else tg.disableClosingConfirmation?.();
      protectedDraft=dirty;
    }
    const length=$('itemDescription').value.length;
    $('descriptionCount').textContent=length>=240?length+' / 300':'';
    $('handoverSummary').textContent=meeting();
  }
  function meeting(){
    return [$('showWing').checked?'Корпус '+state.me.wing:'',compact($('itemWhen').value)].filter(Boolean).join(' · ');
  }
  form.oninput=updateDraft;
  $('openMarket').hidden=false;
  $('openMarket').onclick=()=>{
    $('draftNote').hidden=!!state.marketEnabled || !preview.hidden;
    $('itemWing').textContent=state.me.wing;
    updateDraft();
    showPage('market');
    focus($('marketTitle'));
  };
  if(tg)$('marketTopic').onclick=e=>{e.preventDefault();tg.openTelegramLink(e.currentTarget.href);};
  function showPreview(on){
    if(!on){
      $('album').replaceChildren();
      draft=null;
    }
    form.hidden=on;
    preview.hidden=!on;
    $('marketTitle').textContent=on?'Предпросмотр':'Барахолка';
    $('marketBack').setAttribute('aria-label',on?'Изменить объявление':'К соседям');
    $('marketTopic').hidden=on;
    $('draftNote').hidden=on || !!state.marketEnabled;
    window.scrollTo(0,on?0:formScroll);
    focus(on || !formScroll?$('marketTitle'):$('showListing'));
    reveal(on?preview:form,on?1:-1);
  }
  $('marketBack').onclick=()=>{
    if(busy)return;
    if(!preview.hidden && draft)return showPreview(false);
    if(!preview.hidden)showPreview(false);
    showPage('directory');
    focus($('openMarket'));
  };
  $('editListing').onclick=()=>showPreview(false);

  // The sale and purchase forms remember their own pricing options.
  options('marketKinds','kind',['Продам','Отдам','Куплю'],true);
  form.elements.kind[0].defaultChecked=true;
  const defaults=()=>({
    'Продам':{mode:'exact',value:'',max:''},
    'Куплю':{mode:'to',value:'',max:''}
  });
  let prices=defaults(), previousKind=kind();
  function showPrice(){
    const sale=kind()==='Продам', free=kind()==='Отдам';
    const bargain=mode.querySelector('[value="bargain"]');
    bargain.disabled=bargain.hidden=!sale;
    mode.value=prices[kind()]?.mode||'exact';
    const range=mode.value==='range', skip=free || mode.value==='negotiable';
    $('priceRow').hidden=free;
    $('priceLabel').textContent=sale?'Цена':'Бюджет';
    $('priceLabel').htmlFor=skip?'priceMode':'itemPrice';
    $('modeText').textContent=mode.selectedOptions[0].textContent;
    price.disabled=$('amounts').hidden=skip;
    upper.disabled=upper.parentElement.hidden=!range;
    price.required=!skip;
    upper.required=range;
    const prefix=range || mode.value==='from'?'От':mode.value==='to'?'До':'';
    $('pricePrefix').textContent=prefix;
    price.setAttribute('aria-label',(prefix || $('priceLabel').textContent)+', ₽');
    clearPriceError();
  }
  $('marketKinds').onchange=()=>{
    if(previousKind!==kind()){
      if(prices[previousKind])Object.assign(prices[previousKind],{value:price.value,max:upper.value});
      price.value=prices[kind()]?.value||'';
      upper.value=prices[kind()]?.max||'';
      previousKind=kind();
    }
    showPrice();
    updateDraft();
    $('itemDescription').placeholder=kind()==='Куплю'?'Какая модель и состояние подойдут':'Состояние, размеры, комплектация';
  };
  mode.onchange=()=>{
    const item=prices[kind()];
    if(item.mode==='range'){
      item.low=price.value;
      item.high=upper.value;
      if(mode.value==='to' && upper.value)price.value=upper.value;
    }else if(mode.value==='range'){
      if(item.mode==='to'){
        upper.value=price.value;
        price.value=item.low||'';
      }else{
        if(price.value===item.high && item.low)price.value=item.low;
        upper.value=item.high||'';
      }
    }
    item.mode=mode.value;
    showPrice();
    updateDraft();
  };
  function clearPriceError(){
    for(const input of [price,upper])input.removeAttribute('aria-invalid');
    $('priceError').textContent='';
  }
  function invalid(input,message){
    input.setAttribute('aria-invalid','true');
    $(input.getAttribute('aria-describedby')).textContent=message;
    input.focus();
    input.scrollIntoView({block:'center'});
  }
  // Accept grouped, copied ruble amounts, without silently stripping signs, decimals or extra digits.
  const digits=value=>value.trim().replace(/\s*(?:₽|руб\.?|р\.)$/iu,'').trim();
  function rubles(value){
    const text=digits(value);
    if(!/^(?:[0-9]+|[0-9]{1,3}(?:[ \u00a0\u202f\u2009][0-9]{3})+)$/.test(text))return '';
    return text.replace(/\s/g,'').replace(/^0+(?=[0-9])/,'');
  }
  const pretty=value=>value.replace(/\B(?=(?:[0-9]{3})+(?![0-9]))/g,'\u00a0');
  for(const input of [price,upper]){
    input.oninput=event=>{
      clearPriceError();
      // Leave focus and select-all intact. Remove display separators only during digit edits.
      const edit=event.inputType?.startsWith('delete') ||
        (event.inputType==='insertText' && /^[0-9]$/.test(event.data));
      if(!edit || !input.value.includes('\u00a0'))return;
      const caret=input.value.slice(0,input.selectionStart).replace(/\u00a0/g,'').length;
      input.value=input.value.replace(/\u00a0/g,'');
      input.setSelectionRange(caret,caret);
    };
    input.onblur=()=>{
      const amount=rubles(input.value);
      if(amount && amount.length<=7)input.value=pretty(amount);
    };
  }
  price.onpaste=event=>{
    if(price.selectionStart!==0 || price.selectionEnd!==price.value.length || mode.value==='range')return;
    const text=event.clipboardData?.getData('text')?.trim()||'';
    if(text.length>80)return;
    const range=text.match(/^(?:от\s+)?(.+?)\s*(?:[–—-]|\sдо\s)\s*(.+)$/iu);
    const bound=text.match(/^(от|до)\s+(.+)$/iu);
    if(range && rubles(range[1]) && rubles(range[2])){
      mode.value='range';price.value=range[1];upper.value=range[2];
    }else if(bound && rubles(bound[2])){
      mode.value=bound[1].toLowerCase()==='от'?'from':'to';price.value=bound[2];
    }else return;
    event.preventDefault();
    prices[kind()].mode=mode.value;showPrice();updateDraft();
  };
  title.oninput=()=>{title.removeAttribute('aria-invalid');$('titleError').textContent='';};
  function readPrice(){
    if(kind()==='Отдам')return {amount:'Бесплатно',fields:{}};
    const priceMode=mode.value, fields={priceMode};
    if(priceMode==='negotiable')return {amount:'По договорённости',fields};
    for(const input of priceMode==='range'?[price,upper]:[price]){
      const amount=rubles(input.value);
      if(!input.value.trim())return invalid(input,priceMode==='range'?
        (input===price?'Укажи нижнюю границу.':'Укажи верхнюю границу.'):'Введи сумму или выбери «По договорённости».');
      if(!amount)return invalid(input,'Введи целую сумму в рублях, например 1 500.');
      if(amount==='0')return invalid(input,kind()==='Продам'?'Для бесплатной вещи выбери «Отдам».':'Сумма должна быть больше нуля.');
      if(amount.length>7)return invalid(input,'Максимальная сумма — 9 999 999 ₽.');
      fields[input===price?'price':'priceMax']=amount;
      input.value=pretty(amount);
    }
    if(fields.priceMax && Number(fields.priceMax)<=Number(fields.price)){
      return invalid(upper,'Сумма «До» должна быть больше суммы «От».');
    }
    const prefix={from:'От ',to:'До '}[priceMode]||'';
    const span=fields.priceMax?'–'+pretty(fields.priceMax):'';
    const amount=prefix+pretty(fields.price)+span+' ₽'+(priceMode==='bargain'?', торг':'');
    return {amount,fields};
  }
  showPrice();

  // Decode sequentially to bound memory and strip EXIF before previewing.
  async function jpeg(file){
    const src=URL.createObjectURL(file), image=new Image();
    try{
      image.src=src;
      await image.decode();
      const long=Math.max(image.naturalWidth,image.naturalHeight);
      if(!long || long>20*Math.min(image.naturalWidth,image.naturalHeight))return null;
      const canvas=document.createElement('canvas'), ctx=canvas.getContext('2d');
      let scale=Math.min(1,1600/long);
      for(let attempt=0;attempt<5;attempt++,scale*=.78){
        canvas.width=Math.ceil(image.naturalWidth*scale);
        canvas.height=Math.ceil(image.naturalHeight*scale);
        ctx.fillStyle='#fff';
        ctx.fillRect(0,0,canvas.width,canvas.height);
        ctx.drawImage(image,0,0,canvas.width,canvas.height);
        const data=canvas.toDataURL('image/jpeg',.84);
        if(data.startsWith('data:image/jpeg;') && data.length<=600000)return data;
      }
      throw Error();
    }finally{URL.revokeObjectURL(src);}
  }
  function drawPhotos(selected){
    const tray=$('pictureTray');
    tray.replaceChildren();
    photos.forEach((src,i)=>{
      const tile=document.createElement('div'), cover=document.createElement('button'),
        remove=document.createElement('button'), image=new Image();
      cover.type=remove.type='button';
      image.src=src;image.alt='Фото '+(i+1);
      cover.setAttribute('aria-label',i?'Сделать фото '+(i+1)+' первым':'Открыть первое фото');
      cover.append(image);
      cover.onclick=()=>{
        if(!i)return openPhoto(0);
        photos.unshift(...photos.splice(i,1));
        drawPhotos(0);
        tray.firstElementChild.scrollIntoView({block:'nearest'});
      };
      remove.innerHTML='<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>';
      remove.setAttribute('aria-label','Удалить фото '+(i+1));
      remove.onclick=()=>{
        removed={index:i,src:photos.splice(i,1)[0]};
        $('photoError').textContent='';
        drawPhotos(Math.min(i,photos.length-1));
      };
      tile.append(cover,remove);
      if(!i){
        const badge=document.createElement('span');
        badge.className='coverBadge';
        badge.textContent='Обложка';
        tile.append(badge);
      }
      tray.append(tile);
    });
    $('photoHint').hidden=photos.length<2;
    $('photoUndo').hidden=!removed;
    $('addPhotos').disabled=photos.length===10 || loading;
    $('addPhotos').querySelector('span').textContent=photos.length===10?'Альбом заполнен':photos.length?'Добавить ещё':'Добавить фото';
    $('photoCount').textContent=photos.length?photos.length+' / 10':'До 10 снимков';
    updateDraft();
    if(selected!==undefined)focus(tray.children[selected]?.firstElementChild||$('addPhotos'));
  }
  $('photoUndo').querySelector('button').onclick=()=>{
    const {index,src}=removed;
    photos.splice(index,0,src);
    removed=null;
    drawPhotos(index);
  };
  $('addPhotos').onclick=()=>picker.click();
  picker.onchange=async()=>{
    const files=[...picker.files];
    if(!files.length || loading)return;
    picker.value='';
    loading=true;
    $('showListing').disabled=$('discardListing').disabled=$('addPhotos').disabled=true;
    $('pictureTray').inert=$('photoUndo').inert=true;
    $('photoError').textContent='';
    let failed=0, wide=0, skipped=0;
    for(const [i,file] of files.entries()){
      if(photos.length===10){skipped=files.length-i;break;}
      $('photoCount').textContent='Обработка '+(i+1)+' / '+files.length;
      try{
        const data=await jpeg(file);
        if(data){photos.push(data);removed=null;}
        else wide++;
      }catch{failed++;}
    }
    loading=false;
    $('showListing').disabled=$('discardListing').disabled=false;
    $('pictureTray').inert=$('photoUndo').inert=false;
    $('photoError').textContent=[
      failed?'Не удалось открыть: '+failed+'. Попробуй JPEG или PNG.':'',
      wide?'Слишком вытянутых фото: '+wide+'. Обрежь их и добавь снова.':'',
      skipped?'Лимит — 10 фото. Пропущено: '+skipped+'.':''
    ].filter(Boolean).join(' ');
    drawPhotos();
  };

  let currentPhoto;
  const viewer=$('photoViewer');
  function openPhoto(index){
    const count=preview.hidden?photos.length:$('album').children.length;
    currentPhoto=(index+count)%count;
    $('fullPhoto').src=preview.hidden?photos[currentPhoto]:$('album').children[currentPhoto].firstChild.src;
    $('fullPhoto').alt='Фото '+(currentPhoto+1);
    $('photoNumber').textContent=(currentPhoto+1)+' из '+count;
    $('photoSteps').hidden=count<2;
    if(!viewer.open)viewer.showModal();
  }
  $('closePhoto').onclick=()=>viewer.close();
  viewer.onclose=()=>$('fullPhoto').removeAttribute('src');
  $('prevPhoto').onclick=()=>openPhoto(currentPhoto-1);
  $('nextPhoto').onclick=()=>openPhoto(currentPhoto+1);
  viewer.onkeydown=event=>{
    if(event.key==='ArrowRight')openPhoto(currentPhoto+1);
    if(event.key==='ArrowLeft')openPhoto(currentPhoto-1);
  };
  function clearDraft(){
    form.reset();prices=defaults();previousKind=kind();draft=null;removed=null;photos.length=0;formScroll=0;
    $('photoError').textContent='';
    $('handover').open=false;
    title.oninput();
    $('marketKinds').onchange();
    drawPhotos();
  }
  $('discardListing').onclick=()=>{
    $('discardDialog').returnValue='';
    $('discardDialog').showModal();
  };
  $('discardDialog').onclose=()=>{
    if($('discardDialog').returnValue!=='discard')return;
    clearDraft();
    window.scrollTo(0,0);
    focus($('marketTitle'));
  };
  form.onsubmit=e=>{
    e.preventDefault();
    if(loading || busy)return;
    const name=compact(title.value),me=state.me;
    if(!visibleText(name))return invalid(title,'Напиши, что хочешь '+({'Продам':'продать','Куплю':'купить','Отдам':'отдать'})[kind()]+'.');
    const pricing=readPrice();
    if(!pricing)return;
    formScroll=window.scrollY;
    const description=$('itemDescription').value.split('\n').map(compact).join('\n').trim().replace(/\n{3,}/g,'\n\n');
    const showWing=$('showWing').checked, when=compact($('itemWhen').value);
    draft={kind:kind(),title:name,...pricing.fields,description,when,showWing,wing:me.wing};
    $('postHeading').textContent=pricing.amount+' · '+name;
    $('postDescription').textContent=description;
    const place=meeting();
    $('postPlace').textContent=place?(showWing?'📍 ':'🕒 ')+place:'';
    $('postContact').textContent='Написать · '+(me.username?'@'+me.username:Array.from(me.name).slice(0,60).join(''));
    $('postKind').textContent='#'+kind().toLowerCase();
    const album=$('album');
    album.replaceChildren();
    photos.forEach((src,i)=>{
      const button=document.createElement('button'), image=new Image();
      image.src=src;image.alt='Фото '+(i+1);
      button.setAttribute('aria-label','Открыть фото '+(i+1));
      button.onclick=()=>openPhoto(i);
      button.append(image);album.append(button);
    });
    album.dataset.count=photos.length;
    $('publishedPost').hidden=true;
    $('publish').hidden=!state.marketEnabled;
    $('postNotice').textContent=state.marketEnabled?
      'Участники группы «ЦУ в Диске» увидят пост и ссылку на твой Telegram. После удаления профиля пост останется в группе.':
      'Это черновик. Публикация в топике пока отключена.';
    $('editListing').textContent='Изменить объявление';
    showPreview(true);
  };
  $('publish').onclick=async()=>{
    if(!state.marketEnabled || busy || !draft || preview.hidden)return;
    busy=true;
    $('publish').disabled=$('editListing').disabled=$('marketBack').disabled=true;
    $('postNotice').textContent='Публикуем…';
    try{
      const sent=await api('market',{...draft,confirm:true,photos:photos.map(src=>src.split(',')[1])});
      if(Number.isSafeInteger(sent.messageId) && sent.messageId>0){
        const link=$('publishedPost');
        link.href=$('marketTopic').href.replace(/\d+$/,String(sent.messageId));
        link.hidden=false;
        if(tg)link.onclick=e=>{e.preventDefault();tg.openTelegramLink(link.href);};
      }
      $('postNotice').textContent='Объявление опубликовано в «Барахолке».';
      $('marketTitle').textContent='Опубликовано';
      $('publish').hidden=true;
      clearDraft();
      $('marketBack').setAttribute('aria-label','К соседям');
      $('editListing').textContent='Новое объявление';
    }catch(error){$('postNotice').textContent=error.message;}
    finally{
      busy=false;
      $('publish').disabled=$('editListing').disabled=$('marketBack').disabled=false;
    }
  };
})();
