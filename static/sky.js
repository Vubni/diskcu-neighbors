(() => {
  const rad = Math.PI / 180;
  const {sin, cos, acos, tan, PI} = Math;
  const day = 86400000;
  const clamp = x => Math.min(1, Math.max(0, x));

  // NOAA fractional-year approximation at the dorm, independent of the device zone.
  function sunlight(time) {
    const moscow = time + 3 * 3600000;
    const year = new Date(moscow).getUTCFullYear();
    const start = Date.UTC(year, 0, 1);
    const gamma = 2 * PI * (moscow - start - day / 2) / (Date.UTC(year + 1, 0, 1) - start);
    const offset = 229.18 * (.000075 + .001868*cos(gamma) - .032077*sin(gamma)
      - .014615*cos(2*gamma) - .040849*sin(2*gamma));
    const decl = .006918 - .399912*cos(gamma) + .070257*sin(gamma)
      - .006758*cos(2*gamma) + .000907*sin(2*gamma) - .002697*cos(3*gamma) + .00148*sin(3*gamma);
    const lat = 55.837*rad;
    const noon = 720 + 180 - 4*37.634 - offset;
    const angle = ((moscow % day)/60000 - noon)*rad/4;
    const horizon = acos(cos(90.833*rad)/(cos(lat)*cos(decl)) - tan(lat)*tan(decl));
    const altitude = 90 - acos(sin(lat)*sin(decl) + cos(lat)*cos(decl)*cos(angle))/rad;
    const dayArc = clamp((angle+horizon)/(2*horizon));
    const nightArc = clamp(((angle + 2*PI)%(2*PI) - horizon)/(2*(PI-horizon)));
    return {altitude, morning:angle<0, dayArc, nightArc};
  }

  // Mean elongation corrected for the largest periodic terms. The orbit on
  // the card is illustrative; the illuminated limb follows the calendar.
  function moonShape(time) {
    const days = time/day - 10957.5;
    const d = (297.8502 + 12.19074912*days)*rad;
    const m = (357.5291 + .98560028*days)*rad;
    const a = (134.9634 + 13.06499295*days)*rad;
    const phase = d + rad*(6.289*sin(a) - 1.916*sin(m) + 1.274*sin(2*d-a)
      + .658*sin(2*d) + .214*sin(2*a) - .186*sin(m));
    const shadow = cos(phase);
    const waxing = sin(phase)>0 ? 1 : 0;
    const radius = Math.abs(shadow)*22;
    return {
      fraction:(1-shadow)/2,
      path:'M0 -22 A22 22 0 0 '+waxing+' 0 22 A'+radius+' 22 0 0 '+
        (shadow>0 ? 1-waxing : waxing)+' 0 -22Z'
    };
  }

  // The stops span the actual daylight interval, including short winter days.
  const daylightStops = [
    [0,    'sunrise',    '#f49a91','#f78272','#df5f58','#ffd789'],
    [.065, 'early',      '#ffd3b4','#ffa38a','#f97973','#ffe299'],
    [.16,  'morning',    '#ffdfb4','#ffb883','#fa8865','#fff0ad'],
    [.32,  'lateMorning','#ffcf9f','#ffaa73','#fd7655','#fff1b7'],
    [.5,   'day',        '#ffc69f','#ff976f','#ff6944','#ffebae'],
    [.68,  'afternoon',  '#ffd49b','#ffad69','#fa7046','#ffedac'],
    [.82,  'golden',     '#ffbd8b','#ff9156','#ee584b','#ffe28c'],
    [.91,  'sunset',     '#ffa290','#ff795f','#d84551','#ffd787'],
    [1,    'horizon',    '#e88a97','#ff7765','#c64852','#ffbb6b']
  ];
  const night = ['#151c35','#313b65','#825376'];
  const wingColors = {
    brick:['#411a2e','#d86540'],roof:['#15264c','#8d9496'],trim:['#959cda','#ffecda'],
    glass:['#101329','#39434b'],window:['#ffda88','#37454f']
  };
  function color(from,to,t,shade=null,glow=1) {
    const value=(hex,i)=>parseInt(hex.slice(i,i+2),16);
    return 'rgb('+[1,3,5].map(i=>{
      const channel=value(from,i)*(1-t)+value(to,i)*t;
      return Math.round(shade ? value(shade,i)*(1-glow)+channel*glow : channel);
    }).join(',')+')';
  }
  const hero = document.querySelector('.hero');
  const sky = hero.querySelector('.diskSky');
  const moon = sky.querySelector('.moon');
  const sun = sky.querySelector('.sun');
  const stars = sky.querySelector('.nightSky');
  const weatherButton = document.getElementById('weatherButton');
  const weatherDetails = document.getElementById('weatherDetails');
  const precip = hero.querySelector('.skyPrecip');
  const labels = {clear:'Ясно',clouds:'Переменная облачность',overcast:'Пасмурно',
    rain:'Дождь',snow:'Снег',fog:'Туман',storm:'Гроза'};
  let weather, sceneTime;
  function conditions({code,clouds}){
    if(code>=95)return 'storm';
    if((code>=71 && code<=77) || code===85 || code===86)return 'snow';
    if((code>=51 && code<=67) || (code>=80 && code<=82))return 'rain';
    if(code===45 || code===48)return 'fog';
    if(code===3 || clouds>=85)return 'overcast';
    if(code===1 || code===2 || clouds>=20)return 'clouds';
    return 'clear';
  }

  // Two repeated tiles per layer keep the falling particles continuous.
  function precipitation(kind){
    precip.replaceChildren();
    if(!['snow','rain','storm'].includes(kind))return;
    const snow=kind==='snow';
    const element=(tag,attrs)=>{
      const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
      for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);
      return el;
    };
    for(let layer=0;layer<2;layer++){
      const svg=element('svg',{viewBox:'0 0 400 352',preserveAspectRatio:'none'});
      const group=element('g',{opacity:layer ? .92 : .65,fill:'#fff',stroke:'#fff'});
      let seed=52+layer;
      const random=()=>((seed=seed*16807%2147483647)/2147483647);
      const count=(kind==='storm'?96:72)-layer*31;
      for(let i=0;i<count;i++){
        const x=random()*400,y=random()*176, opacity=.43+random()*.56;
        group.append(snow?element('circle',{cx:x,cy:y,r:random()*.8+layer*.8+.6,stroke:'none',opacity}):
          element('path',{d:'M'+x+' '+y+'v'+(5+random()*9),'stroke-width':layer?1.35:.85,'stroke-linecap':'round',opacity}));
      }
      const repeat=group.cloneNode(true);
      repeat.setAttribute('transform','translate(0 176)');
      svg.append(group,repeat);
      precip.append(svg);
    }
  }

  function clockLabel(time){
    return new Date(time+10800000).toISOString().slice(11,16);
  }
  function sunTimes(time){
    const midnight=Math.floor((time+10800000)/day)*day-10800000;
    return [true,false].map(rising=>{
      let lo=rising?0:720, hi=rising?720:1440;
      while(hi-lo>1){
        const t=Math.floor((lo+hi)/2);
        if((sunlight(midnight+t*60000).altitude>=-.833)===rising)hi=t;
        else lo=t;
      }
      return clockLabel(midnight+hi*60000);
    });
  }
  function showDetails(){
    const [rise,set]=sunTimes(sceneTime);
    document.getElementById('sunriseTime').textContent=rise;
    document.getElementById('sunsetTime').textContent=set;
    document.getElementById('weatherSummary').textContent=weatherButton.textContent+'C · '+labels[hero.dataset.weather];
    document.getElementById('weatherTime').textContent='Расчёт на '+clockLabel(weather.time*1000)+' по Москве';
  }
  weatherButton.onclick=()=>{
    if(!weather)return;
    showDetails();
    weatherDetails.showModal();
  };
  weatherDetails.addEventListener('click',event=>{
    if(event.target!==weatherDetails)return;
    const box=weatherDetails.getBoundingClientRect();
    if(event.clientX<box.left || event.clientX>box.right || event.clientY<box.top || event.clientY>box.bottom)weatherDetails.close();
  });
  const cloudColors={
    default:[['#10192f','#34425c','#69617b'],['#dae6f1','#a8bccf','#8294a8']],
    snow:[['#182339','#334567','#66759b'],['#dce6f5','#aecbe4','#8ca5c3']],
    storm:[['#13152e','#393859','#786781'],['#bbc4d7','#8191ab','#62617a']]
  };
  function cloudLight(altitude){
    const [dim,bright]=cloudColors[hero.dataset.weather]||cloudColors.default;
    const t=clamp(.5+(altitude+.833)/10);
    const colors=dim.map((v,i)=>color(v,bright[i],t));
    hero.style.setProperty('--cloud-sky','linear-gradient(145deg,'+colors.join(',')+')');
  }
  function setWeather(sample){
    const kind=sample?conditions(sample):'';
    if(kind!==hero.dataset.weather)precipitation(kind);
    weather=sample;
    weatherButton.hidden=!sample;
    if(!sample){
      delete hero.dataset.weather;
      hero.style.removeProperty('--overcast');
      if(weatherDetails.open)weatherDetails.close();
      return;
    }
    hero.dataset.weather=kind;
    if(sceneTime!=null)cloudLight(sunlight(sceneTime).altitude);
    const coverage=kind==='clear'?0:kind==='clouds' ? .12+sample.clouds*.0035 : .94;
    hero.style.setProperty('--overcast',coverage);
    const degrees=Math.round(sample.temperature);
    weatherButton.textContent=(degrees>0?'+':'')+String(degrees).replace('-','−')+'°';
    weatherButton.setAttribute('aria-label','Погода в Диске, '+labels[kind]+', '+weatherButton.textContent+'C. Восход и закат');
    if(weatherDetails.open)showDetails();
  }

  function paint(time) {
    sceneTime=time;
    const {altitude:h, morning, dayArc, nightArc} = sunlight(time);
    if(weather)cloudLight(h);
    const dark = h < -.833;
    const edge=morning?['#543763','#815375','#ffa084']:['#502c54','#89435c','#ff9368'];
    const horizon=morning?daylightStops[0]:daylightStops[daylightStops.length-1];
    const glow=clamp(.5+(h+.833)/3.6);
    let stops;
    if(dark){
      const t=clamp((-2.633-h)/7.2);
      stops=edge.map((v,i)=>glow>0 ? color(v,horizon[i+2],glow) : color(v,night[i],t));
      hero.dataset.sky=t===1?'night':morning?'dawn':'dusk';
    }else{
      const i=daylightStops.findIndex(stop=>stop[0]>dayArc);
      const right=i<0?daylightStops.length-1:i;
      const a=daylightStops[right-1], b=daylightStops[right];
      const t=(dayArc-a[0])/(b[0]-a[0]);
      stops=edge.map((v,i)=>color(a[i+2],b[i+2],t,v,glow));
      sun.setAttribute('fill',color(a[5],b[5],t));
      hero.dataset.sky=dayArc>=.91?'sunset':dayArc>=.42 && dayArc<.58?'day':(t<.5?a:b)[1];
    }
    stars.style.opacity=moon.style.opacity=clamp((-.833-h)/3);
    sun.style.opacity=clamp((h+.833)/.7);
    hero.dataset.light = dark ? 'night' : 'day';
    hero.style.backgroundImage = 'linear-gradient(142deg,'+stops[0]+' 5%,'+stops[1]+' 51%,'+stops[2]+' 95%)';
    const daylight = clamp((h+4)/9);
    hero.style.setProperty('--lit',daylight);
    for(const [key,[dim,bright]] of Object.entries(wingColors)){
      hero.style.setProperty('--'+key,color(dim,bright,daylight));
    }
    hero.dataset.facade = daylight===0 ? 'night' : daylight===1 ? 'day' : 'twilight';
    const x = 53 + 60*dayArc - 15*clamp(2*dayArc-1)**2;
    const y = 93 - 32*sin(PI*dayArc) + 22*clamp(1-3*dayArc)**2 - 5*clamp(2*dayArc-1)**2;
    sun.setAttribute('cx',x);
    sun.setAttribute('cy',y);
    sun.setAttribute('r',38 + 10*sin(PI*dayArc));
    const shape = moonShape(time);
    const mx = 49 + 36*nightArc, my = 59 - 26*sin(PI*nightArc);
    moon.setAttribute('transform','translate('+mx+' '+my+') rotate(-14)');
    moon.querySelector('path').setAttribute('d',shape.path);
    moon.querySelector('circle').setAttribute('opacity',shape.fraction<.005 ? 0 : .10);
    for(const star of stars.children){
      const dx=Number(star.dataset.x ?? star.getAttribute("cx"))-mx, dy=Number(star.dataset.y ?? star.getAttribute("cy"))-my;
      star.setAttribute('opacity',clamp((Math.hypot(dx,dy)-26)/9));
    }
  }
  let timer, last;
  let nextFetch=0, fetching=false;
  async function updateWeather(now){
    if(weather && now>=weather.time*1000+2700000)setWeather(null);
    if(fetching || now<nextFetch || hero.hidden)return;
    fetching=true;
    const request=new AbortController();
    const timeout=setTimeout(()=>request.abort(),5500);
    try{
      const response=await fetch('/weather',{credentials:'omit',signal:request.signal});
      if(!response.ok)return;
      const data=await response.json();
      const age=Date.now()-data.time*1000;
      if(Number.isFinite(data.temperature) && Number.isInteger(data.code) && Number.isFinite(data.clouds)
          && age>=-300000 && age<2700000)setWeather(data);
    }catch{
      // Keep local daylight and the last usable sample during outages.
    }finally{
      clearTimeout(timeout);
      fetching=false;
      nextFetch=Date.now()+(weather?900000:120000);
    }
  }

  function refresh(event){
    clearTimeout(timer);
    if(document.hidden)return;
    const now=Date.now();
    const step=10000;
    const moving=!event && last!=null && Math.abs(now-last-step)<1000;
    sky.style.setProperty('--travel',moving ? step+'ms' : '0s');
    paint(now);
    updateWeather(now);
    last=now;
    timer=setTimeout(refresh,step);
  }
  document.addEventListener('visibilitychange',refresh);
  window.addEventListener('pageshow',refresh);
  window.addEventListener('pagehide',()=>clearTimeout(timer));
  refresh();
})();
