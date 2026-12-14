// Vector geometry traced from the floor plans of buildings A, B and D.
const buildingMap = (() => {
  const sections=['Левая часть','Центр','Правая часть'];
  const layouts={
    2:[
      [['201.a','201.b','202'],['203.b','203.a','204.b','204.a']],
      [['208.a','208.b','210.a','210.b','212.a','212.b'],['205.b','205.a','206.b','206.a','207.b','207.a','209.b','209.a','211.b','211.a','213','214.b','214.a','215.b','215.a']],
      [['220.b','220.a','218'],['219.a','219.b','217.a','217.b','216.a','216.b']]
    ],
    5:[
      [['501.b','501.a','504.b','504.a','505.b','505.a'],['502.a','502.b','503']],
      [['509.a','509.b','511.a','511.b','513.a','513.b'],['506.b','506.a','507.b','507.a','508.b','508.a','510.b','510.a','512.b','512.a','514','515.b','515.a','516.b','516.a']],
      [['521.b','521.a','519'],['520.a','520.b','518.a','518.b','517.a','517.b']]
    ]
  };
  // The duplicate .a labels on the photos of 3 and 4 are resolved using
  // block 01 as paired on floor 5 and the position of its shared entry.
  for(const floor of [3,4]){
    layouts[floor]=layouts[5].map(section=>section.map(side=>side.map(room=>floor+room.slice(1))));
  }
  // One coordinate system per building. The room numbers belong to each floor.
  const typicalA={w:1000,h:501,rooms:{
        "506.b":[[69,435],[120,435],[120,488],[69,488]],
        "506.a":[[120,435],[183,435],[183,488],[120,488]],
        "507.b":[[183,435],[246,435],[246,488],[183,488]],
        "507.a":[[246,435],[302,435],[302,488],[246,488]],
        "508.b":[[302,435],[354,435],[354,488],[302,488]],
        "508.a":[[354,435],[416,435],[416,488],[354,488]],
        "510.b":[[416,435],[478,435],[478,488],[416,488]],
        "510.a":[[478,435],[530,435],[530,488],[478,488]],
        "512.b":[[530,435],[581,435],[581,488],[530,488]],
        "512.a":[[581,435],[645,435],[645,488],[581,488]],
        "514":[[645,435],[701,435],[701,488],[645,488]],
        "515.b":[[701,435],[754,435],[754,488],[701,488]],
        "515.a":[[754,435],[818,435],[818,488],[754,488]],
        "516.b":[[818,435],[882,435],[882,488],[818,488]],
        "516.a":[[882,435],[933,435],[933,488],[882,488]],
        "509.a":[[360,264],[423,264],[423,318],[360,318]],
        "509.b":[[423,264],[473,264],[473,318],[423,318]],
        "511.a":[[473,264],[526,264],[526,318],[473,318]],
        "511.b":[[526,264],[588,264],[588,318],[526,318]],
        "513.a":[[588,264],[640,264],[640,318],[588,318]],
        "513.b":[[640,264],[702,264],[702,318],[640,318]],
        "501.b":[[13,12],[78,12],[78,39],[66,39],[66,70],[13,70]],
        "501.a":[[13,70],[66,70],[66,128],[13,128]],
        "504.b":[[13,128],[66,128],[66,186],[13,186]],
        "504.a":[[13,186],[66,186],[66,242],[13,242]],
        "505.b":[[13,242],[66,242],[66,297],[13,297]],
        "505.a":[[13,297],[66,297],[66,326],[95,326],[95,309],[113,309],[113,355],[13,355]],
        "502.a":[[149,13],[237,13],[237,70],[185,70],[185,39],[149,39]],
        "502.b":[[185,70],[237,70],[237,128],[185,128]],
        "503":[[185,128],[237,128],[237,183],[185,183]],
        "521.b":[[766,13],[853,13],[853,40],[817,40],[817,70],[766,70]],
        "521.a":[[766,70],[817,70],[817,128],[766,128]],
        "519":[[766,128],[817,128],[817,180],[766,180]],
        "520.a":[[927,13],[989,13],[989,69],[937,69],[937,40],[927,40]],
        "520.b":[[937,69],[989,69],[989,128],[937,128]],
        "518.a":[[937,128],[989,128],[989,193],[937,193]],
        "518.b":[[937,193],[989,193],[989,245],[937,245]],
        "517.a":[[937,245],[989,245],[989,298],[937,298]],
        "517.b":[[888,304],[906,304],[906,327],[937,327],[937,298],[989,298],[989,355],[888,355]]
  }};
  function addressedPlan(template,level,blockOffset=0,skipBlock=0){
    const rooms={};
    for(const [address,points] of Object.entries(template.rooms)){
      const [num,side]=address.split('.');
      const block=Number(num)%100;
      if(block===skipBlock)continue;
      const number=level*100+block+blockOffset;
      rooms[side?number+'.'+side:number]=points;
    }
    return {w:template.w,h:template.h,rooms,blockOffset};
  }
  // The unnumbered games area on A2 occupies the first pair on the upper floors.
  const atlas={2:addressedPlan(typicalA,2,-1,1),3:addressedPlan(typicalA,3),
               4:addressedPlan(typicalA,4),5:typicalA};
  function bounds(points) {
    const x = points.map(p=>p[0]), y = points.map(p=>p[1]);
    return {x:Math.min(...x), y:Math.min(...y), X:Math.max(...x), Y:Math.max(...y)};
  }
  const blocksByPlan=new WeakMap();
  const wallsByPlan=new WeakMap();
  function floorBlocks() {
    const plan=planData().atlas[floor];
    if(blocksByPlan.has(plan))return blocksByPlan.get(plan);
    const blocks = new Map();
    for (const [room,points] of Object.entries(plan.rooms)) {
      const num = room.split('.')[0];
      if (!blocks.has(num)) blocks.set(num,[]);
      blocks.get(num).push({room,points,...bounds(points)});
    }
    blocksByPlan.set(plan,blocks);
    return blocks;
  }
  // Architectural strokes use the rectified photograph's coordinate system.
  const outlineA=[[6,6],[243,6],[243,184],[211,184],[211,256],[791,256],[791,184],[760,184],[760,7],[994,7],[994,494],[7,494]];
  function entryDirection(room) {
    if(building==='A' && floor===1){
      const block=Number(room.split('.')[0]);
      return block<=104?'top':block===109?'right':'left';
    }
    if(building==='D'){
      const {entries,atlas}=planData();
      return entries[floor][Number(room.split('.')[0])%100]??(atlas[floor].rooms[room][0][1]<630?'bottom':'top');
    }
    if(building==='B'){
      const block=Number(room.split('.')[0])%100;
      if(block===2)return 'left';
      if(block<=4)return 'right';
      return planData().atlas[floor].rooms[room][0][1]<buildingB.hallY?'bottom':'top';
    }
    const groups=planData().layouts[floor];
    for(let wing=0;wing<3;wing++)for(let side=0;side<2;side++){
      if(!groups[wing][side].includes(room))continue;
      if(wing===1)return side?'top':'bottom';
      if(wing===0 && floor===2)return side?'right':'left';
      return side?'left':'right';
    }
  }
  function footprint(plan){
    return (plan.outline||planData().outline).map(p=>p.join(',')).join(' ');
  }
  function architecture(plan) {
    if(wallsByPlan.has(plan))return wallsByPlan.get(plan);
    const walls=[],windows=[],doors=[],cores=[];
    for(const rooms of floorBlocks().values()){
      const entry=entryDirection(rooms[0].room);
      const vertical=entry==='left'||entry==='right';
      const direction=(entry==='right'||entry==='bottom')?1:-1;
      const vertices=rooms.flatMap(r=>r.points);
      const block=bounds(vertices);
      rooms.forEach((room,i)=>{
        const points=room.points;
        const candidates=points.map(([x,y],j)=>{
          const [X,Y]=points[(j+1)%points.length];
          return {x,y,X,Y,j,len:Math.hypot(X-x,Y-y),axis:vertical?x:y,along:vertical?x===X:y===Y};
        }).filter(e=>e.along && e.len>=16).sort((a,b)=>direction*(b.axis-a.axis)||b.len-a.len);
        const door=candidates[0];
        points.forEach(([x,y],j)=>{
          const [X,Y]=points[(j+1)%points.length];
          if(j!==door.j){walls.push(`M${x} ${y}L${X} ${Y}`);return}
          const len=door.len, dx=(X-x)/len,dy=(Y-y)/len;
          const t=len*(rooms.length===2?(i?.37:.63):.52);
          const gap=Math.min(11,len*.42);
          const ax=x+dx*(t-gap/2),ay=y+dy*(t-gap/2),bx=ax+dx*gap,by=ay+dy*gap;
          walls.push(`M${x} ${y}L${ax} ${ay}M${bx} ${by}L${X} ${Y}`);
          const nx=vertical?-direction:0,ny=vertical?0:-direction;
          doors.push(`M${ax} ${ay}l${nx*gap} ${ny*gap}Q${bx+nx*gap} ${by+ny*gap} ${bx} ${by}`);
        });
        const edge=candidates.at(-1),cx=(edge.x+edge.X)/2,cy=(edge.y+edge.Y)/2;
        windows.push(vertical?`M${cx} ${cy-7}v14`:`M${cx-7} ${cy}h14`);
      });
    
      if(building==='D' || (building==='A' && floor===1))continue;
      const [left,,cross,right]=planData().landmarks[floor].hall;
      const spine=vertical?(block.x<plan.w/2?left:right):cross;
      // The two ends of a stepped block meet the hallway at different depths.
      // Anchor each return to its actual wall, not the protruding corner.
      const lo=vertical?block.y:block.x,hi=vertical?block.Y:block.X,mid=(lo+hi)/2;
      const edge=spine-direction*9;
      const pt=(axis,t)=>vertical?`${axis} ${t}`:`${t} ${axis}`;
      const end=t=>{
        const coords=vertices.filter(p=>p[vertical?1:0]===t).map(p=>p[vertical?0:1]);
        return pt(direction>0?Math.max(...coords):Math.min(...coords),t);
      };
      cores.push(`M${end(lo)}L${pt(edge,lo)}L${pt(edge,mid-6)}M${pt(edge,mid+6)}L${pt(edge,hi)}L${end(hi)}`);
    }
    const marks=planData().landmarks[floor];
    const svg=`<g pointer-events="none" fill="none" stroke-linejoin="round" stroke-linecap="round">
      <path d="${cores.join(' ')}" stroke="var(--map-partition)" stroke-width="1.8"/>
      <path class="planLines" d="${walls.join(' ')} ${marks.partitions||''}" stroke="var(--map-wall)" stroke-width="2.2"/>
      ${(marks.columns||[]).map(([x,y,w,h])=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="var(--map-wall)"/>`).join('')}
      <path d="${windows.join(' ')}" stroke="var(--map-window)" stroke-width="2.2"/>
      <path d="${doors.join(' ')}" stroke="var(--map-door)" stroke-width="1"/>
      <polygon class="planShell" points="${footprint(plan)}" stroke="var(--map-shell)" stroke-width="4.5"/>
    </g>`;
    wallsByPlan.set(plan,svg);
    return svg;
  }
  function area(room,fill) {
    return `<polygon points="${room.points.map(p=>p.join(',')).join(' ')}" fill="${fill}"/>`;
  }
  // Outer wall, room-side wall, WC partition, service shaft, corridor face,
  // back of the WC, facade. Coordinates are traced on each rectified floor.
  const kitchenCorners=[[14,69,34,59,391,413,488],[987,933,967,941,393,414,488]];
  function kitchenCorner(kind,coords,index,rotate){
    const [outer,inner,partition,shaft,top,back,bottom]=coords;
    const sign=Math.sign(inner-outer), w=Math.abs(inner-outer), h=bottom-top;
    const a=Math.abs(partition-outer), b=Math.abs(shaft-outer), d=back-top;
    const wc=kind==='wc';
    const surface=wc?`M${a} 0H${b}V${d}H${a}Z`:`M0 0H${a}V${d}H${w}V${h}H0Z`;
    const walls=wc?`M${a+3} 0H${a}V${d}H${b}V0H${a+15} M${b} 0H${w}V${d}H${b}`:
      `M4 0H0V${h}H${w}V${d}H${a}V${d+10} M${a} ${d}V0H${a-3}`;
    const cx=wc?(a+b)/2:w/2, cy=wc?d/2:(h+d)/2;
    const size=wc?Math.min(17,b-a-5,d-5):32;
    const type=placeTypes[kind];
    return `<g role="button" tabindex="0" aria-label="${placeLabel(kind,index)}" data-place="${kind}" data-place-index="${index}" class="${type.className}" transform="translate(${outer} ${top})">
      <g transform="scale(${sign} 1)"><path d="${surface}" fill="var(--landmark-area)"/>
        <path d="${walls}" fill="none" stroke="var(--map-wall)" stroke-width="2.2" stroke-linejoin="round"/></g>
      <g transform="translate(${sign*cx} ${cy}) rotate(${rotate?-90:0}) scale(${size/24}) translate(-12 -12)">
        <rect width="24" height="24" rx="5" class="mapLandmarkIcon"/>${placeIcon(type)}</g></g>`;
  }
  // Kitchen and coworking placements on 3 and 5 are from the campus map.
  const commonAreasA={stairs:[[143,231,51,78],[810,231,48,78]],
    partitions:[
      'M143 231V183H211V231H143 M143 231V309H161 M185 309H202V231',
      'M202 315V309H253V323 M247 256V281 M253 344V360H143V328H202V360 M232 354V360',
      'M791 184H858V231H791 M858 231V309H841 M819 309H803V231',
      'M803 315V309H751V323 M758 256V281 M751 344V360H858V328H803V360 M773 354V360'
    ].join(' '),
    lifts:[[202,315,30,39],[773,315,30,39]],hall:[128,63,375,874],
    kitchen:[[14,391,55,97],[933,393,54,95]],wc:[[34,391,25,22],[941,393,26,21]],
    coworking:[[302,264,57,92]]};
  const landmarks={2:{...commonAreasA,play:[[13,12,100,116]]},
                   3:commonAreasA,4:commonAreasA,5:commonAreasA};
  const rectangle=(x,y,X,Y)=>[[x,y],[X,y],[X,Y],[x,Y]];
  const firstA={w:typicalA.w,h:typicalA.h,outline:[
    [6,6],[242,6],[242,181],[209,181],[209,260],[413,260],[413,211],[481,211],[481,257],
    [518,257],[518,211],[586,211],[586,260],[754,260],[754,7],[994,7],[994,494],
    [795,494],[795,476],[780,476],[780,494],[6,494]
  ],rooms:{
    '101':rectangle(581,439,698,488), '102':rectangle(706,440,771,488),
    '103':rectangle(799,435,864,488), '104':rectangle(936,398,988,488),
    '105':rectangle(932,310,988,359), '106':rectangle(938,188,988,248),
    '107':rectangle(944,130,988,184),
    '108.a':[[925,12],[988,12],[988,73],[936,73],[936,49],[925,49]],
    '108.b':rectangle(938,76,988,124),
    '109.a':rectangle(764,76,818,121),
    '109.b':[[764,12],[852,12],[852,40],[820,40],[820,72],[764,72]]
  }};
  const basementA={w:typicalA.w,h:typicalA.h,outline:[
    [6,6],[245,6],[245,185],[213,185],[213,257],[788,257],[788,186],[758,186],
    [758,7],[994,7],[994,350],[988,350],[988,386],[994,386],[994,494],[7,494]
  ],rooms:{}};
  const firstAPlaces={
    columns:[[411,337,12,16],[467,337,12,16],[528,337,12,16],[411,401,12,16],[528,401,12,16]],
    stairs:[[28,216,78,19],[146,239,41,79],[793,134,54,30],[813,242,42,76],[887,458,41,31]],
    lifts:[[196,312,35,44],[761,312,36,44]],
    corridorPath:[
      'M122 84V375H966 M878 87V375 M800 85H949 M878 145H945 M878 261H952 M878 283H954 M878 332H922',
      'M122 161H94 M122 204H143 M122 231H106 M122 272H103 M122 375H9 M122 375V350',
      'M317 375V310H674 M501 310V222 M560 310V375 M175 261V237H209 M157 317H175V263',
      'M811 281V245H781 M825 282V314H846 M618 375V439 M787 375V486 M855 375V435 M907 375V430'
    ].join(' '),
    partitions:[
      'M91 6V149H6 M6 82H91 M137 6V69 M137 90V124H242',
      'M6 188H105 M6 238H108V267 M6 305H106V343H6 M68 305V343 M85 305V322',
      'M141 124V194H180V181H209 M141 217V356H196 M141 228H201V279 M193 318V356',
      'M209 260V287H237 M413 211V264H424 M445 252V265H481 M518 211V260H552 M571 260H586',
      'M231 356H298V343 M316 343H415V374 M552 374V343H603 M623 343H694V356H761 M754 260V288H729 M804 228V356H852V228 M804 324H852',
      'M6 417H44V398 M44 417V494 M181 390V448H245 M245 390V494 M300 398V494 M6 390H32 M58 390H105 M131 390H273 M298 390H354',
      'M300 433H359V445 M359 432V416 M377 390V439H356 M415 391V407 M444 405H540 M545 390H589 M630 390H774 M799 390H843 M876 390H916',
      'M509 405V418H534 M543 494V450H581 M581 390V494 M581 419H606 M644 439V413H697 M701 390V494',
      'M706 398H762V421H727 M799 396H855V422 M799 396V435 M855 435H869',
      'M869 390V494 M890 390V451H936 M890 417H906V451 M928 488H936',
      'M818 121H858V101H842 M858 101V76H837 M858 76H905 M889 7V65H925 M915 124H938V101H919V124',
      'M754 129H858 M787 164H853V192 M787 164V228H852V207 M889 156H920V184H944 M920 184V229 M889 190H920 M889 208V229H920',
      'M889 248H988 M912 279H988 M890 310H932 M890 318V359H932'
    ].join(' ')
  };
  const basementAPlaces={
    stairs:[[38,217,72,22],[146,265,43,82],[790,116,65,43],[811,270,43,81],[876,460,49,26]],
    luggage:[[767,12,221,81]],laundry:[[770,391,79,98]],
    corridorPath:[
      'M124 101V374H960V455 M875 92V374 M875 106H799V153 M875 245H817V293',
      'M124 162H95 M124 216H146 M124 246H168V265 M124 265H12 M124 374H55V342',
      'M277 374V340 M489 374V344 M613 374V344 M738 374V343',
      'M81 374V440 M279 374V435 M338 374V410 M490 374V432 M622 374V433',
      'M853 374V460H807 M875 154H909 M875 203H908 M875 268H910 M875 333H908'
    ].join(' '),
    partitions:[
      'M95 6V148H76 M61 46V124 M6 148H49V175H95 M146 6V93 M142 124H245',
      'M6 212H111 M6 249H110 M6 285H110 M6 316H110 M6 356H44 M66 356H110V285 M54 285V316',
      'M145 124V194 M145 179H180V124 M145 229H213 M141 257V358H198V257 M141 257H156 M179 257H213',
      'M198 300H244V354H263 M232 257V288H214 M251 257V302H284 M284 257V307H313 M299 307V354H289 M299 354H359V257',
      'M359 354H478 M478 257V313H500V354H600 M625 257V354H644V305H811 M702 305V354H725 M750 354H805 M757 305V354 M644 354H702',
      'M6 441H71V388 M6 388H71 M91 388H265 M175 448V494 M264 388V494',
      'M296 494V390H326 M296 414H326 M350 390H478 M410 390V494 M501 390H610 M529 409V494 M584 428V494',
      'M633 390H697V494 M697 390H770 M708 410H770 M770 390V455 M697 485H770',
      'M790 159V224H857V210 M790 159H856V193 M790 248H858 M858 259V354H811',
      'M890 126H994 M890 126V143 M890 165V178H994 M888 224V251H994 M886 283H994 M887 283V315 M887 344V351H988',
      'M871 390V458H933V494 M871 390H949 M971 390H994'
    ].join(' ')
  };
  // B2–B5 have the same room outlines and numbering on the supplied plans.
  const typicalB={w:1240,h:750,rooms:{
    '401.b':[[16,16],[153,16],[153,66],[105,66],[105,110],[16,110]],
    '401.a':rectangle(16,110,105,188),
    '402.a':[[268,16],[376,16],[376,110],[283,110],[283,68],[268,68]],
    '402.b':rectangle(283,110,376,188),
    '403.b':rectangle(16,188,105,268),
    '403.a':rectangle(16,268,105,365),
    '404.b':rectangle(16,365,110,449),
    '404.a':rectangle(16,449,110,535),
    '405.b':rectangle(16,643,129,732),
    '405.a':rectangle(129,643,214,732),
    '406.b':rectangle(214,643,315,732),
    '406.a':rectangle(315,643,392,732),
    '407.b':rectangle(392,643,464,732),
    '407.a':rectangle(464,643,558,732),
    '408.b':rectangle(558,643,647,732),
    '408.a':rectangle(647,643,728,732),
    '410.b':rectangle(728,643,802,732),
    '410.a':rectangle(802,643,892,732),
    '412.b':rectangle(892,643,982,732),
    '412.a':rectangle(982,643,1054,732),
    '414.b':rectangle(1054,643,1137,732),
    '414.a':[[1137,643],[1175,643],[1175,598],[1222,598],[1222,732],[1137,732]],
    '409.a':rectangle(646,398,735,477),
    '409.b':rectangle(735,398,806,477),
    '411.a':rectangle(806,398,882,477),
    '411.b':rectangle(882,398,974,477),
    '413.a':rectangle(1060,398,1127,477),
    '413.b':[[1127,398],[1222,398],[1222,492],[1175,492],[1175,477],[1127,477]]
  }};
  const firstB={
    w:typicalB.w,h:typicalB.h,rooms:{},
    outline:[[14,56],[38,56],[38,12],[200,12],[200,56],[370,56],[370,448],[535,448],[535,402],
             [980,402],[980,360],[1050,360],[1050,402],[1226,402],[1226,736],[14,736]]
  };
  const bLevels=[2,3,4,5];
  const buildingB={
    hallY:560,
    sectionBounds:[[0,558],[554,976],[890,1240]],
    layout:[
      [['201.b','201.a','202.a','202.b','203.b','203.a','204.b','204.a'],['205.b','205.a','206.b','206.a','207.b','207.a']],
      [['209.a','209.b','211.a','211.b'],['208.b','208.a','210.b','210.a']],
      [['213.a','213.b'],['212.b','212.a','214.b','214.a']]
    ],
    places:{
      hall:[201,124,560,1140],
      stairs:[[315,449,112,89],[984,398,67,142]],
      lifts:[[273,308,46,49],[329,375,47,70]],
      kitchen:[[556,398,88,146]],wc:[[556,521,32,28]],coworking:[[224,188,152,82]],
      corridorPath:'M105 102H283 M201 102V560 M94 560H1140 M201 509H315 M602 560V544 M1018 560V540',
      partitions:[
        'M224 270H380 M224 270V301 M224 330V357H273 M319 357H380 M329 357V375 M376 375H380 M427 448V542H506 M533 542H556 M493 448V510 M224 449H315 M16 597H66V627 M224 535H315 M243 357V327H273 M984 540V551H1005 M1031 551H1051V540',
        'M210 16H268 M225 16V76H268 M105 129H156V188 M132 129V188 M105 152H132 M236 188V131H283 M236 161H283',
        'M105 213H152V242H105 M105 314H147V365 M110 386H154V424H110 M110 483H154V535',
        'M646 503H690V551 M764 477V514H806 M806 514H848V477 M924 551V519H974 M1060 516H1102V477',
        'M1222 492V535H1175 M1175 598V573H1222 M1054 604H1112V643',
        'M154 643V602H214 M214 602H270V643 M336 643V604H392 M392 604H440V643',
        'M507 643V604H558 M558 604H606V643 M678 643V604H728 M728 604H774V643',
        'M843 643V604H892 M892 604H938V643 M1012 643V604H1054'
      ].join(' ')
    },
    firstPlaces:{
      hall:[185,74,560,1140],
      stairs:[[41,15,156,38],[307,449,104,89],[982,405,69,137]],
      lifts:[[262,308,45,46],[319,374,47,68]],
      corridorPath:'M14 165H185 M185 74V560 M14 560H1226 M185 516H307 M411 511H523V460',
      partitions:[
        'M14 144H105V56 M14 205H147 M14 272H151V303 M14 374H95V347H166 M166 347V326',
        'M14 462H106 M14 543H168 M95 374H110V425H153V462 M153 486V543',
        'M204 111H370 M204 197H370 M204 232H282V270H370 M204 265V291H243V354H262 M307 270V354H370 M319 354V374',
        'M214 378V449H307 M411 448V489H455V466H510 M411 523H510V500 M411 542H533 M204 537H307 M204 516V537',
        'M535 402V542H567 M622 402V542H650 M535 509H574 M204 354H243 M14 326H166 M106 462V543',
        'M650 402V542H723 M650 483H711 M751 402V483H735 M747 542H827',
        'M827 402V542H772V483H751 M827 483H796 M899 402V483H850 M899 483H922 M899 483V522H827 M899 542H982V402',
        'M1051 402V542H1114 M1138 542H1226 M1125 402V483H1075 M1125 483H1155V506H1226',
        'M14 611H70V578H14 M102 578V736 M187 646V736 M265 646V736 M337 578V736 M411 646V736',
        'M485 578V736 M562 646V736 M632 578V736 M709 646V736 M781 578V736',
        'M852 646V736 M925 578V736 M997 646V736 M1072 578V736 M1149 646V736',
        'M102 578H207 M231 578H385 M409 578H539 M563 578H688 M712 578H835 M859 578H982 M1006 578H1128 M1152 578H1226',
        'M102 646H134 M158 646H207 M231 646H337 M337 646H368 M392 646H425 M449 646H485',
        'M485 646H510 M534 646H577 M601 646H659 M683 646H726 M750 646H806 M830 646H868 M892 646H925',
        'M925 646H951 M975 646H1016 M1040 646H1098 M1122 646H1164 M1188 646H1226',
        'M167 578V611H102 M276 578V611H337 M385 578V611H337 M485 611H539V578',
        'M632 611H688V578 M781 611H835V578 M925 611H982V578 M1072 611H1128V578'
      ].join(' ')
    }
  };
  // The first-floor photo faces the other way. Align the long facade and both lift shafts.
  const firstD={w:1300,h:830,outline:[
    [20,452],[207,452],[207,410],[292,410],[292,454],[730,454],[730,438],[895,438],
    [895,104],[1238,104],[1238,607],[1290,607],[1290,650],[1240,650],[1240,807],[20,807]
  ],rooms:{
    '101.a':rectangle(1145,109,1234,176), '101.b':rectangle(1145,222,1234,272),
    '102':rectangle(899,273,985,347), '103':rectangle(899,355,985,442),
    '104.a':rectangle(475,457,550,544), '104.b':rectangle(550,457,646,544),
    '105.a':rectangle(294,457,396,544), '105.b':rectangle(396,457,475,544)
  }};
  const fourthD={w:firstD.w,h:firstD.h,viewTop:24,outline:[
    [20,449],[710,449],[710,503],[875,503],[875,40],[1240,40],
    [1240,600],[1290,600],[1290,646],[1240,646],[1240,807],[20,807]
  ],rooms:{
    '401.b':[[879,44],[985,44],[985,104],[966,104],[966,155],[879,155]],
    '401.a':rectangle(879,155,966,231),
    '402.a':[[1088,44],[1236,44],[1236,151],[1143,151],[1143,99],[1088,99]],
    '402.b':rectangle(1143,151,1236,229),
    '403':rectangle(879,231,966,328),
    '404.a':rectangle(1143,229,1236,329), '404.b':rectangle(1143,329,1236,407),
    '405.b':rectangle(879,328,966,405), '405.a':rectangle(879,405,966,505),
    '406.a':rectangle(1143,407,1236,489), '406.b':rectangle(1143,489,1236,585),
    '407.b':rectangle(1054,712,1140,804), '407.a':rectangle(1140,712,1236,804),
    '408.b':rectangle(880,712,988,804), '408.a':rectangle(988,712,1054,804),
    '409.b':rectangle(708,712,810,804), '409.a':rectangle(810,712,880,804),
    '410.b':rectangle(536,712,611,804), '410.a':rectangle(611,712,708,804),
    '411.a':rectangle(449,453,529,537), '411.b':rectangle(529,453,621,537),
    '412.b':rectangle(366,712,457,804), '412.a':rectangle(457,712,536,804),
    '413.a':rectangle(280,453,375,537), '413.b':rectangle(375,453,449,537),
    '414.b':rectangle(198,712,270,804), '414.a':rectangle(270,712,366,804),
    '415.b':rectangle(24,712,124,804), '415.a':rectangle(124,712,198,804),
    '416':[[24,453],[117,453],[117,531],[113,531],[113,551],[24,551]]
  }};
  const upperDLayout=[
    [['416','413.a','413.b','415.b','415.a','414.b','414.a']],
    [['411.a','411.b','412.b','412.a','410.b','410.a','409.b','409.a']],
    [['401.a','401.b','402.a','402.b','403','404.a','404.b','405.a','405.b','406.a','406.b',
      '408.b','408.a','407.b','407.a']]
  ];
  const upperDPlaces={
    stairs:[[204,485,65,112],[884,512,113,77]],
    lifts:[[151,453,42,66],[1243,602,43,38]],
    kitchen:[[630,456,80,105]],
    corridorPath:[
      'M45 553V623H1056V162 M1056 162H950 M1056 162H1168',
      'M1056 257H969 M1056 347H1143 M1056 388H967 M1056 471H1143 M1056 549H996',
      'M241 623V597 M391 623V550 M510 623V550 M688 623V557 M756 623V566 M1056 623H1241',
      'M137 623V710 M254 623V696H302V712 M478 623V695H433V712 M597 623V696H643V712',
      'M817 623V695H771V712 M998 623V693H947V712 M1120 623V712'
    ].join(' '),
    partitions:[
      'M20 605H31 M57 605H114V551 M56 551V585H114 M117 527H151V519 M139 449V527 M193 519V604 M114 605H193 M193 449V485H204',
      'M276 449V603H355V556H373 M402 537V579H449 M405 602H449V537 M276 556H330',
      'M449 569H493V602H449 M476 554H504 M520 602H621 M550 537V587 M621 537V564H667',
      'M621 564V602H667V582 M710 503V588H734 M710 548H743 M759 588H826V503 M836 503V588H884',
      'M966 231H1032V208 M966 185H977 M1001 179V231 M985 104V132H1031V40 M1088 40V132H1117V99',
      'M1032 273V304H966 M966 328H1032V317 M999 328V394 M966 505H1027V441 M966 405H999',
      'M1073 181V229H1143 M1107 229V179 M1073 229V305 M1073 329H1105V308H1143',
      'M1073 359V407H1143 M1104 407V358 M1104 459V432H1143 M1075 489H1143',
      'M1075 489V585H1240 M1104 489V541H1075 M1104 585V541H1143',
      'M20 648H108V678H82V699H24 M149 648H244 M159 678H241 M198 648V712',
      'M272 648H366V685H314 M366 648H408 M366 685V712 M412 680H468 M457 680V712',
      'M486 648H585 M490 677H582 M536 648V712 M611 648H708 M649 675H708V712',
      'M708 648H802V675H762 M829 648H880V677H828 M880 677V712',
      'M880 648H971V674H940 M1014 648H1096 M1014 669H1096 M1054 648V712',
      'M1132 648H1240 M1140 712V696H1181V676H1240'
    ].join(' ')
  };
  // D2–D4 share the same room outlines and numbering on the supplied plans.
  const dLevels=[2,3,4];
  const upperDEntries={1:'right',2:'left',3:'right',4:'left',5:'right',6:'left'};
  const upperDSections=[[0,454,430],[365,890,430],[864,1300,24]];
  const buildingD={
    atlas:{1:firstD,...Object.fromEntries(dLevels.map(level=>[
      level,{...fourthD,...addressedPlan(fourthD,level)}
    ]))},
    entries:{
      1:{1:'left',2:'right',3:'right',4:'bottom',5:'bottom'},
      2:upperDEntries,3:upperDEntries,4:upperDEntries
    },
    sectionBounds:{
      1:[[0,476,405],[470,901,425],[875,1300,95]],
      2:upperDSections,3:upperDSections,4:upperDSections
    },
    layouts:{
      1:[[['105.a','105.b']],[['104.a','104.b']],[['101.a','101.b','102','103']]],
      ...Object.fromEntries(dLevels.map(level=>[level,
        upperDLayout.map(section=>section.map(side=>side.map(room=>level+room.slice(1))))
      ]))
    },
    landmarks:{
      1:{
        columns:[[113,575,24,23],[113,653,24,23],[290,652,13,28],[400,652,13,21],[522,652,13,21],[644,652,13,21],[810,592,16,27]],
        stairs:[[212,455,77,140],[899,529,169,72],[899,109,55,66]],
        lifts:[[151,453,50,73],[1243,611,43,35]],
        kitchen:[[1148,704,83,91]], kitchenLocation:'В общей зоне у дальнего лифта',
        corridorPath:'M411 626H754V473H1065V216H1133 M1065 473H1229 M1065 294H986 M1065 401H986 M1065 216H994V175 M411 626V546 M535 626V546 M754 473H875V550 M1081 570H1240 M1114 570V757H1148',
        partitions:[
          'M205 452V807 M290 454V652 M290 652H777V516H854V597H1085 M205 595H290 M854 516V603',
          'M730 454V604 M895 482V525H1117 M1150 525H1238',
          'M814 603H1082 M980 603V665 M980 692V807 M902 659V807 M980 704H1072V650H1015 M980 650H993 M1015 650V704 M1046 650V704',
          'M1145 607H1238 M1145 650H1240 M1145 650V695H1198 M123 452V534H151V526',
          'M895 442H1049 M1082 442H1145V401H1119 M1145 401V375H1102 M1145 272V350H1082 M1145 350H1238',
          'M895 351H1044V310 M985 310H1015 M895 261H1045 M895 207H993 M993 207V190',
          'M1145 222H1128V199H1105V158H1095V104 M1045 104V174 M954 138H973V175H990',
          'M290 600H345V569H397 M411 612H475V577H515 M475 544V577 M535 610H646V544 M646 568H690 M646 454V544'
        ].join(' ')
      },
      ...Object.fromEntries(dLevels.map(level=>[level,{
        ...upperDPlaces,kitchenLocation:'Рядом с '+level+'11.b, со стороны основного коридора'
      }]))
    }
  };
  const buildings={
    A:{
      atlas:{[-1]:basementA,1:firstA,...atlas},
      layouts:{
        [-1]:[[],[],[]],
        1:[[],[['101','102']],[['109.b','109.a','108.a','108.b','107','106','105','103','104']]],
        ...layouts
      },
      outline:outlineA,
      landmarks:{[-1]:basementAPlaces,1:firstAPlaces,...landmarks}
    },
    B:{
      atlas:{1:firstB,...Object.fromEntries(bLevels.map(level=>[level,addressedPlan(typicalB,level)]))},
      layouts:Object.fromEntries(bLevels.map(level=>[level,
        buildingB.layout.map(zone=>zone.map(side=>side.map(room=>level+room.slice(1))))])),
      outline:[[12,12],[380,12],[380,445],[552,445],[552,394],[1226,394],[1226,736],[12,736]],
      landmarks:{1:buildingB.firstPlaces,...Object.fromEntries(bLevels.map(level=>[level,buildingB.places]))}
    },
    D:buildingD
  };
  const planData=()=>buildings[building];

  function circulation(){
    const plan=planData().atlas[floor];
    const {hall,corridorPath}=planData().landmarks[floor];
    let path=corridorPath;
    if(building==='A' && !path){
      const [l,t,b,r]=hall;
      path=`M${l} ${t}V${b}H${r}V${t}`;
      path+=' M128 319H173V309 M874 319H830V309 M266 375V306 M738 375V306';
      for(const [outer,inner,partition,,top] of kitchenCorners){
        const end=(outer+partition)/2;
        const wcEntry=partition+9*Math.sign(inner-outer);
        path+=`M${outer<inner?l:r} ${b}H${end}V${top} M${wcEntry} ${b}V${top}`;
      }
    }
    return `<g pointer-events="none">
      <polygon class="floorSurface" points="${footprint(plan)}" fill="var(--map-floor)"/>
      <path d="${path}" fill="none" stroke="var(--map-hall)" stroke-width="${building==='D'?22:18}" stroke-linejoin="round"/>
    </g>`;
  }
  const placeTypes={
    stairs:{label:'Лестница',className:'stairSign',
      icon:'M3 19h5v-5h5V9h5V4h3'},
    lifts:{label:'Лифт',className:'liftSign',
      icon:'M5 4h14v16H5ZM9 8v8m6-8v8'},
    kitchen:{label:'Кухня',className:'cookSign',
      icon:'M4 13h16v3a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4zM2 14h2m16 0h2M4 10h16M9 10V8h6v2'},
    wc:{label:'Туалет',className:'wcSign',
      icon:'M3 9l2 7 2-4 2 4 2-7m10 1h-3a2 2 0 0 0-2 2v2a2 2 0 0 0 2 2h3'},
    play:{label:'Игровая зона',className:'playSign',
      icon:'M8 7h8q3 0 4 4l1 5q0 4-3 2l-3-3H9l-3 3q-3 2-3-2l1-5q1-4 4-4ZM6 11h5m-2.5-2.5v5M15 11h.1m3 2h.1'},
    coworking:{label:'Коворкинг',className:'workSign',
      icon:'M4 4h16v12H4ZM12 16v4m-4 0h8'},
    luggage:{label:'Багажная',className:'luggageSign',
      icon:'M5 8h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Zm4 0V5h6v3m-7 2v8m8-8v8'},
    laundry:{label:'Прачечная',className:'laundrySign',
      icon:'M5 3h14v18H5Zm0 5h14m-11-3h.1m3 0h.1M16 14a4 4 0 1 0-8 0 4 4 0 0 0 8 0Zm-7.5 0c1-1 2-1 3.5 0s2.5 1 3.5 0'}
  };
  function placeIcon(type) {
    return `<path d="${type.icon}" fill="none" stroke="white" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  function placeLabel(kind,i) {
    if(kind==='kitchen'&&planData().landmarks[floor].kitchenLocation)return 'Кухня (примерно)';
    if(kind==='kitchen'&&planData().landmarks[floor].kitchen.length===2)return i===0?'Левая кухня':'Правая кухня';
    if(kind==='wc'&&building==='B')return 'Туалет у кухни';
    if(kind==='wc')return i===0?'Туалет у левой кухни':'Туалет у правой кухни';
    return placeTypes[kind].label;
  }
  function amenities({rotate=false,visible=()=>true}={}) {
    return Object.entries(placeTypes).flatMap(([kind,type])=>
      (planData().landmarks[floor][kind]||[]).map(([x,y,w,h],i)=>{
        if(building==='A' && (kind==='wc'||kind==='kitchen')){
          const corner=kitchenCorners[i];
          return visible((corner[0]+corner[1])/2,corner[4])?kitchenCorner(kind,corner,i,rotate):'';
        }
        // Centre on the usable area, excluding the WC and service shaft.
        const cx=building==='B' && kind==='coworking'?(48+w)/2:w/2;
        const cy=building==='B' && kind==='kitchen'?(521-y)/2:h/2;
        const size=Math.min(36,Math.min(w,h)-6);
        if(!visible(x+cx,y+cy,size/2))return '';
        const estimated=kind==='kitchen'&&planData().landmarks[floor].kitchenLocation;
        let area=`<rect width="${w}" height="${h}" rx="1" class="mapLandmarkArea" stroke-width="1.6"${estimated?' stroke-dasharray="6 4"':''}/>`;
        if(kind==='lifts'){
          area=`<rect width="${w}" height="${h}" fill="var(--landmark-area)" stroke="var(--map-wall)" stroke-width="3.5"/>`;
        }
        if(building==='B' && (kind==='kitchen'||kind==='wc')){
          const walls=kind==='wc'?`M${w} ${h*.54}V${h}H0V0H${w}`:
            `M${w*.73} ${h}H${w}V0H0V${h}H${w*.48}`;
          area=`<rect width="${w}" height="${h}" fill="var(--landmark-area)"/>
            <path d="${walls}" fill="none" stroke="var(--map-wall)" stroke-width="2.2"/>`;
        }
        if(building==='B' && kind==='coworking'){
          area='<path d="M0 0H152V82H48V42H0Z" class="mapLandmarkArea" stroke-width="1.6"/>'+
            '<path d="M0 42V82H48V42" fill="none" stroke="var(--map-wall)" stroke-width="1.9"/>';
        }
        const count=Math.max(3,Math.round(Math.max(w,h)/8));
        const treads=kind==='stairs'?Array.from({length:count},(_,k)=>{
          const at=(k+1)/(count+1);
          return w>h?`M${at*w} 3v${h-6}`:`M3 ${at*h}h${w-6}`;
        }).join(' '):'';
        return `<g role="button" tabindex="0" aria-label="${placeLabel(kind,i)}" class="${type.className}" data-place="${kind}" data-place-index="${i}" transform="translate(${x} ${y})">
          ${area}
          <path d="${treads}" fill="none" class="mapLandmarkTreads" stroke-width="1.2"/>
          <g transform="translate(${cx} ${cy}) rotate(${rotate?-90:0}) scale(${size/24}) translate(-12 -12)">
            <rect width="24" height="24" rx="5" class="mapLandmarkIcon"/>${placeIcon(type)}</g></g>`;
      })).join('');
  }
  function legend() {
    return `<div class="mapKey">${Object.entries(placeTypes).filter(([kind])=>planData().landmarks[floor][kind]).map(([kind,type])=>
      `<span><i class="${type.className}"><svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true">${placeIcon(type)}</svg></i>${planData().landmarks[floor].kitchenLocation&&kind==='kitchen'?placeLabel(kind,0):type.label}</span>`).join('')}</div>`;
  }
  // Column centres follow the long part of each wing. Leave clearance for
  // the plate at the facade and keep the numbers on the same baseline.
  function blockCenter(plan,num,box){
    const id=Number(num)%100-(plan.blockOffset||0);
    const x=(box.x+box.X)/2, y=(box.y+box.Y)/2;
    if(building==='A'){
      if(floor===1){
        if(id<=3)return [x,462];
        if(id===4)return [951,428];
        return [id===9?800:949,id>=8?68:y];
      }
      if(id<=5)return [id===2||id===3?201:49,id<=2?70:y];
      if(id>=17)return [id===19||id===21?802:951,id>=20?70:y];
    }
    if(building==='B'){
      if(id<=4)return [id===2?316:73,y];
      return [x,box.y<buildingB.hallY?438:687];
    }
    if(building==='D'){
      if(floor===1)return id<=3?[id===1?1180:953,y]:[x,y];
      if(id<=6)return [id%2?933:1182,id<=2?137:y];
      if(id===16)return [80,495];
    }
    return [x,y];
  }
  function floorDrawing(blocks) {
    const plan=planData().atlas[floor];
    // Keep numbers at the same visual scale on the wider B and D drawings.
    const labelScale=building==='A' && floor===1 ? .88 : plan.w/1000;
    let tint='', labels='';
    for (const [num, rooms] of blocks) {
      const box=bounds(rooms.flatMap(r=>r.points));
      const [x,y]=blockCenter(plan,num,box);
      tint+=`<g data-paint="${num}">${rooms.map(r=>area(r,'inherit')).join('')}</g>`;
      labels+=`<g role="button" aria-label="Блок ${num}" aria-pressed="false" tabindex="0" data-block="${num}">
        <rect x="${box.x}" y="${box.y}" width="${box.X-box.x}" height="${box.Y-box.y}" fill="transparent"/>
        <g transform="translate(${x} ${y}) scale(${labelScale})">
          <rect class="numberPlate" x="-36" y="-21" width="72" height="42" rx="8"/>
          <text y=".36em">${num}</text>
        </g></g>`;
    }
    const top=plan.viewTop??0;
    return `<svg class="floorplan traced" viewBox="-4 ${top-4} ${plan.w+8} ${plan.h-top+8}" aria-label="План помещений этажа">${circulation()}${tint}${architecture(plan)}${amenities()}${labels}</svg>`;
  }
  function blockDetail(rooms) {
    const plan=planData().atlas[floor], block=rooms[0].room.split('.')[0];
    const box=bounds(rooms.flatMap(r=>r.points));
    let {x,y,X,Y}=box;
    const entry=entryDirection(rooms[0].room);
    if(entry==='top') y-=53;
    if(entry==='bottom') Y+=53;
    if(entry==='left') x-=50;
    if(entry==='right') X+=50;
    x=Math.max(0,x-8);y=Math.max(0,y-8);X=Math.min(plan.w,X+8);Y=Math.min(plan.h,Y+8);
    const surface=rooms.map(r=>area(r,r.room===focusedRoom?'var(--map-focused)':'var(--map-occupied)')).join('');
    const controls=rooms.map(r=>roomControls(r,roomPreview(r.room),Math.max((Y-y)/136,(X-x)/224))).join('');
    return `<div class="blockDetail"><div class="detailHeading"><h2>Блок ${block}</h2><button class="mapSheetClose" data-close-sheet aria-label="Закрыть карточку блока">${closeIcon}</button></div>
      <div class="focusPaper"><svg class="focusPlan" viewBox="${x} ${y} ${X-x} ${Y-y}" aria-label="Фрагмент плана блока ${block}"><defs><clipPath id="frame"><rect x="${x}" y="${y}" width="${X-x}" height="${Y-y}"/></clipPath></defs><g clip-path="url(#frame)">${circulation()}${surface}${architecture(plan)}${controls}</g></svg></div>
      <div class="mapRoomLinks">${rooms.map(({room})=>room).sort().map(room=>`<button data-room="${room}" class="${room===focusedRoom?'on':''}">Комната ${room}</button>`).join('')}</div></div>`;
  }
  const campusShops=[
    // https://dezigma.com/logos/ozon/
    {id:'ozon',name:'Ozon',viewBox:'0 0 32 32',
      logo:`<g clip-path="url(#ozon-icon-clip)"><rect width="32" height="32" fill="#F91155"/><path d="M32 3.49023C31.2794 4.43524 30.6179 5.42469 30.0967 6.49121C29.7335 7.2384 29.4235 7.99225 29.0576 8.7373C28.0779 10.7448 26.956 12.6889 25.8584 14.626C25.0478 16.0552 24.1907 17.4282 23.1748 18.7012C22.2805 19.8211 21.3886 20.9435 20.4697 22.041C19.8511 22.7812 19.2298 23.5129 18.5547 24.1924C17.6 25.1566 16.5025 25.9314 15.3867 26.6738C14.2317 27.4452 13.0638 28.1977 11.8848 28.9316C10.5437 29.7691 9.39613 30.8761 8.27441 32H6.33594C8.19491 30.8344 10.0513 29.6531 11.8486 28.3916C12.9216 27.6397 14.0098 26.9288 14.958 26.0078C15.5651 25.4207 16.2126 24.8768 16.8955 24.3799C17.8864 23.6578 18.7627 22.8269 19.5664 21.8809C20.4581 20.8334 21.2691 19.6836 21.9912 18.498C22.567 17.5533 23.1179 16.5936 23.6436 15.6201C23.7993 15.3268 23.8987 14.9645 23.9707 14.6328C24.0133 14.4361 23.8899 14.3573 23.707 14.4229C23.5311 14.4836 23.3478 14.5425 23.1895 14.6465C22.4696 15.1408 21.838 15.7617 21.2578 16.4277C20.1379 17.7124 19.0493 19.0153 17.916 20.2861C16.7667 21.5752 15.5764 22.8563 14.4004 24.1182C13.8405 24.7191 13.2874 25.3395 12.6689 25.8652C10.8033 27.4524 8.80097 28.7652 6.5791 29.7471C5.21543 30.3497 3.88955 31.0773 2.56641 31.7812C2.43024 31.8539 2.29432 31.9271 2.1582 32H0V29.8516C0.0480663 29.8254 0.0965459 29.7999 0.144531 29.7734C3.0809 28.1438 5.96436 26.4203 8.79004 24.6055C10.0967 23.7655 11.3912 22.9233 12.6621 22.0225C14.1863 20.9478 15.5123 19.6434 16.8057 18.2861C18.3886 16.6243 19.941 14.9283 21.4834 13.2217C22.5357 12.0563 23.5634 10.8465 24.5879 9.65234C25.2748 8.85293 25.9611 8.06045 26.6182 7.23438C27.7173 5.8456 28.645 4.34177 29.6045 2.84473C30.1965 1.92153 30.8016 0.995213 31.4678 0.132812C31.5019 0.0886375 31.5354 0.0441134 31.5693 0H32V3.49023Z" fill="#005BFF"/><path d="M32 17.5664C31.295 18.2969 30.6768 19.105 30.0605 19.9229C28.8974 21.4647 27.7531 23.0522 26.5947 24.5967C26.2358 25.0751 25.8496 25.525 25.4795 25.9922C24.9126 26.7078 24.1522 27.1661 23.4072 27.6221C21.2664 28.9319 19.1324 30.2574 16.9697 31.5283C16.6944 31.6899 16.4268 31.8469 16.165 32H12.5645C12.9693 31.7618 13.3714 31.5234 13.7842 31.2881C14.6374 30.8028 15.5451 30.3832 16.3535 29.8281C17.9924 28.7012 19.6073 27.5203 21.1924 26.3145C22.6776 25.1812 24.1117 23.9782 25.5654 22.8018C26.0801 22.3863 26.518 21.9281 26.8594 21.334C27.6743 19.9116 28.3148 18.3894 28.877 16.8428C29.3265 15.6082 29.7284 14.3501 30.1641 13.1064C30.6696 11.6651 31.2945 10.2855 32 8.95215V17.5664Z" fill="#005BFF"/><path d="M23.0928 29.4844C23.1988 29.4594 23.3686 29.5501 23.4385 29.6406C23.4923 29.7099 23.4542 29.8752 23.4062 29.9766C23.3343 30.1365 23.2396 30.2814 23.1133 30.4014C22.7549 30.727 22.3843 31.0395 22.0029 31.3379C21.7192 31.5592 21.4346 31.7798 21.1504 32H18.9238C20.0585 31.2448 21.1916 30.4892 22.3389 29.751C22.5601 29.6088 22.8359 29.5387 23.0928 29.4844Z" fill="#005BFF"/><path d="M32 25.1934C31.5476 25.63 31.1024 26.0747 30.7451 26.6055C30.3697 27.1589 30.0359 27.7235 29.668 28.2812C29.1555 29.0555 28.5682 29.7394 27.8164 30.2812C27.4939 30.5163 27.2273 30.8705 26.9629 31.1846C26.7569 31.4288 26.5808 31.6837 26.5068 32H23.7607C23.9695 31.6867 24.1783 31.3732 24.3848 31.0605C25.1862 29.8398 25.9808 28.6143 26.7686 27.3848C27.0079 27.0078 27.1841 26.5858 27.4453 26.2285C28.0954 25.3437 28.8843 24.6082 29.6992 23.8994C30.5057 23.1986 31.2777 22.4692 32 21.6836V25.1934Z" fill="#005BFF"/><path d="M32 32H29.8291C29.9984 31.9174 30.1673 31.8312 30.334 31.7383C30.9259 31.4085 31.4702 30.985 32 30.5371V32Z" fill="#005BFF"/><path d="M26.6299 0C26.2819 0.661343 25.9133 1.31979 25.5088 1.97754C24.2716 3.98908 22.9943 5.95828 21.5225 7.78906C21.0079 8.43004 20.486 9.08731 19.8242 9.56836C18.788 10.3225 17.7533 11.0494 16.708 11.7881C15.227 12.8334 13.7322 13.87 12.3643 15.0801C11.8245 15.5563 11.3095 16.0618 10.8828 16.6602C10.5554 17.1188 10.2305 17.5858 9.84863 17.9922C8.29778 19.654 6.57753 21.1191 4.84375 22.5596C3.23671 23.8892 1.62108 25.209 0 26.5215V18.8184C1.97134 18.1392 3.93933 17.4955 5.91797 16.8203C6.59718 16.5879 7.29251 16.3355 7.87207 15.875C8.84807 15.1006 9.83743 14.3552 10.7793 13.5381C13.9622 10.7765 17.1303 7.97705 20.3047 5.20215C20.9862 4.60647 21.6227 3.9759 22.1533 3.21973C23.276 1.96072 24.1605 0.929687 24.9043 0H26.6299Z" fill="#005BFF"/><path d="M20.2441 0C19.9895 0.39722 19.6791 0.7893 19.2812 1.17383C18.2382 2.17484 17.1726 3.15215 16.085 4.10449C15.3756 4.73008 14.6444 5.30362 13.9062 5.88867C13.4566 6.24547 12.9661 6.55297 12.5352 6.93164C11.8357 7.55013 11.2009 8.24766 10.4785 8.83203C9.07649 9.96528 7.63387 11.0656 6.19824 12.1514C5.81851 12.4383 5.3937 12.6616 4.9873 12.9102C4.87853 12.9778 4.73873 13.0072 4.61719 13.0498L4.58594 12.9912C4.62206 12.8986 4.64009 12.7928 4.68945 12.7119C4.79292 12.5428 4.92661 12.3932 5.04395 12.2354C6.24761 10.6045 7.51851 9.02435 8.85449 7.5C9.70356 6.53147 10.5574 5.572 11.5078 4.71387C12.1355 4.14754 12.7995 3.64833 13.5557 3.27344C13.9301 3.08754 14.2799 2.85569 14.5967 2.58301C15.4171 1.87031 16.0081 0.976136 16.498 0H20.2441Z" fill="#005BFF"/><path d="M9.97559 0C9.6355 0.358074 9.30696 0.728364 9 1.12012C7.47798 3.05971 6.04666 5.07771 4.6377 7.10742C3.7481 8.38742 2.84025 9.65251 1.73145 10.7314C1.17222 11.2779 0.596882 11.8092 0 12.3105V8.21094C0.541411 7.5583 1.06651 6.89344 1.63281 6.26562C3.02361 4.72648 4.43088 3.20221 5.85449 1.69336C6.38243 1.13452 6.90095 0.569146 7.41406 0H9.97559Z" fill="#005BFF"/><path d="M3.40269 21.3931C2.19895 21.8891 0.855487 21.0881 0.668287 19.7606C0.541887 18.8571 1.03842 17.9654 1.86029 17.6273C3.06402 17.1302 4.40749 17.9313 4.59469 19.2593C4.71895 20.1622 4.22189 21.055 3.40269 21.3931ZM2.01389 15.7435C-0.311446 16.1211 -1.67731 18.5686 -0.82878 20.8395C-0.201046 22.5195 1.52855 23.5537 3.24909 23.2737C5.57442 22.8987 6.94082 20.4491 6.09175 18.1777C5.46402 16.4977 3.73442 15.4662 2.01389 15.7441M7.21175 14.4209C6.68749 14.5606 6.40535 15.1547 6.66242 15.6758C6.85015 16.0577 7.29709 16.2337 7.70349 16.1254L10.0587 15.4955L7.71042 21.3862C7.63362 21.5803 7.80749 21.7809 8.00855 21.727L13.7547 20.1873C14.1611 20.079 14.4587 19.7019 14.4299 19.2774C14.3915 18.6971 13.8496 18.3243 13.328 18.4646L10.4603 19.2326L12.8064 13.3462C12.8832 13.1521 12.7072 12.9489 12.5062 13.0027L7.21175 14.4209ZM30.16 8.23632C29.7899 8.42618 29.6182 8.86885 29.7264 9.27525L30.4918 12.127L24.9131 9.67899C24.8692 9.65958 24.8207 9.65311 24.7733 9.66035C24.7259 9.66758 24.6815 9.68822 24.6454 9.71983C24.6093 9.75143 24.583 9.79269 24.5696 9.83875C24.5562 9.8848 24.5562 9.93374 24.5696 9.97978L26.1478 15.8678C26.256 16.2742 26.6267 16.5723 27.0416 16.5499C27.1736 16.5437 27.3025 16.508 27.4187 16.4453C27.535 16.3826 27.6357 16.2945 27.7133 16.1876C27.7909 16.0807 27.8435 15.9578 27.8672 15.8278C27.8909 15.6979 27.8851 15.5642 27.8502 15.4369L27.08 12.5601L32.6592 15.0081C32.8534 15.0934 33.0592 14.9153 33.0027 14.7073L31.4198 8.79632C31.3861 8.66831 31.3241 8.54951 31.2384 8.44869C31.1526 8.34787 31.0453 8.26761 30.9244 8.21384C30.8034 8.16008 30.6719 8.13419 30.5396 8.13808C30.4073 8.14197 30.2776 8.17554 30.16 8.23632ZM18.1824 11.2913C15.3872 12.039 13.5648 14.2966 14.1115 16.3329C14.6576 18.3697 17.3648 19.4129 20.1579 18.6635C22.9504 17.9137 24.775 15.6582 24.2288 13.6214C23.6822 11.5851 20.9755 10.5419 18.1824 11.2913ZM18.6427 13.0118C20.5734 12.4945 22.2939 13.1451 22.5419 14.0731C22.7904 15.0011 21.6278 16.4257 19.6971 16.9425C17.7664 17.4593 16.0464 16.8091 15.7984 15.8811C15.5478 14.9515 16.7126 13.5291 18.6427 13.0118Z" fill="white"/></g><defs><clipPath id="ozon-icon-clip"><rect width="32" height="32" fill="white"/></clipPath></defs>`},
    // https://dezigma.com/logos/wildberries/
    {id:'wildberries',name:'Wildberries',viewBox:'0 0 60 60',
      logo:`<path fill="url(#wb-gradient)" d="M0 0h60v60H0z"/><path fill="#fff" d="M43.776 21.804a9.14 9.14 0 0 0-5.152 1.58v-9.1h-4.11v16.783c0 5.107 4.155 9.216 9.24 9.216 5.083 0 9.285-4.085 9.285-9.263s-4.11-9.216-9.263-9.216m-18.65 10.45-3.76-9.797h-2.878l-3.784 9.796-3.783-9.796H6.44l6.616 17.225h2.878l3.97-10.26 3.993 10.26h2.878l6.594-17.225H28.91zm18.63 3.922a5.117 5.117 0 0 1-5.132-5.131c0-2.903 2.206-5.107 5.154-5.107s5.154 2.298 5.154 5.107c0 2.808-2.346 5.13-5.177 5.13"/><defs><linearGradient id="wb-gradient" x1="56.5" x2="3.5" y1="2.5" y2="56.5" gradientUnits="userSpaceOnUse"><stop stop-color="#FA47D8"/><stop offset="1" stop-color="#7303FA"/></linearGradient></defs>`},
    // Subway icon by 292Jacob, CC BY-SA 4.0, padded to square. https://commons.wikimedia.org/wiki/File:Subway_icon.svg
    {id:'subway',name:'Subway',viewBox:'-590 -300 3162 3162',
      logo:`<path fill="#009132" d="m 325.9215,1573.3008 714.7742,0 c 0,0 57.4927,-1.0085 57.4927,-49.3349 0,-42.8305 -59.8235,-67.9813 -59.8235,-67.9813 L 790.91319,1330.8992 c 0,0 -203.55526,-79.2472 -203.55526,-285.9098 0,-327.42557 365.54485,-307.27514 365.54485,-307.27514 l 398.95272,0 0,249.00558 L 1947.5216,493.26482 1352.003,0 l 0,249.02625 -520.68953,0 c 0,0 -395.20268,13.59268 -622.55234,240.94234 C 78.432558,620.29716 0,783.74522 0,1001.9827 c 0,127.1713 38.435697,253.1816 101.0007,361.5474 78.865,136.5982 224.9208,209.7707 224.9208,209.7707 z"/><path fill="#ffc20d" d="m 1638.4525,987.24857 -714.77417,0 c 0,0 -57.4927,1.0085 -57.4927,49.33483 0,42.8305 59.8235,67.9813 59.8235,67.9813 l 247.45167,125.0854 c 0,0 203.5553,79.2472 203.5553,285.9098 0,327.4256 -365.5449,307.2751 -365.5449,307.2751 l -398.95271,0 0,-249.0055 -595.666108,493.455 595.518608,493.2648 0,-249.0262 520.68951,0 c 0,0 395.7521,5.6353 637.9348,-236.5474 130.3286,-130.3286 210.9586,-315.7515 210.9586,-533.989 0,-127.1713 -38.4357,-215.8243 -101.0007,-324.1901 -78.865,-136.5982 -242.5007,-229.54803 -242.5007,-229.54803 z"/>`},
    // Tree emblem from https://spar-international.com/pressroom/presskit/
    {id:'spar',name:'SPAR',viewBox:'-6 -6 89 89',
      logo:`<path fill="#007A33" d="M0,38.3 C0,52.1 6.9,64.4 19.1,70.4 C30.6,76.1 45.9,76.1 57.4,70.4 C68.8,64.8 76.5,52 76.5,38.3 C76.5,17.2 59.4,0 38.3,0 C17.1,0 0,17.1 0,38.3 C0,38.3 0,38.3 0,38.3 L0,38.3 Z"/><path fill="#FFFFFF" d="M38.3,9.9 C34.4,23 22.9,42.1 14.6,51.5 L34.5,51.5 L34.5,57.2 C34.5,60.4 31.9,63.8 28.2,63.7 C21.8,63.6 15.8,60.2 12.6,54.6 C9.7,49.8 7.7,45.9 7.7,38.3 C7.7,21.4 21.4,7.7 38.2,7.7 C38.2,7.7 38.3,7.7 38.3,7.7 C55.1,7.9 68.7,21.5 68.9,38.3 C68.7,44 67.1,49.6 64.1,54.5 C60.9,60.1 55,63.5 48.6,63.7 C45.1,63.8 42.2,61 42.1,57.5 C42.1,57.4 42.1,57.2 42.1,57.1 L42.1,51.4 L62.2,51.4 C53.6,42.1 42.1,23 38.3,9.9 Z"/>`,soon:true}
  ];

  // Coordinates follow the campus reference, including its pedestrian network.
  function campusPlan(){
    // The entrance sign faces the opposite way to our street map.
    const places=[
      ['Регистрация','M12 11v6 M12 7v.3',[[278,222]]],
      ['Коворкинг','M5 5h14v11H5Z M2 19h20',[[379,526],[379,746]]],
      ['Спорт-клуб','M2 10v4 M5 7v10 M5 12h14 M19 7v10 M22 10v4',[[379,636]]],
      ['Велопарковка','M8 16a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0 M23 16a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0 M4.5 16 9 9h7l-4 7H4.5 M12 16 7 6H5 M19.5 16 15 4h3',[[542,156],[80,632]]],
      ['Мусор','M4 6h16 M9 6V3h6v3 M6 6l1 15h10l1-15 M10 10v7 M14 10v7',[[44,145],[737,584]]]
    ];
    const markers=places.map(([name,path,points])=>points.map(([x,y])=>
      `<g class="campusPoint" transform="translate(${x} ${y})">
        <circle r="30"/><path transform="scale(1.8) translate(-12 -12)" d="${path}"/>
        <text y="61">${name}</text></g>`).join('')).join('');
    const entrances=[
      ['A',278,185,0],['B',666,467,270],['C',665,920,270],
      ['C',594,985,0],['D',167,981,0],['E',288,386,270]
    ];
    const footprints=[
      ['A','17к5','M122 80 442 85 437 252 353 250 353 174 202 169 198 246 117 243Z',280,130],
      ['B','17к3','M395 339 655 344 651 508 572 505 574 415 541 412 540 425 392 423Z',492,384],
      ['C','17к2','M392 882 538 884 539 900 566 899 568 810 647 811 646 968 388 965Z',493,930],
      ['D','17к7','M107 701 191 700 184 878 267 882 263 964 107 962Z',164,920],
      ['E','17к6','M111 341 270 342 274 433 190 436 188 600 109 600Z',179,391]
    ];
    const blocks=footprints.map(([id,address,d,x,y])=>{
      const available=Object.hasOwn(buildings,id);
      const action=available?`role="button" tabindex="0" data-campus-building="${id}" aria-label="Открыть корпус ${id}, ${address}"`:
        `role="button" tabindex="0" data-room-list="${id}" aria-label="Комнаты корпуса ${id}, ${address}"`;
      return `<g class="campusBlock ${state.me?.wing===id?'own':''} ${available?'available':''}" ${action}><title>Корпус ${id} · ${address}</title><path class="brickEdge" transform="translate(0 11)" d="${d}"/><path class="campusRoof" d="${d}"/><text class="campusLetter" x="${x}" y="${y}">${id}</text><text class="campusAddress" x="${x}" y="${y+28}">${address}</text></g>`;
    }).join('');
    const drives='M-48 -80V953Q-48 1007 6 1007H100 M-48 303 883 310 984 317 M331 306 331 457 M640 308 636 151 775 154Q798 154 801 126T818 92H1007 M676 310 681 768 M542 527 749 530 798 609 840 638 M882 312 857 485 799 609 740 716 720 755Q709 769 688 769L542 766 M750 529 754 393Q754 371 777 365H872 M335 852 334 881 M332 950 331 1006 M100 1007 656 1001 M270 1005 268 1093 M374 1005V1069L366 1090 336 1101 M332 1005V1101';
    const ring='M255 456 522 461Q546 467 548 494L541 813Q539 840 512 852L251 851 232 844Q223 830 224 810L225 488Q228 464 255 456Z';
    const trees=[[535,94,14],[715,105,14],[903,54,10],[953,126,17],[940,254,12],[710,383,10],[709,423,9],[718,477,9],[252,511,10],[493,489,10],[515,518,11],[263,691,12],[530,603,14],[240,713,12],[483,610,13],[498,693,15],[470,739,8],[517,752,10],[315,774,14],[459,791,16],[283,827,13],[240,811,8],[641,588,12],[667,617,12],[580,659,16],[621,709,14],[682,791,12]];
    const shopSymbols=campusShops.map(({id,viewBox,logo})=>
      `<symbol id="campus-logo-${id}" viewBox="${viewBox}">${logo}</symbol>`).join('');
    const shopMarkers=campusShops.map(({id},index)=>{
      const x=178+index*71;
      return `<rect class="shopMarker" x="${x}" y="1138" width="64" height="64" rx="12"/>
        <svg x="${x}" y="1138" width="64" height="64" viewBox="0 0 32 32">
          <g clip-path="url(#campus-shop-clip)"><use href="#campus-logo-${id}" width="32" height="32"/></g></svg>`;
    }).join('');
    const streetLines='M1040 -30 950 408Q936 488 900 556L553 1253 463 1431M-130 1251H1080';
    return `<div class="campusBoard">
      <div class="campusHead"><strong>Территория Диска</strong><span>${state.me&&!demo&&!state.tester?'Твой корпус · '+state.me.wing:'A, B, D — планы этажей · C, E — комнаты'}</span></div>
      <svg class="campusMap" viewBox="-90 0 1150 1400" role="group" aria-label="Корпуса, входы, парк и сервисы общежития">
        <defs><path id="campusDrives" d="${drives} ${ring}"/><path id="campusStreet" d="M653 1025 903 539Q929 482 949 393L1027 -28"/><clipPath id="campus-shop-clip"><rect width="32" height="32" rx="6"/></clipPath>${shopSymbols}</defs>
        <rect x="-90" y="0" width="1150" height="1400" fill="var(--campus-ground)"/>
        <g class="campusLawn"><rect x="244" y="479" width="275" height="350" rx="33"/><rect x="559" y="537" width="117" height="202" rx="25"/></g>
        <g class="campusPaths"><path d="M225 540H542M225 755H542M326 457V850M458 460V850M225 644H340M417 644H542M378 456V548M378 746V854"/></g>
        <g class="campusPaths"><circle cx="379" cy="636" r="44"/></g>
        <g class="campusTrees">${trees.map(([x,y,r])=>`<circle cx="${x}" cy="${y}" r="${r}"/>`).join('')}</g>
        <g class="campusRoads"><use href="#campusDrives" class="campusRoadEdge"/><use href="#campusDrives"/></g>
        <g class="campusStreet"><path d="${streetLines}"/><path class="campusStreetDash" d="${streetLines}"/></g>
        <g class="campusOther"><path class="campusGrey" d="M648 174 822 176 824 98 911 98 909 260 647 253Z"/><path d="M157 1047 247 1049 242 1121 397 1126 400 1052 476 1053 472 1210 155 1206Z"/></g>
        ${blocks}
        <g class="campusPlaces">
          <text class="shopAddress" x="316" y="1124">17к1</text>
          <text x="618" y="650">Парк</text>
          <text x="52" y="279">Въезд 1</text><text x="855" y="285">Въезд 2</text>
          <text x="330" y="927">↑ Вход</text>
          <text x="146" y="1367">← Остановка «РГСУ»</text>
          <text x="815" y="1367">М Ботанический сад →</text>
          ${markers}
        </g>
        <g class="campusDoors" aria-hidden="true">${entrances.map(([wing,x,y,r])=>
          `<path data-entrance="${wing}" transform="translate(${x} ${y}) rotate(${r})" d="M0 -10 12 10H-12Z"/>`).join('')}</g>
        <g aria-hidden="true">${shopMarkers}</g>
        <g class="campusParking" transform="translate(807 489)"><rect x="-21" y="-25" width="42" height="45" rx="10"/><text y="9">P</text></g>
        <g class="campusStreets"><text><textPath href="#campusStreet" startOffset="12%">Сельскохозяйственная ул.</textPath></text><text x="166" y="1301">ул. Вильгельма Пика</text></g>
      </svg>
      <div class="campusShops"><strong>Магазины в 17к1</strong><ul>${campusShops.map(({id,name,soon})=>
        `<li><svg class="shopLogo" aria-hidden="true" viewBox="0 0 32 32">
          <use href="#campus-logo-${id}" width="32" height="32"/></svg><span>${name}</span>${soon?'<small>скоро</small>':''}</li>`).join('')}</ul></div></div>`;
  }
  function plan(){
    const blocks=floorBlocks();
    const numbers=[...blocks.keys()].sort();
    const heading=floor===-1?'Подвал · этаж −1':'Корпус '+building+' · '+floor+' этаж';
    const picker=blocks.size?`<details class="blockPicker">
      <summary class="mapBoardHead"><strong>${heading}</strong><span>Выбери блок</span></summary>
      <div>${numbers.map(num=>`<button data-pick="${num}" aria-pressed="false" aria-label="Блок ${num}">${num}</button>`).join('')}</div>
    </details>`:`<div class="mapBoardHead"><strong>${heading}</strong><span>Без жилых комнат</span></div>`;
    return `<div class="board newPlan">
      ${picker}
      <div class="scroll"><div>${floorDrawing(blocks)}</div></div>
      <details class="mapLegend">
        <summary aria-label="Обозначения"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.3"/></svg><span>Обозначения</span></summary>
        ${legend()}
      </details>
      ${building==='B' && floor===1?`<div class="mapFeedback"><p>Расположение коворкинга и других помещений на первом этаже уточняется.</p>
        <a class="mapFeedbackLink" href="https://t.me/egor_vubni" target="_blank" rel="noopener" data-map-feedback>Уточнить карту в Telegram</a></div>`:''}</div>`;
  }
  // Use the largest inscribed rectangle, so the name and avatars fit
  // together even in L-shaped rooms. Walls in the plans are axis-aligned.
  function labelBox(room){
    if(room.points.length===4)return room;
    const ys=[...new Set(room.points.map(p=>p[1]))].sort((a,b)=>a-b);
    const edges=room.points.map(([x,y],i)=>{
      const [,Y]=room.points[(i+1)%room.points.length];
      return {x,y:Math.min(y,Y),Y:Math.max(y,Y)};
    }).filter(e=>e.y!==e.Y).sort((a,b)=>a.x-b.x);
    let best,score=0;
    for(let i=0;i<ys.length-1;i++){
      let strips=[[room.x,room.X]];
      for(let j=i+1;j<ys.length;j++){
        const hits=edges.filter(e=>e.y<=ys[j-1] && e.Y>=ys[j]);
        const next=[];
        for(let k=0;k<hits.length;k+=2)for(const [l,r] of strips){
          const x=Math.max(l,hits[k].x), X=Math.min(r,hits[k+1].x);
          if(x>=X)continue;
          next.push([x,X]);
          const area=(X-x)*(ys[j]-ys[i]);
          if(area>score){best={x,X,y:ys[i],Y:ys[j]};score=area;}
        }
        strips=next;
      }
    }
    return best||room;
  }
  function roomControls(r,residents,scale,rotated=false){
    const {x,X,y,Y}=labelBox(r);
    const cx=(x+X)/2,cy=(y+Y)/2;
    const width=rotated?Y-y:X-x;
    const height=rotated?X-x:Y-y;
    // Fit the text and the row of avatars independently, keeping the full room tappable.
    const textScale=Math.min(scale,(width-7)/31,(height-5)/(residents.length?32:14));
    const size=Math.min(14*textScale,(width-8)/Math.max(1,residents.length)-1);
    const transform=`translate(${cx} ${cy}) rotate(${rotated?-90:0})`;
    return `<g data-context="${r.room}"><g tabindex="0" role="button" aria-label="Комната ${r.room}" data-room="${r.room}" data-target-room="${r.room}">
      ${area(r,'transparent')}<g transform="${transform} scale(${textScale})">
        <text class="roomLabel" y="${residents.length?-6:0}">${r.room}</text></g></g>
      <g transform="${transform}">${mapAvatars(residents,0,8*textScale,size)}</g></g>`;
  }
  function corridor(){
    const plan=planData().atlas[floor], isB=building==='B', isD=building==='D';
    const central=building==='A' && zone===1;
    const right=zone===2;
    const [start,end,top=0]=isD?buildingD.sectionBounds[floor][zone]:
      isB?[...buildingB.sectionBounds[zone],zone===0?0:380]:
      right?[Math.round(plan.w*.748),plan.w]:[0,Math.round(plan.w*.252)];
    const x=start,w=end-start;
    const vw=central?plan.h-Math.round(plan.h*.50):w, vh=central?plan.w:plan.h-top;
    const t=central?`translate(${plan.h} 0) rotate(90)`:`translate(${-x} 0)`;
    const zones=planData().layouts[floor][zone].flat();
    let paint='',labels='';
    for(const rooms of floorBlocks().values()){
      if(!zones.includes(rooms[0].room)){
        // Keep the outline and floor of adjoining rooms visible at the crop.
        paint+=rooms.map(r=>area(r,'var(--map-room)')).join('');
        continue;
      }
      for(const r of rooms){
        const residents=roomPreview(r.room);
        paint+=`<g data-room-paint="${r.room}" data-occupied="${Boolean(residents.length)}">${area(r,'inherit')}</g>`;
        labels+=roomControls(r,residents,vw/243,central);
      }
    }
    const segments=isD?[
      {d:'M9 29H26',target:[0,14,26,22]},
      {d:'M26 29H44',target:[26,14,18,22]},
      {d:'M44 29H61V5',target:[44,0,26,36]}
    ]:isB?[
      {d:'M9 5V29H26',target:[0,0,26,36]},
      {d:'M26 29H44',target:[26,18,18,18]},
      {d:'M44 29H61',target:[44,18,26,18]}
    ]:[
      {d:'M9 5V29',target:[0,0,22,25]},
      {d:'M9 29H61',target:[22,16,26,20]},
      {d:'M61 29V5',target:[48,0,22,25]}
    ];
    const minimap=`<svg width="73" height="38" viewBox="0 0 70 36" role="group" aria-label="Части этажа">
      ${segments.map(({d,target},i)=>`<g role="button" tabindex="0" data-zone="${i}" aria-label="${sections[i]}" aria-pressed="${zone===i}">
        <path d="${d}" fill="none" stroke="${zone===i?'var(--map-accent)':'var(--map-partition)'}" stroke-width="9"/>
        <rect x="${target[0]}" y="${target[1]}" width="${target[2]}" height="${target[3]}" fill="transparent"/></g>`).join('')}</svg>`;
    const inZone=(px,py,r=0)=>central?py-r>=plan.h*.50:px-r>=x && px+r<=x+w && py-r>=top;
    const adjacent=zone===1?[0,2]:[1];
    return `<section class="atlasWalk"><div class="walkHead"><div><small>Коридор · Этаж ${floor}</small><h2>${sections[zone]}</h2></div>${minimap}</div>
      <div class="zones">${sections.map((s,i)=>`<button data-zone="${i}" aria-pressed="${zone===i}" class="zone ${zone===i?'on':''}">${s}</button>`).join('')}</div>
      ${legend()}<div class="aislePaper"><svg class="aisle" viewBox="-3 ${top-3} ${vw+6} ${vh+6}" aria-label="Комнаты и проходы, ${sections[zone]}"><g transform="${t}">${circulation()}${paint}${architecture(plan)}${amenities({rotate:central,visible:inZone})}${labels}</g></svg></div>
      <div class="mapAdjacent">${adjacent.map(wing=>`<button class="continueWing" data-zone="${wing}" data-scroll>${wing<zone?'← ':''}${sections[wing]}${wing>zone?' →':''}</button>`).join('')}</div></section>`;
  }
  const stage=$('mapStage');
  const dialog=$('mapDialog');
  const dialogBody=$('mapDialogBody');
  const closeIcon='<svg aria-hidden="true" viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  const dialogClose=dialog.querySelector('form button');
  dialogClose.className='mapSheetClose';
  dialogClose.setAttribute('aria-label','Закрыть');
  dialogClose.innerHTML=closeIcon;
  const dialogTitle=document.createElement('h2');
  dialogTitle.id='mapDialogTitle';
  const dialogHead=document.createElement('div');
  dialogHead.className='mapDialogHead';
  dialogHead.append(dialogTitle,dialogClose.closest('form'));
  dialog.prepend(dialogHead);
  dialog.setAttribute('aria-labelledby',dialogTitle.id);
  const mapStatus=$('mapStatus');
  const retry=$('retryMap');
  const sheet=$('mapBlockSheet');
  const search=$('mapSearch');
  const viewTabs=$('mapViews');
  const query=$('mapQuery');
  const searchError=$('mapSearchError');
  const ownRoomButton=$('mapOwnRoom');
  let building='A',floor=5,zone=0,selected='',current=0,zoomLevel=0;
  const campusButton=document.createElement('button');
  campusButton.type='button';
  campusButton.className='mapCampusBack';
  campusButton.dataset.territory='';
  campusButton.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="m3 5 6-2 6 3 6-2v15l-6 2-6-3-6 2zM9 3v15m6-12v15"/></svg>Территория';
  const buildingTabs=$('map').querySelector('.mapBuildings');
  buildingTabs.setAttribute('aria-label','Территория и корпуса');
  buildingTabs.prepend(campusButton);
  let focusedRoom=null, sheetOpen=false;
  let roomIndex=new Map(), requestVersion=0, residentVersion=0;
  let planOffset=0;
  let residentRequest=null, displayedRooms=null;
  const escapeMapText=value=>String(value).replace(/[&<>"']/g,char=>({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  })[char]);

  function addressKeys(room) {
    const [num,side]=room.split('.');
    return side?[num+side]:[num+'a',num+'b'];
  }
  function roomPreview(room) {
    if(!room.includes('.') && roomIndex.has(room))return roomIndex.get(room).preview||[];
    return addressKeys(room).flatMap(key=>roomIndex.get(key)?.preview||[]).slice(0,3);
  }
  function mapAvatars(residents,x,y,size) {
    return residents.map((p,i)=>{
      const cx=x+(i-(residents.length-1)/2)*(size+1);
      const initials=initialsOf(p.name);
      const photo=typeof p.photo==='string' && p.photo.startsWith('https://')?p.photo:'';
      const radius=size/2;
      const url=escapeMapText(photo);
      return `<g class="mapAvatar" role="button" tabindex="0" data-resident="${p.id}" aria-label="Профиль: ${escapeMapText(p.name)}">
        <circle cx="${cx}" cy="${y}" r="${radius}" fill="#9e5345"/>
        <text x="${cx}" y="${y+.35}" style="font-size:${size*.46}px">${escapeMapText(initials)}</text>
        ${photo?`<image href="${url}" x="${cx-radius}" y="${y-radius}" width="${size}" height="${size}" preserveAspectRatio="xMidYMid slice" style="clip-path:circle(50%);pointer-events:none"/>`:''}
        <circle cx="${cx}" cy="${y}" r="${radius}" fill="none" stroke="var(--map-avatar-ring)" stroke-width=".85"/>
      </g>`;
    }).join('');
  }
  const scales=[100,175,275];
  // Keep the last few static plans, never the corridor or cards with personal data.
  const plans=new Map();
  function showPlan(key){
    let node=plans.get(key);
    if(!node){
      const wrapper=document.createElement('div');
      wrapper.innerHTML=plan();
      node=wrapper.firstElementChild;
    }
    plans.delete(key);
    plans.set(key,node);
    if(plans.size>4)plans.delete(plans.keys().next().value);
    const picker=node.querySelector('.blockPicker');
    if(picker)picker.open=false;
    node.querySelector('.mapLegend').open=false;
    stage.replaceChildren(node);
  }
  let stageKey='',sheetKey='',occupancyVersion=0;
  function render() {
    const campus=current===2;
    const key=campus?'campus':current===0?`plan/${building}/${floor}`:
      `corridor/${building}/${floor}/${zone}/${occupancyVersion}`;
    const changed=key!==stageKey;
    if(changed){
      if(current===0)showPlan(key);
      else stage.innerHTML=campus?campusPlan():corridor();
      stageKey=key;
    }
    if(current===0){
      const block=selected.split('.')[0];
      const board=stage.firstElementChild;
      if(board.dataset.selection!==block){
        const previous=board.dataset.selection;
        if(previous){
          board.querySelector('[data-block="'+previous+'"]')?.setAttribute('aria-pressed','false');
          board.querySelector('[data-pick="'+previous+'"]')?.setAttribute('aria-pressed','false');
          board.querySelector('[data-paint="'+previous+'"]')?.removeAttribute('fill');
        }
        if(block){
          board.querySelector('[data-block="'+block+'"]')?.setAttribute('aria-pressed','true');
          board.querySelector('[data-pick="'+block+'"]')?.setAttribute('aria-pressed','true');
          board.querySelector('[data-paint="'+block+'"]')?.setAttribute('fill','var(--map-selected)');
        }
        if(board.querySelector('.blockPicker')){
          board.querySelector('.mapBoardHead span').textContent=block?'Блок '+block:'Выбери блок';
        }
        board.dataset.selection=block;
      }
      const scale=scales[zoomLevel]+'%';
      if(board.dataset.scale!==scale){
        board.dataset.scale=scale;
        board.querySelector('.scroll > div').style.width=scale;
      }
      const zoom=$('mapZoom');
      if(zoom.dataset.scale!==scale){
        zoom.dataset.scale=scale;
        zoom.querySelector('[data-zoom=in]').disabled=zoomLevel===scales.length-1;
        zoom.querySelector('[data-zoom=out]').disabled=!zoomLevel;
        const reset=zoom.querySelector('[data-zoom=reset]');
        reset.textContent=scale;
        reset.disabled=!zoomLevel;
      }
      if(changed)board.querySelector('.scroll').scrollLeft=planOffset;
    }
    if(current===1){
      for(const shape of stage.querySelectorAll('[data-room-paint]')){
        const room=shape.dataset.roomPaint;
        const color=room===focusedRoom?'focused':room.split('.')[0]===selected.split('.')[0]?'selected':
          shape.dataset.occupied==='true'?'occupied':'room';
        shape.setAttribute('fill',`var(--map-${color})`);
      }
    }
    $('map').classList.toggle('campusView',campus);
    $('map').classList.toggle('mapBuildingB',building==='B');
    $('mapZoom').hidden=current!==0;
    viewTabs.hidden=!planData().layouts[floor];
    $('map').setAttribute('aria-label',campus?'Территория':'Карта этажа');
    // Keep the shortcut within reach on the tall campus and corridor views.
    if(current===0 && sheet.nextElementSibling!==ownRoomButton)sheet.after(ownRoomButton);
    if(current!==0 && stage.previousElementSibling!==ownRoomButton)stage.before(ownRoomButton);
    campusButton.classList.toggle('on',campus);
    campusButton.setAttribute('aria-pressed',String(campus));
    sheet.hidden=!sheetOpen;
    const detailKey=[building,floor,selected,focusedRoom,occupancyVersion].join('/');
    if(sheetOpen && detailKey!==sheetKey){
      sheet.innerHTML=blockDetail(floorBlocks().get(selected.split('.')[0]));
      sheetKey=detailKey;
    }
    for(const button of $('map').querySelectorAll('[data-building],[data-floor],[data-map-view]')){
      const data=button.dataset;
      const active=data.building!==undefined?!campus && data.building===building:
        data.floor!==undefined?Number(data.floor)===floor:Number(data.mapView)===current;
      button.hidden=data.floor!==undefined && !planData().atlas[data.floor];
      button.classList.toggle('on',active);
      button.setAttribute('aria-pressed',String(active));
    }
  }
  function currentSection() {
    if(!selected)return zone;
    return Math.max(0,planData().layouts[floor].findIndex(section=>section.flat().includes(selected)));
  }
  function findRoom(block,side,wing=building) {
    const rooms=buildings[wing]?.atlas[Math.floor(Number(block)/100)]?.rooms;
    if(!rooms)return null;
    const exact=side?block+'.'+side:block;
    if(Object.hasOwn(rooms,exact))return exact;
    // A block without lettered rooms has one physical room on the plan.
    if(side)return Object.hasOwn(rooms,block)?block:null;
    return Object.keys(rooms).find(room=>room.startsWith(block+'.'))||null;
  }
  function ownRoom() {
    const me=state.me;
    return me?findRoom(String(me.num),me.side,me.wing):null;
  }
  function selectRoom(room,highlight=false) {
    const next=Number(room[0]);
    if(floor!==next){zoomLevel=0;planOffset=0;}
    floor=next;
    selected=room;
    focusedRoom=highlight?room:null;
    zone=currentSection();
  }
  function clearSelection(){
    selected='';
    focusedRoom=null;
    sheetOpen=false;
  }
  function centerRoom() {
    if(current===0){
      const block=stage.querySelector('[data-block="'+selected.split('.')[0]+'"]');
      if(!block)return;
      const scroller=stage.querySelector('.scroll');
      const blockBox=block.getBoundingClientRect(), scrollBox=scroller.getBoundingClientRect();
      scroller.scrollLeft+=blockBox.left-scrollBox.left-(scrollBox.width-blockBox.width)/2;
      return;
    }
    stage.querySelector('[data-target-room="'+selected+'"]')?.scrollIntoView({block:'center'});
  }
  function goToRoom(room,highlight) {
    selectRoom(room,highlight);
    sheetOpen=true;
    render();
    centerRoom();
    if(current===0){
      sheet.scrollIntoView({block:'nearest'});
      if(!pointerNavigation)sheet.querySelector("[data-close-sheet]").focus({preventScroll:true});
    }else if(!pointerNavigation){
      stage.querySelector('[data-target-room="'+selected+'"]')?.focus({preventScroll:true});
    }
  }
  function showSearchError(message='') {
    searchError.textContent=message;
    searchError.hidden=!message;
    query.setAttribute('aria-invalid',String(Boolean(message)));
  }
  search.addEventListener('submit',event=>{
    event.preventDefault();
    const match=query.value.trim().toLowerCase().match(/^(?:([abdабвд])\s*[·.-]?\s*)?([1-5][0-9]{2})(?:\s*[-.]?\s*([abаб]))?$/u);
    if(!match)return showSearchError('Введи номер блока или комнаты, например 302, 302а или B 302б.');
    const wing=({а:'A',б:'B',в:'B',д:'D'})[match[1]]||match[1]?.toUpperCase()||building;
    const side=match[3]?.replace('а','a').replace('б','b');
    const room=findRoom(match[2],side,wing);
    if(!room){
      showSearchError('В корпусе '+wing+' такой комнаты на плане нет. Проверь корпус и номер.');
      return;
    }
    showSearchError();
    query.blur();
    locate(wing,room,Boolean(side));
  });
  query.addEventListener('input',()=>showSearchError());
  ownRoomButton.onclick=()=>{
    const room=ownRoom();
    if(room){
      query.value='';
      showSearchError();
      locate(state.me.wing,room,true);
    }
  };
  function locate(wing,room,highlight){
    const changed=wing!==building, fromCampus=current===2;
    if(current===2)current=0;
    if(changed)setBuilding(wing);
    goToRoom(room,highlight);
    if(changed || fromCampus)loadResidents();
  }
  function setBuilding(next) {
    building=next;
    const available=planData().atlas;
    const defaultFloor=Math.max(...Object.keys(available).map(Number));
    // The address sets the initial floor only. Highlighting requires an explicit action.
    floor=state.me?.wing===building && ownRoom()?Math.floor(state.me.num/100):defaultFloor;
    zone=0;
    if(!planData().layouts[floor])current=0;
    zoomLevel=0;
    planOffset=0;
    clearSelection();
    const picker=stage.querySelector('.blockPicker');
    if(picker)picker.open=false;
    roomIndex=new Map();
    displayedRooms=null;
    occupancyVersion++;
    query.value='';
    showSearchError();
  }
  function open(target) {
    const wing=target?.wing||state.me.wing;
    current=buildings[wing]?0:2;
    setBuilding(buildings[wing]?wing:'A');
    ownRoomButton.hidden=!ownRoom();
    $('mapOwnAddress').textContent=state.me.wing+' · '+profileRoomNumber(state.me);
    if(target){
      goToRoom(findRoom(String(target.num),target.side),true);
    }else render();
    refresh();
  }
  function refresh(){
    if(current!==2)return loadResidents();
  }
  function leave(){
    requestVersion++;
    mapStatus.textContent='';
    residentRequest?.abort();
    if(dialog.open)dialog.close();
  }
  async function loadResidents(){
    const request=++requestVersion;
    mapStatus.textContent='';
    mapStatus.classList.remove('loading');
    retry.hidden=true;
    const timer=setTimeout(()=>{
      if(request===requestVersion){
        mapStatus.classList.add('loading');
        mapStatus.textContent='Загружаем жильцов…';
      }
    },300);
    try{
      const rooms=await browseBuilding(building);
      if(request!==requestVersion)return;
      mapStatus.textContent='';
      if(rooms===displayedRooms)return;
      displayedRooms=rooms;
      roomIndex=new Map(rooms.map(room=>[room.num+room.side,room]));
      occupancyVersion++;
      if(current===1 || sheetOpen)render();
    }catch(error){
      if(request!==requestVersion)return;
      displayedRooms=null;
      roomIndex.clear();
      occupancyVersion++;
      render();
      mapStatus.textContent='Не удалось загрузить жильцов. '+error.message;
      retry.hidden=false;
    }finally{
      clearTimeout(timer);
      if(request===requestVersion)mapStatus.classList.remove('loading');
    }
  }
  function showDialog(title,description) {
    dialogTitle.textContent=title;
    dialogBody.replaceChildren();
    dialogBody.scrollTop=0;
    if(description){
      const copy=document.createElement('p');
      copy.textContent=description;
      dialogBody.append(copy);
    }
    if(!dialog.open)dialog.showModal();
  }
  async function openResidents(room,id) {
    residentRequest?.abort();
    residentRequest=new AbortController();
    const request=++residentVersion;
    const [num,side='']=room.split('.');
    showDialog('Комната '+room,'Загрузка…');
    try{
      const {people:residents}=await api('residents',{wing:building,num:Number(num),side},residentRequest.signal);
      if(request!==residentVersion||!dialog.open)return;
      const resident=id===undefined?null:residents.find(p=>String(p.id)===id);
      showDialog('Комната '+room,
        resident?'Корпус '+building+' · '+floor+' этаж':residents.length?'':'Здесь пока никто не зарегистрировался.');
      if(resident)person(resident,dialogBody);
      else residents.forEach(p=>person(p,dialogBody));
    }catch(error){
      if(request!==residentVersion||!dialog.open)return;
      showDialog('Комната '+room,error.message);
      const again=document.createElement('button');
      again.className='link';
      again.textContent='Повторить загрузку';
      again.onclick=()=>openResidents(room,id);
      dialogBody.append(again);
    }
  }
  dialog.addEventListener('close',()=>{
    if(!dialog.open){residentVersion++;residentRequest?.abort();}
  });
  dialog.addEventListener('click',event=>{
    if(event.target!==dialog)return;
    const box=dialog.getBoundingClientRect();
    if(event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom)dialog.close();
  });
  retry.onclick=loadResidents;
  $('map').addEventListener('click',event=>{
    const feedback=event.target.closest('[data-map-feedback]');
    if(feedback && typeof tg?.openTelegramLink==='function'){
      event.preventDefault();
      tg.openTelegramLink(feedback.href);
      return;
    }
    const button=event.target.closest('button,[role=button]');
    if(!button || button===retry || button===ownRoomButton)return;
    const data=button.dataset;
    if(data.territory!==undefined){
      clearSelection();
      query.value='';
      current=2;
      showSearchError();
      render();
      stage.querySelector('[data-campus-building="'+building+'"]').focus({preventScroll:true});
      $('map').scrollIntoView({block:'start'});
      return;
    }
    if(data.zoom){
      const scroller=stage.querySelector('.scroll');
      const center=(scroller.scrollLeft+scroller.clientWidth/2)/scroller.scrollWidth;
      const zoomToSelection=data.zoom==='in' && stage.querySelector('[data-block][aria-pressed=true]');
      zoomLevel=data.zoom==='reset'?0:zoomLevel+(data.zoom==='in'?1:-1);
      render();
      if(zoomToSelection)zoomToSelection.scrollIntoView({block:'center',inline:'center'});
      else scroller.scrollLeft=center*scroller.scrollWidth-scroller.clientWidth/2;
      return;
    }
    if(data.closeSheet!==undefined){
      const trigger=current===0?stage.querySelector('[data-block="'+selected.split('.')[0]+'"]'):
        stage.querySelector('[data-room="'+selected+'"]');
      clearSelection();
      render();
      trigger?.focus({preventScroll:true});
      return;
    }
    if(data.pick)button.closest('details').open=false;
    if(data.block||data.pick)return goToRoom(floorBlocks().get(data.block||data.pick)[0].room,false);
    if(data.room){
      if(current===1 && stage.contains(button)){
        selectRoom(data.room,true);
        render();
      }
      return openResidents(data.room);
    }
    if(data.resident){
      const room=button.closest('[data-context]').dataset.context;
      if(current===1 && stage.contains(button)){
        selectRoom(room,true);
        render();
      }
      return openResidents(room,data.resident);
    }
    if(data.place){
      residentVersion++;
      const kind=data.place;
      const title=placeLabel(kind,Number(data.placeIndex));
      const kitchenLocation=planData().landmarks[floor].kitchenLocation;
      if(kind==='kitchen'&&kitchenLocation){
        return showDialog(title,'Корпус '+building+' · '+floor+' этаж. '+kitchenLocation+'. Место определено по планировке и требует уточнения.');
      }
      const location=kind==='kitchen'&&building==='B'?' · рядом с '+floor+'09.a':kind==='kitchen'?(Number(data.placeIndex)===0?' · рядом с '+(floor===2?'205.b':floor+'06.b'):' · рядом с '+(floor===2?'215.a':floor+'16.a')):
        kind==='coworking'&&building==='B'?' · напротив '+floor+'03.b':
        kind==='coworking'?' · рядом с блоком '+(floor===2?'208':floor+'09'):'';
      return showDialog(title,'Корпус '+building+' · '+(floor===-1?'−1 этаж':floor+' этаж')+location);
    }

    if(data.roomList)return showPage('explore',{wing:data.roomList});
    const nextBuilding=data.building||data.campusBuilding;
    if(nextBuilding){
      if(current===2){
        current=0;
        zoomLevel=0;
        planOffset=0;
        if(nextBuilding===building){
          render();
          refresh();
          campusButton.focus({preventScroll:true});
          return;
        }
      }else if(nextBuilding===building)return;
      setBuilding(nextBuilding);
      render();
      return refresh();
    }
    if(data.floor!==undefined){
      const next=Number(data.floor);
      if(next===floor)return;
      const {atlas,layouts}=planData();
      const footprint=atlas[floor].rooms[selected];
      const sameRoom=footprint && Object.keys(atlas[next].rooms).find(room=>atlas[next].rooms[room]===footprint);
      if(current===0)planOffset=stage.querySelector('.scroll').scrollLeft;
      floor=next;
      clearSelection();
      if(sameRoom)selected=sameRoom;
      if(!layouts[next])current=0;
      query.value='';
      showSearchError();
      render();
      return;
    }else if(data.mapView!==undefined){
      if(current===Number(data.mapView))return;
      if(current===0)planOffset=stage.querySelector('.scroll').scrollLeft;
      current=Number(data.mapView);
      if(current===1)zone=currentSection();
    }else if(data.zone!==undefined){
      zone=Number(data.zone);
      clearSelection();
    }else return;
    render();
    if(data.mapView!==undefined && sheetOpen)centerRoom();
    if(data.scroll!==undefined)stage.scrollIntoView({block:'start'});
  });
  $('map').addEventListener('keydown',event=>{
    if(event.key==='Escape' && sheetOpen && !dialog.open){
      sheet.querySelector('[data-close-sheet]')?.click();
      return;
    }
    if(!event.target.matches('svg [role=button]') || !['Enter',' '].includes(event.key))return;
    event.preventDefault();
    event.target.dispatchEvent(new MouseEvent('click',{bubbles:true}));
  });
  function catalog(wing){
    const rooms=[];
    for(const plan of Object.values(buildings[wing]?.atlas||{})){
      for(const room of Object.keys(plan.rooms)){
        const [number,side='']=room.split('.');
        rooms.push({num:Number(number),side});
      }
    }
    return rooms;
  }
  function isSingleRoom(wing,num){
    return Object.hasOwn(buildings[wing]?.atlas[Math.floor(Number(num)/100)]?.rooms??{},num);
  }
  function hasRoom({wing,num,side}){
    return Boolean(findRoom(String(num),side,wing));
  }
  return {open,refresh,leave,hasRoom,catalog,isSingleRoom};

})();
