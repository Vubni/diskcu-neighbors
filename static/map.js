// Vector geometry for building A, based on the photos of floors 2–5.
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
  const atlas={
    2:{w:1100,h:550,rooms:{
        "205.b":[[77,476],[134,476],[134,535],[77,535]],
        "205.a":[[134,476],[202,476],[202,535],[134,535]],
        "206.b":[[202,476],[271,476],[271,535],[202,535]],
        "206.a":[[271,476],[331,476],[331,535],[271,535]],
        "207.b":[[331,476],[390,476],[390,535],[331,535]],
        "207.a":[[390,476],[457,476],[457,535],[390,535]],
        "209.b":[[457,476],[527,476],[527,535],[457,535]],
        "209.a":[[527,476],[583,476],[583,535],[527,535]],
        "211.b":[[583,476],[638,476],[638,535],[583,535]],
        "211.a":[[638,476],[708,476],[708,535],[638,535]],
        "213":[[708,476],[773,476],[773,535],[708,535]],
        "214.b":[[773,476],[830,476],[830,535],[773,535]],
        "214.a":[[830,476],[900,476],[900,535],[830,535]],
        "215.b":[[900,476],[969,476],[969,535],[900,535]],
        "215.a":[[969,476],[1026,476],[1026,535],[969,535]],
        "208.a":[[396,291],[465,291],[465,350],[396,350]],
        "208.b":[[465,291],[520,291],[520,350],[465,350]],
        "210.a":[[520,291],[578,291],[578,350],[520,350]],
        "210.b":[[578,291],[647,291],[647,350],[578,350]],
        "212.a":[[647,291],[704,291],[704,350],[647,350]],
        "212.b":[[704,291],[773,291],[773,350],[704,350]],
        "201.a":[[162,13],[259,13],[259,77],[202,77],[202,43],[162,43]],
        "201.b":[[201,78],[259,78],[259,135],[201,135]],
        "202":[[201,135],[259,135],[259,195],[201,195]],
        "203.b":[[16,153],[72,153],[72,208],[16,208]],
        "203.a":[[16,208],[72,208],[72,265],[16,265]],
        "204.b":[[16,265],[72,265],[72,321],[16,321]],
        "204.a":[[17,322],[72,322],[72,354],[102,354],[102,339],[124,339],[124,388],[17,388]],
        "220.b":[[843,16],[939,16],[939,45],[901,45],[901,78],[843,78]],
        "220.a":[[843,78],[900,78],[900,138],[843,138]],
        "218":[[843,138],[900,138],[900,200],[843,200]],
        "219.a":[[1033,15],[1088,15],[1088,76],[1033,76]],
        "219.b":[[1033,76],[1088,76],[1088,140],[1033,140]],
        "217.a":[[1033,140],[1088,140],[1088,211],[1033,211]],
        "217.b":[[1033,211],[1088,211],[1088,269],[1033,269]],
        "216.a":[[1033,269],[1088,269],[1088,327],[1033,327]],
        "216.b":[[978,337],[999,337],[999,359],[1033,359],[1033,327],[1088,327],[1088,389],[978,389]]
    }},
    5:{w:1000,h:501,rooms:{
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
        "505.a":[[13,298],[65,298],[65,326],[95,326],[95,309],[113,309],[113,355],[13,355]],
        "502.a":[[149,13],[237,13],[237,70],[184,70],[184,39],[149,39]],
        "502.b":[[185,70],[237,70],[237,128],[185,128]],
        "503":[[185,128],[237,128],[237,183],[185,183]],
        "521.b":[[766,13],[853,13],[853,40],[820,40],[820,70],[766,70]],
        "521.a":[[766,70],[817,70],[817,128],[766,128]],
        "519":[[766,128],[817,128],[817,180],[766,180]],
        "520.a":[[927,13],[989,13],[989,68],[938,68],[938,40],[927,40]],
        "520.b":[[937,69],[989,69],[989,128],[937,128]],
        "518.a":[[937,128],[989,128],[989,193],[937,193]],
        "518.b":[[937,193],[989,193],[989,245],[937,245]],
        "517.a":[[937,245],[989,245],[989,298],[937,298]],
        "517.b":[[888,304],[906,304],[906,327],[938,327],[938,298],[989,298],[989,355],[888,355]]
    }},
    3:{w:1000,h:501,rooms:{
        "306.b":[[65,435],[117,435],[117,488],[65,488]],
        "306.a":[[117,435],[181,435],[181,488],[117,488]],
        "307.b":[[181,435],[244,435],[244,488],[181,488]],
        "307.a":[[244,435],[300,435],[300,488],[244,488]],
        "308.b":[[300,435],[352,435],[352,488],[300,488]],
        "308.a":[[352,435],[414,435],[414,488],[352,488]],
        "310.b":[[414,435],[477,435],[477,488],[414,488]],
        "310.a":[[477,435],[528,435],[528,488],[477,488]],
        "312.b":[[528,435],[580,435],[580,488],[528,488]],
        "312.a":[[580,435],[643,435],[643,488],[580,488]],
        "314":[[643,435],[699,435],[699,488],[643,488]],
        "315.b":[[699,435],[752,435],[752,488],[699,488]],
        "315.a":[[752,435],[816,435],[816,488],[752,488]],
        "316.b":[[816,435],[880,435],[880,488],[816,488]],
        "316.a":[[880,435],[932,435],[932,488],[880,488]],
        "309.a":[[359,264],[421,264],[421,317],[359,317]],
        "309.b":[[421,264],[472,264],[472,317],[421,317]],
        "311.a":[[472,264],[524,264],[524,317],[472,317]],
        "311.b":[[524,264],[586,264],[586,317],[524,317]],
        "313.a":[[586,264],[636,264],[636,317],[586,317]],
        "313.b":[[636,264],[699,264],[699,317],[636,317]],
        "301.b":[[12,12],[78,12],[78,39],[64,39],[64,70],[12,70]],
        "301.a":[[12,70],[64,70],[64,128],[12,128]],
        "304.b":[[12,128],[64,128],[64,186],[12,186]],
        "304.a":[[12,186],[64,186],[64,242],[12,242]],
        "305.b":[[12,242],[64,242],[64,295],[12,295]],
        "305.a":[[12,296],[65,296],[65,326],[93,326],[93,309],[111,309],[111,352],[12,352]],
        "302.a":[[147,13],[236,13],[236,70],[184,70],[184,39],[147,39]],
        "302.b":[[184,70],[236,70],[236,128],[184,128]],
        "303":[[184,128],[236,128],[236,179],[184,179]],
        "321.b":[[765,13],[854,13],[854,40],[822,40],[822,69],[765,69]],
        "321.a":[[765,69],[817,69],[817,128],[765,128]],
        "319":[[765,128],[817,128],[817,179],[765,179]],
        "320.a":[[927,12],[989,12],[989,70],[935,70],[935,40],[927,40]],
        "320.b":[[935,70],[989,70],[989,130],[935,130]],
        "318.a":[[935,130],[989,130],[989,193],[935,193]],
        "318.b":[[935,193],[989,193],[989,245],[935,245]],
        "317.a":[[935,245],[989,245],[989,297],[935,297]],
        "317.b":[[887,303],[904,303],[904,327],[936,327],[936,297],[989,297],[989,355],[887,355]]
    }},
    4:{w:1100,h:550,rooms:{
        "406.b":[[72,479],[124,479],[124,537],[72,537]],
        "406.a":[[124,479],[197,479],[197,537],[124,537]],
        "407.b":[[197,479],[269,479],[269,537],[197,537]],
        "407.a":[[269,479],[329,479],[329,537],[269,537]],
        "408.b":[[329,479],[386,479],[386,537],[329,537]],
        "408.a":[[386,479],[457,479],[457,537],[386,537]],
        "410.b":[[457,479],[529,479],[529,537],[457,537]],
        "410.a":[[529,479],[583,479],[583,537],[529,537]],
        "412.b":[[583,479],[640,479],[640,537],[583,537]],
        "412.a":[[640,479],[710,479],[710,537],[640,537]],
        "414":[[710,479],[776,479],[776,537],[710,537]],
        "415.b":[[776,479],[830,479],[830,537],[776,537]],
        "415.a":[[830,479],[902,479],[902,537],[830,537]],
        "416.b":[[902,479],[971,479],[971,537],[902,537]],
        "416.a":[[971,479],[1028,479],[1028,537],[971,537]],
        "409.a":[[395,290],[465,290],[465,350],[395,350]],
        "409.b":[[465,290],[520,290],[520,350],[465,350]],
        "411.a":[[520,290],[578,290],[578,350],[520,350]],
        "411.b":[[578,290],[646,290],[646,350],[578,350]],
        "413.a":[[646,290],[703,290],[703,350],[646,350]],
        "413.b":[[703,290],[774,290],[774,350],[703,350]],
        "401.b":[[13,13],[86,13],[86,43],[69,43],[69,77],[13,77]],
        "401.a":[[13,77],[69,77],[69,142],[13,142]],
        "404.b":[[13,142],[69,142],[69,205],[13,205]],
        "404.a":[[13,205],[69,205],[69,266],[13,266]],
        "405.b":[[13,266],[69,266],[69,326],[13,326]],
        "405.a":[[13,326],[69,326],[69,357],[102,357],[102,338],[117,338],[117,389],[13,389]],
        "402.a":[[162,13],[257,13],[257,76],[205,76],[205,43],[162,43]],
        "402.b":[[205,76],[257,76],[257,139],[205,139]],
        "403":[[205,139],[257,139],[257,194],[205,194]],
        "421.b":[[847,14],[943,14],[943,44],[908,44],[908,77],[847,77]],
        "421.a":[[847,77],[907,77],[907,139],[847,139]],
        "419":[[847,139],[907,139],[907,196],[847,196]],
        "420.a":[[1020,13],[1090,13],[1090,76],[1035,76],[1035,43],[1020,43]],
        "420.b":[[1035,76],[1090,76],[1090,141],[1035,141]],
        "418.a":[[1035,141],[1090,141],[1090,209],[1035,209]],
        "418.b":[[1035,209],[1090,209],[1090,268],[1035,268]],
        "417.a":[[1035,268],[1090,268],[1090,325],[1035,325]],
        "417.b":[[980,337],[1000,337],[1000,358],[1035,358],[1035,325],[1090,325],[1090,389],[980,389]]
    }}
  };
  function bounds(points) {
    const x = points.map(p=>p[0]), y = points.map(p=>p[1]);
    return {x:Math.min(...x), y:Math.min(...y), X:Math.max(...x), Y:Math.max(...y)};
  }
  function floorBlocks() {
    const blocks = new Map();
    for (const [room,points] of Object.entries(planData().atlas[floor].rooms)) {
      const num = room.split('.')[0];
      if (!blocks.has(num)) blocks.set(num,[]);
      blocks.get(num).push({room,points,...bounds(points)});
    }
    return blocks;
  }
  // Architectural strokes use the rectified photograph's coordinate system.
  const shells={
    3:[[6,5],[242,5],[242,184],[208,184],[208,256],[790,256],[790,183],[759,183],[759,6],[993,6],[993,494],[6,494]],
    4:[[7,6],[264,6],[264,201],[226,201],[226,284],[874,284],[874,205],[839,205],[839,6],[1095,6],[1095,543],[7,543]],
    5:[[6,6],[243,6],[243,184],[211,184],[211,256],[791,256],[791,184],[760,184],[760,7],[994,7],[994,494],[7,494]],
    2:[[8,7],[266,7],[266,201],[231,201],[231,284],[871,284],[871,204],[835,204],[835,9],[1095,9],[1095,541],[11,541]]
  };
  function entryDirection(room) {
    if(building==='B'){
      if(room.startsWith('204.'))return 'right';
      return planData().atlas[floor].rooms[room][0][1]<210?'bottom':'top';
    }
    const groups=planData().layouts[floor];
    for(let wing=0;wing<3;wing++)for(let side=0;side<2;side++){
      if(!groups[wing][side].includes(room))continue;
      if(wing===1)return side?'top':'bottom';
      if(wing===0 && floor===2)return side?'right':'left';
      return side?'left':'right';
    }
  }
  function architecture(plan) {
    const walls=[],windows=[],doors=[],cores=[];
    for(const rooms of floorBlocks().values()){
      const entry=entryDirection(rooms[0].room);
      const vertical=entry==='left'||entry==='right';
      const direction=(entry==='right'||entry==='bottom')?1:-1;
      const block=bounds(rooms.flatMap(r=>r.points));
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
    
      const face=vertical?(direction===1?block.X:block.x):(direction===1?block.Y:block.y);
      const [left,,cross,right]=planData().landmarks[floor].hall;
      const spine=vertical?(face<plan.w/2?left:right):cross;
      const depth=Math.max(2,(spine-face)*direction-9);
      const lo=vertical?block.y:block.x,hi=vertical?block.Y:block.X,mid=(lo+hi)/2;
      const pt=(d,t)=>vertical?`${face+d*direction} ${t}`:`${t} ${face+d*direction}`;
      cores.push(`M${pt(0,lo)}L${pt(depth,lo)}L${pt(depth,mid-6)}M${pt(depth,mid+6)}L${pt(depth,hi)}L${pt(0,hi)}`);
    }
    return `<g pointer-events="none" fill="none" stroke-linejoin="round"><polygon points="${planData().shells[floor].map(p=>p.join(',')).join(' ')}" stroke="var(--map-shell)" stroke-width="4"/><path d="${cores.join(' ')}" stroke="var(--map-partition)" stroke-width="1.5"/><path d="${walls.join(' ')}" stroke="var(--map-wall)" stroke-width="1.9"/><path d="${windows.join(' ')}" stroke="var(--map-paper)" stroke-width="2.9"/><path d="${windows.join(' ')}" stroke="var(--map-window)" stroke-width=".75"/><path d="${doors.join(' ')}" stroke="var(--map-door)" stroke-width=".8"/></g>`;
  }
  function area(room,fill) {
    return `<polygon points="${room.points.map(p=>p.join(',')).join(' ')}" fill="${fill}"/>`;
  }
  // Kitchen and coworking placements on 3 and 5 are from the campus map.
  const landmarks={
    2:{stairs:[[162,249,51,82],[888,251,54,84]],lifts:[[224,348,33,40],[845,347,31,42]],hall:[139,88,411,961]},
    3:{stairs:[[141,230,51,78],[810,231,48,78]],lifts:[[201,315,30,39],[772,315,30,39]],hall:[125,84,375,874],
       kitchen:[[12,414,53,75],[932,415,56,74]],wc:[[32,393,25,18],[942,394,25,18]],coworking:[[301,265,57,90]]},
    4:{stairs:[[151,252,60,86],[897,253,55,86]],lifts:[[221,348,33,40],[849,348,31,42]],hall:[136,91,414,972]},
    5:{stairs:[[143,231,51,78],[810,231,48,78]],lifts:[[202,315,30,39],[773,315,30,39]],hall:[128,83,375,874],
       kitchen:[[13,415,56,74],[933,415,55,74]],wc:[[34,393,25,19],[941,393,25,19]],coworking:[[302,264,57,92]]}
  };
  // Coordinates digitized from the second-floor wall plan in building B.
  const secondFloorB={
    plan:{
      w:1240,h:410,
      rooms:{
        '204.b':[[21,9],[99,9],[99,25],[141,25],[141,90],[102,90],[102,107],[22,107]],
        '204.a':[[22,111],[101,111],[101,180],[22,180]],
        '205.b':[[23,247],[64,247],[64,298],[112,298],[112,375],[23,375]],
        '205.a':[[114,298],[187,298],[187,376],[114,376]],
        '206.b':[[190,297],[285,297],[285,376],[190,376]],
        '206.a':[[287,298],[352,298],[352,377],[287,377]],
        '207.b':[[365,298],[434,298],[434,377],[365,377]],
        '207.a':[[436,299],[526,299],[526,378],[436,378]],
        '208.b':[[529,299],[620,299],[620,379],[529,379]],
        '208.a':[[622,299],[696,299],[696,379],[622,379]],
        '209.a':[[620,56],[711,56],[711,132],[620,132]],
        '209.b':[[713,56],[783,56],[783,132],[713,132]],
        '210.b':[[700,301],[772,301],[772,380],[700,380]],
        '210.a':[[774,300],[866,300],[866,381],[774,381]],
        '211.a':[[787,56],[859,56],[859,132],[787,132]],
        '211.b':[[863,56],[957,56],[957,133],[863,133]],
        '212.b':[[870,301],[964,301],[964,381],[870,381]],
        '212.a':[[966,301],[1033,301],[1033,382],[966,382]],
        '213.a':[[1051,55],[1119,55],[1119,133],[1051,133]],
        '213.b':[[1123,55],[1215,55],[1215,153],[1166,153],[1166,133],[1123,133]],
        '214.b':[[1036,301],[1122,301],[1122,383],[1036,383]],
        '214.a':[[1125,301],[1172,301],[1172,252],[1215,252],[1215,384],[1125,384]]
      }
    },
    outline:[[11,6],[359,17],[361,99],[526,99],[527,43],[1228,40],[1228,392],[14,384]],
    sectionBounds:[[0,540],[515,970],[853,1240]],
    layout:[
      [['204.b','204.a'],['205.b','205.a','206.b','206.a','207.b','207.a']],
      [['209.a','209.b','211.a','211.b'],['208.b','208.a','210.b','210.a']],
      [['213.a','213.b'],['212.b','212.a','214.b','214.a']]
    ],
    places:{
      hall:[191,157,214,1008],
      stairs:[[291,121,78,59],[971,56,62,107]],
      lifts:[[309,30,44,74]],
      kitchen:[[536,57,79,141]],
      corridorPath:'M191 158V214H1008V151M191 158H291'
    }
  };
  const buildings={
    A:{atlas,layouts,shells,landmarks},
    B:{atlas:{2:secondFloorB.plan},layouts:{2:secondFloorB.layout},
       shells:{2:secondFloorB.outline},landmarks:{2:secondFloorB.places}}
  };
  const planData=()=>buildings[building];

  function circulation(){
    const {hall,corridorPath}=planData().landmarks[floor];
    const [l,t,b,r]=hall;
    const path=corridorPath||`M${l} ${t}V${b}H${r}V${t}`;
    return `<path d="${path}" fill="none" stroke="var(--map-hall)" stroke-width="16" stroke-linejoin="round"/>`;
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
    coworking:{label:'Коворкинг',className:'workSign',
      icon:'M4 4h16v12H4ZM12 16v4m-4 0h8'}
  };
  function placeIcon(type) {
    return `<path d="${type.icon}" fill="none" stroke="white" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  function placeLabel(kind,i) {
    if(kind==='kitchen'&&planData().landmarks[floor].kitchen.length===2)return i===0?'Левая кухня':'Правая кухня';
    if(kind==='wc')return i===0?'Туалет у левой кухни':'Туалет у правой кухни';
    if(kind==='kitchen'&&building==='B')return 'Кухонная зона';
    return placeTypes[kind].label;
  }
  function amenities({rotate=false,visible=()=>true}={}) {
    return Object.entries(placeTypes).flatMap(([kind,type])=>
      (planData().landmarks[floor][kind]||[]).map(([x,y,w,h],i)=>{
        if(!visible(x+w/2,y+h/2))return '';
        const iconScale=kind==='wc'?0.77:1;
        const treads=kind==='stairs'?Array.from({length:10},(_,k)=>`M3 ${13+k*(h-22)/10}h${w-6}`).join(' '):'';
        return `<g role="button" tabindex="0" aria-label="${placeLabel(kind,i)}" class="${type.className}" data-place="${kind}" data-place-index="${i}" transform="translate(${x} ${y})">
          <rect width="${w}" height="${h}" rx="1" class="mapLandmarkArea" stroke-width="1.6"/>
          <path d="${treads}" fill="none" class="mapLandmarkTreads" stroke-width="1.2"/>
          <g transform="translate(${w/2} ${h/2}) rotate(${rotate?-90:0}) scale(${iconScale}) translate(-12 -12)">
            <rect width="24" height="24" rx="5" class="mapLandmarkIcon"/>${placeIcon(type)}</g></g>`;
      })).join('');
  }
  function legend() {
    return `<div class="mapKey">${Object.entries(placeTypes).filter(([kind])=>planData().landmarks[floor][kind]).map(([kind,type])=>
      `<span><i class="${type.className}"><svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true">${placeIcon(type)}</svg></i>${kind==='kitchen'&&building==='B'?'Кухонная зона':type.label}</span>`).join('')}</div>`;
  }
  function floorDrawing(blocks) {
    const plan=planData().atlas[floor];
    let tint='', labels='';
    for (const [num, rooms] of blocks) {
      const active=num===selected.split('.')[0], box=bounds(rooms.flatMap(r=>r.points));
      const x=(box.x+box.X)/2, y=(box.y+box.Y)/2;
      tint+=rooms.map(r=>area(r,active?'var(--map-selected)':'var(--map-room)')).join('');
      labels+=`<g role="button" aria-label="Блок ${num}" aria-pressed="${active}" tabindex="0" data-block="${num}">
        <rect x="${box.x}" y="${box.y}" width="${box.X-box.x}" height="${box.Y-box.y}" fill="transparent"/>
        <rect class="numberPlate" x="${x-23}" y="${y-13}" width="46" height="26" rx="6"/>
        <text x="${x}" y="${y+1}">${num}</text></g>`;
    }
    return `<svg class="floorplan traced" viewBox="-4 -4 ${plan.w+8} ${plan.h+8}" aria-label="Блоки и стены этажа">${circulation()}${tint}${architecture(plan)}${amenities()}${labels}</svg>`;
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
    const controls=rooms.map(r=>{
      const [cx,cy]=labelPoint(r), residents=roomPreview(r.room);
      const size=Math.min(15,(r.X-r.x-4)/Math.max(residents.length,1));
      const avatars=mapAvatars(residents,cx,cy+6,size);
      return `<g data-context="${r.room}"><g tabindex="0" role="button" aria-label="Комната ${r.room}" data-room="${r.room}" data-target-room="${r.room}">
        ${area(r,'transparent')}<text class="roomLabel" x="${cx}" y="${cy-(residents.length?5:0)}">${r.room}</text></g>${avatars}</g>`;
    }).join('');
    return `<div class="blockDetail"><div class="detailHeading"><h2>Блок ${block}</h2><button class="mapSheetClose" data-close-sheet aria-label="Закрыть карточку блока">×</button></div>
      <div class="focusPaper"><svg class="focusPlan" viewBox="${x} ${y} ${X-x} ${Y-y}" aria-label="Фрагмент плана блока ${block}"><defs><clipPath id="frame"><rect x="${x}" y="${y}" width="${X-x}" height="${Y-y}"/></clipPath></defs><g clip-path="url(#frame)">${surface}${architecture(plan)}${controls}</g></svg></div>
      <div class="mapRoomLinks">${rooms.map(({room})=>room).sort().map(room=>`<button data-room="${room}" class="${room===focusedRoom?'on':''}">Комната ${room}</button>`).join('')}</div></div>`;
  }
  function plan(){
    const blocks=floorBlocks();
    return `<div class="board newPlan"><div class="mapBoardHead"><strong>Этаж ${floor}</strong><span>Выберите блок</span></div>
      <div class="scroll"><div class="${large?'magnified':''}">${floorDrawing(blocks)}</div></div>
      ${legend()}<div class="planTools"><span><i></i> Выбранный блок</span><button class="zoom" id="zoom">${large?'Уменьшить −':'Увеличить +'}</button></div></div>`;
  }
  function labelPoint(room){
    // Find the centre of the widest horizontal strip through a stepped room.
    const y=(room.y+room.Y)/2+0.01;
    const hits=[];
    room.points.forEach(([x,a],i)=>{
      const [X,b]=room.points[(i+1)%room.points.length];
      if(x===X && y>=Math.min(a,b) && y<Math.max(a,b))hits.push(x);
    });
    hits.sort((a,b)=>a-b);
    return [(hits[0]+hits.at(-1))/2,y];
  }
  function corridor(){
    const plan=planData().atlas[floor], straight=building==='B', central=!straight && zone===1;
    const right=zone===2;
    const [start,end]=secondFloorB.sectionBounds[zone];
    const x=straight?start:right?Math.round(plan.w*.748):0;
    const w=straight?end-start:right?plan.w-x:Math.round(plan.w*.252);
    const vw=central?plan.h-Math.round(plan.h*.50):w, vh=central?plan.w:plan.h;
    const t=central?`translate(${plan.h} 0) rotate(90)`:`translate(${-x} 0)`;
    const zones=planData().layouts[floor][zone].flat();
    let paint='',labels='';
    for(const [number,rooms] of floorBlocks()){
      if(!zones.includes(rooms[0].room))continue;
      for(const r of rooms){
        const residents=roomPreview(r.room),[cx,cy]=labelPoint(r);
        const selectedBlock=number===selected.split('.')[0];
        paint+=area(r,r.room===focusedRoom?'var(--map-focused)':selectedBlock?'var(--map-selected)':residents.length?'var(--map-occupied)':'var(--map-room)');
        labels+=`<g data-context="${r.room}"><g tabindex="0" role="button" aria-label="Комната ${r.room}" data-room="${r.room}" data-target-room="${r.room}">${area(r,'transparent')}
          <g transform="translate(${cx} ${cy}) rotate(${central?-90:0})"><text class="aisleLabel" y="${residents.length?-6:0}">${r.room}</text></g></g>
          <g transform="translate(${cx} ${cy+0}) rotate(${central?-90:0})">${mapAvatars(residents,0,9,15)}</g></g>`;
      }
    }
    const segments=straight?[
      {d:'M9 18H26',target:[0,3,26,30]},
      {d:'M26 18H44',target:[26,3,18,30]},
      {d:'M44 18H61',target:[44,3,26,30]}
    ]:[
      {d:'M9 5V29',target:[0,0,22,25]},
      {d:'M9 29H61',target:[22,16,26,20]},
      {d:'M61 29V5',target:[48,0,22,25]}
    ];
    const minimap=`<svg width="73" height="38" viewBox="0 0 70 36" role="group" aria-label="Части этажа">
      ${segments.map(({d,target},i)=>`<g role="button" tabindex="0" data-zone="${i}" aria-label="${sections[i]}" aria-pressed="${zone===i}">
        <path d="${d}" fill="none" stroke="${zone===i?'var(--map-accent)':'var(--map-partition)'}" stroke-width="9"/>
        <rect x="${target[0]}" y="${target[1]}" width="${target[2]}" height="${target[3]}" fill="transparent"/></g>`).join('')}</svg>`;
    const inZone=(px,py)=>central?py>plan.h*.50:px>=x && px<=x+w;
    const adjacent=zone===1?[0,2]:[1];
    return `<section class="atlasWalk"><div class="walkHead"><div><small>Коридор · Этаж ${floor}</small><h2>${sections[zone]}</h2></div>${minimap}</div>
      <div class="zones">${sections.map((s,i)=>`<button data-zone="${i}" aria-pressed="${zone===i}" class="zone ${zone===i?'on':''}">${s}</button>`).join('')}</div>
      ${legend()}<div class="aislePaper"><svg class="aisle" viewBox="-3 -3 ${vw+6} ${vh+6}" aria-label="Комнаты и проходы, ${sections[zone]}"><g transform="${t}">${circulation()}${paint}${architecture(plan)}${amenities({rotate:central,visible:inZone})}${labels}</g></svg></div>
      <div class="mapAdjacent">${adjacent.map(wing=>`<button class="continueWing" data-zone="${wing}" data-scroll>${wing<zone?'← ':''}${sections[wing]}${wing>zone?' →':''}</button>`).join('')}</div></section>`;
  }
  const stage=$('mapStage');
  const dialog=$('mapDialog');
  const dialogBody=$('mapDialogBody');
  const mapStatus=$('mapStatus');
  const retry=$('retryMap');
  const sheet=$('mapBlockSheet');
  const search=$('mapSearch');
  const query=$('mapQuery');
  const searchError=$('mapSearchError');
  const ownRoomButton=$('mapOwnRoom');
  let building='A',floor=5,zone=0,selected='501.b',current=0,large=false;
  let focusedRoom=null, sheetOpen=false;
  let initialized=false, roomIndex=new Map(), requestVersion=0, residentVersion=0;
  const escapeMapText=value=>String(value).replace(/[&<>"']/g,char=>({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  })[char]);

  function addressKeys(room) {
    const [num,side]=room.split('.');
    return side?[num+side]:[num+'a',num+'b'];
  }
  function roomPreview(room) {
    return addressKeys(room).flatMap(key=>roomIndex.get(key)?.preview||[]).slice(0,3);
  }
  function mapAvatars(residents,x,y,size) {
    return residents.map((p,i)=>{
      const cx=x+(i-(residents.length-1)/2)*(size+1);
      const initials=p.name.trim().split(/\s+/).slice(0,2).map(word=>Array.from(word)[0]).join('');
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
  function render() {
    const offset=stage.querySelector('.scroll')?.scrollLeft||0;
    stage.innerHTML=current===0?plan():corridor();
    const scroller=stage.querySelector('.scroll');
    if(scroller)scroller.scrollLeft=offset;
    sheet.hidden=!sheetOpen;
    $('map').classList.toggle('hasMapSheet',sheetOpen);
    if(sheetOpen){
      const rooms=floorBlocks().get(selected.split('.')[0]);
      sheet.innerHTML=blockDetail(rooms);
    }
    for(const button of $('map').querySelectorAll('[data-building],[data-floor],[data-map-view]')){
      const data=button.dataset;
      const active=data.building!==undefined?data.building===building:
        data.floor!==undefined?Number(data.floor)===floor:Number(data.mapView)===current;
      button.hidden=data.floor!==undefined && !planData().atlas[data.floor];
      button.classList.toggle('on',active);
      button.setAttribute('aria-pressed',String(active));
    }
  }
  function currentSection() {
    return Math.max(0,planData().layouts[floor].findIndex(section=>section.flat().includes(selected)));
  }
  function findRoom(block,side) {
    const rooms=planData().atlas[Math.floor(Number(block)/100)]?.rooms;
    if(!rooms)return null;
    const exact=side?block+'.'+side:block;
    if(Object.hasOwn(rooms,exact))return exact;
    // A block without lettered rooms has one physical room on the plan.
    if(side)return Object.hasOwn(rooms,block)?block:null;
    return Object.keys(rooms).find(room=>room.startsWith(block+'.'))||null;
  }
  function ownRoom() {
    const me=state.me;
    return me?.wing===building?findRoom(String(me.num),me.side):null;
  }
  function selectRoom(room,highlight=false) {
    const next=Number(room[0]);
    if(floor!==next)large=false;
    floor=next;
    selected=room;
    focusedRoom=highlight?room:null;
    zone=currentSection();
  }
  function centerRoom() {
    if(current===0){
      const block=stage.querySelector('[data-block="'+selected.split('.')[0]+'"]');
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
    if(!pointerNavigation)sheet.querySelector("[data-close-sheet]").focus({preventScroll:true});
  }
  function showSearchError(message='') {
    searchError.textContent=message;
    searchError.hidden=!message;
    query.setAttribute('aria-invalid',String(Boolean(message)));
  }
  search.addEventListener('submit',event=>{
    event.preventDefault();
    const match=query.value.trim().toLowerCase().match(/^([2-5][0-9]{2})(?:\s*[-.]?\s*([abаб]))?$/u);
    const side=match?.[2]?.replace('а','a').replace('б','b');
    const room=match&&findRoom(match[1],side);
    if(!room){
      showSearchError('Такой комнаты нет на карте корпуса '+building+'.');
      return;
    }
    showSearchError();
    query.blur();
    goToRoom(room,Boolean(side));
  });
  query.addEventListener('input',()=>showSearchError());
  ownRoomButton.onclick=()=>{
    const room=ownRoom();
    if(room)goToRoom(room,true);
  };
  function setBuilding(next) {
    building=next;
    const available=planData().atlas;
    const defaultFloor=Math.max(...Object.keys(available).map(Number));
    const own=ownRoom();
    selectRoom(own||Object.keys(available[defaultFloor].rooms)[0],Boolean(own));
    large=false;
    sheetOpen=false;
    roomIndex=new Map();
    query.value='';
    showSearchError();
  }
  async function open() {
    if(!initialized){
      if(buildings[state.me?.wing])setBuilding(state.me.wing);
      initialized=true;
    }
    ownRoomButton.hidden=!ownRoom();
    render();
    const request=++requestVersion;
    mapStatus.textContent='Загружаем жильцов…';
    retry.hidden=true;
    try{
      const {rooms}=await api('browse',{wing:building});
      if(request!==requestVersion)return;
      roomIndex=new Map(rooms.map(room=>[room.num+room.side,room]));
      mapStatus.textContent='';
      render();
    }catch(error){
      if(request!==requestVersion)return;
      mapStatus.textContent=error.message;
      retry.hidden=false;
    }
  }
  function showDialog(title,description) {
    const heading=document.createElement('h2');
    heading.textContent=title;
    dialogBody.replaceChildren(heading);
    if(description){
      const copy=document.createElement('p');
      copy.textContent=description;
      dialogBody.append(copy);
    }
    if(!dialog.open)dialog.showModal();
  }
  async function openResidents(room,id) {
    const request=++residentVersion;
    showDialog('Комната '+room,'Загрузка…');
    try{
      const groups=await Promise.all(addressKeys(room).map(key=>api('residents',{
        wing:building,num:Number(key.slice(0,-1)),side:key.slice(-1)
      })));
      if(request!==residentVersion||!dialog.open)return;
      const residents=groups.flatMap(group=>group.people);
      const resident=id===undefined?null:residents.find(p=>String(p.id)===id);
      showDialog(resident?.name||'Комната '+room,
        resident?'Корпус '+building+' · '+floor+' этаж · '+room:residents.length?'':'Здесь пока никто не зарегистрировался.');
      if(resident)person(resident,dialogBody,'Открыть в Telegram');
      else residents.forEach(p=>person(p,dialogBody));
    }catch(error){
      if(request===residentVersion&&dialog.open)showDialog('Комната '+room,error.message);
    }
  }
  retry.onclick=open;
  $('map').addEventListener('click',event=>{
    const button=event.target.closest('button,[role=button]');
    if(!button || button===retry || button===ownRoomButton)return;
    const data=button.dataset;
    if(data.closeSheet!==undefined){
      sheetOpen=false;
      sheet.hidden=true;
      $('map').classList.remove('hasMapSheet');
      const trigger=current===0?stage.querySelector('[data-block="'+selected.split('.')[0]+'"]'):
        stage.querySelector('[data-room="'+selected+'"]');
      trigger?.focus({preventScroll:true});
      return;
    }
    if(data.block)return goToRoom(floorBlocks().get(data.block)[0].room,false);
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
      const kind=data.place;
      const title=placeLabel(kind,Number(data.placeIndex));
      const location=kind==='kitchen'&&building==='B'?' · рядом с 209.a':kind==='kitchen'?(Number(data.placeIndex)===0?' · рядом с '+floor+'06.b':' · рядом с '+floor+'16.a'):
        kind==='coworking'?' · рядом с блоком '+floor+'09':'';
      return showDialog(title,'Корпус '+building+' · '+floor+' этаж'+location);
    }

    if(data.building!==undefined){
      if(data.building===building)return;
      setBuilding(data.building);
      return open();
    }
    if(data.floor!==undefined){
      const next=Number(data.floor);
      if(next===floor)return;
      selectRoom(Object.keys(planData().atlas[next].rooms)[0]);
      sheetOpen=false;
    }else if(data.mapView!==undefined){
      current=Number(data.mapView);
      if(current===1)zone=currentSection();
    }else if(data.zone!==undefined){
      zone=Number(data.zone);
      sheetOpen=false;
    }else if(button.id==='zoom')large=!large;
    else return;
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
  return {open};

})();
