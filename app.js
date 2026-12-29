const DATA_URL='./timetable-data.json';
// 停留所の位置（緯度、経度）
const STOP_POS={
  'YRP野比駅':[35.212063,139.685063],
  '光の丘2番':[35.224688,139.668188],
  '通信研究所':[35.225437,139.663188]
};
const ABBR={'通信研究所':'通研','横須賀市民病院':'病院','光の丘2番':'丘2','YRPセンター':'YRP'};
const ICON_ATTR='width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"';
const ICON_SUN=`<svg ${ICON_ATTR}><circle cx="12" cy="12" r="5"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/></svg>`;
const ICON_MOON=`<svg ${ICON_ATTR}><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`;
// 時刻表の寸法: 1分あたりの高さ、同じ列のラベルの最小間隔、上の余白
const PPM=2.8,LANE_GAP=28,TOP=20;

const nextWrap=document.getElementById('nextWrap');
const timeline=document.getElementById('timeline');
const scroller=timeline.parentElement;
const laneHeader=document.getElementById('laneHeader');
const tableTitle=document.getElementById('tableTitle');
const nextSection=document.getElementById('nextSection');
const tableSection=document.getElementById('tableSection');
const clockDisplay=document.getElementById('clockDisplay');
const themeBtn=document.querySelector('[data-theme-toggle]');

function getDefaultDay(){ const dow=new Date().getDay(); return (dow===0||dow===6)?'holiday':'weekday'; }
function getDefaultTheme(){ const h=new Date().getHours(); return (h>=6&&h<18)?'light':'dark'; }

const state={stop:'通信研究所',day:getDefaultDay(),mode:'next',theme:null};
let busData=null;

/* ── テーマ ── */
function applyTheme(t){
  state.theme=t;document.documentElement.setAttribute('data-theme',t);
  themeBtn.innerHTML=t==='dark'?ICON_SUN:ICON_MOON;
}

// ボタンでの切り替えは画面全体を溶け合わせる。未対応のブラウザーは即時に切り替える
themeBtn.addEventListener('click',()=>{
  const next=state.theme==='dark'?'light':'dark';
  if(document.startViewTransition)document.startViewTransition(()=>applyTheme(next));
  else applyTheme(next);
});

/* ── データ ── */
function toMins(hhmm){const[h,m]=hhmm.split(':').map(Number);return h*60+m;}
function nowMins(){const n=new Date();return n.getHours()*60+n.getMinutes();}
const abbr=s=>ABBR[s]||s;

// 選択中の曜日区分と停留所の便を、時刻順に返す
function departures(){
  const groups=busData?.[state.day]?.[state.stop]||[];
  return groups.flatMap(s=>s.times.map(t=>({...s,time:t,mins:toMins(t)}))).sort((a,b)=>a.mins-b.mins);
}

// destination は「行先（○○経由）」形式。行先と経由地に分解する
function laneInfo(dep){
  const note=dep.note||'';
  const bay=note.includes('1番')?'1':note.includes('2番')?'2':'';
  const m=dep.destination.match(/^(.+?)（(.+?)）$/);
  const via=m?m[2].replace(/経由$/,''):'';
  return{
    main:abbr(m?m[1]:dep.destination),
    via:via==='直通'?'':abbr(via),
    bay,
    full:dep.destination
  };
}

function laneKey(dep){const i=laneInfo(dep);return`${i.main}|${i.via}|${i.bay}`;}

// 時刻表の列を [キー, 情報] の組で返す
function orderedLanes(all){
  const seen=new Map();
  all.forEach(d=>{const k=laneKey(d);if(!seen.has(k))seen.set(k,laneInfo(d));});
  const lanes=[...seen];
  if(state.stop!=='YRP野比駅')return lanes;
  // のりば順（①→②）を優先し、その中を行先順に並べる
  const order=['丘2','病院','通研'];
  const rank=i=>[i.bay==='1'?0:i.bay==='2'?1:2,(order.indexOf(i.main)+1||99)];
  return lanes.sort(([,a],[,b])=>{
    const x=rank(a),y=rank(b);
    return x[0]-y[0]||x[1]-y[1];
  });
}

/* ── 直近 ── */
function updateClock(){
  clockDisplay.textContent=new Date().toLocaleTimeString('ja-JP',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
}

function renderNext(){
  const nm=nowMins();
  const upcoming=departures().filter(x=>x.mins>=nm).slice(0,3);

  if(!upcoming.length){nextWrap.innerHTML='<div class="empty">本日の運行は終了しています。</div>';return;}
  nextWrap.innerHTML=upcoming.map((bus,idx)=>{
    const info=laneInfo(bus);
    return`<div class="next-box${idx===0?' primary':''}">
      <div class="next-box-label">${['先発','次発','次々発'][idx]}</div>
      <div class="next-box-time">${bus.time}</div>
      <div class="next-box-meta">${bus.mins-nm}分後${info.bay?` · ${info.bay}番のりば`:''}</div>
      <div class="next-box-dest">${info.full}</div>
    </div>`;
  }).join('');
}

/* ── 時刻表 ── */
function addEl(parent,className,style={},tag='div'){
  const el=document.createElement(tag);
  el.className=className;
  Object.assign(el.style,style);
  parent.appendChild(el);
  return el;
}

// 見出しは「発車場所（小さく） 行先 ゆき」
function titleFor(){
  const to=state.stop==='YRP野比駅'?'通信研究所':'YRP野比駅';
  return`<span class="tl-from">${state.stop} →</span> ${to} ゆき`;
}

// ラベル幅を実測し、サブ列を隙間なく並べられるようにする
function measureLabelWidth(){
  const probe=addEl(timeline,'lbl',{visibility:'hidden'});
  probe.innerHTML='<span class="lbl-time">00:00</span>';
  const width=Math.ceil(probe.getBoundingClientRect().width)+2;
  probe.remove();
  return width;
}

// 見出し（のりば／経由／行先）。スクロール領域の外に置くため、
// 縦スクロールバーは時刻の領域だけに現れる
function renderLaneHeader(lanes,{axisX,laneX,laneStep,labelW,width}){
  laneHeader.innerHTML='';
  const bar=addEl(laneHeader,'tl-lanes');
  // 見出しの中でも縦軸を切らさず上まで繋ぐ
  addEl(bar,'tl-axis-head',{left:`${axisX}px`},'span');
  const keyCol=addEl(bar,'tl-lane-keys',{width:`${axisX-6}px`},'span');
  keyCol.innerHTML=['のりば','経由','行先'].map(t=>`<span class="lh-row">${t}</span>`).join('');
  lanes.forEach(([key,info])=>{
    // 先頭列（メインの時刻列）の中心に合わせる。左右は隣のレーンとキー列を侵さない幅に収める
    const center=laneX[key]+(labelW-2)/2;
    const half=Math.min((laneStep-6)/2,center-(axisX+4),width-8-center);
    const head=addEl(bar,'tl-lane-head',{left:`${center-half}px`,width:`${half*2}px`},'span');
    head.innerHTML=`<span class="lh-row">${info.bay?info.bay+'番':'―'}</span>`
      +`<span class="lh-row lh-via">${info.via||'―'}</span>`
      +`<span class="lh-row">${info.main}</span>`;
  });
  const headH=Math.ceil(Math.max(...[...bar.querySelectorAll('.tl-lane-head,.tl-lane-keys')].map(h=>h.getBoundingClientRect().height)));
  bar.style.height=`${headH+16}px`;
}

// 15分ごとの目盛りと時刻、現在時刻の線
function renderGrid(minM,maxM,nm){
  for(let t=minM;t<=maxM;t+=15){
    const top=`${TOP+(t-minM)*PPM}px`,isHour=t%60===0,isNoon=t===720;
    addEl(timeline,'tick '+(isNoon?'noon':isHour?'major':'minor'),{top});
    const label=addEl(timeline,'tlabel '+(isHour?'major':'minor'),{top});
    label.textContent=isHour?`${String(t/60).padStart(2,'0')}:00`:String(t%60).padStart(2,'0');
  }
  if(nm>=minM&&nm<=maxM)addEl(timeline,'now-line',{top:`${TOP+(nm-minM)*PPM}px`});
}

// 各便の点、引き出し線、時刻ラベル
function renderDepartures(all,{axisX,laneX,laneStep,labelW},minM,nm){
  const nextTime=all.find(x=>x.mins>=nm)?.time;
  // レーンに横幅の余裕があれば列を分け、混雑時間帯の時刻ズレを抑える
  const subCols=Math.max(1,Math.floor(laneStep/labelW));
  const placed={};
  all.forEach(dep=>{
    const k=laneKey(dep),by=TOP+(dep.mins-minM)*PPM;
    const cols=placed[k]||(placed[k]=new Array(subCols).fill(-Infinity));
    let col=0,y=Infinity;
    cols.forEach((last,c)=>{const cand=Math.max(by,last+LANE_GAP);if(cand<y){y=cand;col=c;}});
    cols[col]=y;
    const lx=laneX[k]+col*labelW;
    // 次の便は強調し、過ぎた便は薄く表示する
    const mark=dep.time===nextTime?' next':dep.mins<nm?' past':'';
    addEl(timeline,'dot'+mark,{top:`${by}px`});
    addEl(timeline,'ldr'+mark,{top:`${by}px`,left:`${axisX}px`,width:`${(y===by?lx:lx-12)-axisX}px`});
    const label=addEl(timeline,'lbl'+mark,{top:`${y}px`,left:`${lx}px`});
    label.title=`${dep.time} ${dep.destination}${dep.note?' '+dep.note:''}`;
    label.innerHTML=`<span class="lbl-time">${dep.time}</span>`;
    // ラベルを下にずらした場合は、折れ線でつなぐ
    if(y!==by){
      addEl(timeline,'ldr-v'+mark,{top:`${by}px`,left:`${lx-12}px`,height:`${y-by}px`});
      addEl(timeline,'ldr'+mark,{top:`${y}px`,left:`${lx-12}px`,width:'12px'});
    }
  });
}

// toNow が真なら現在時刻の付近へ、偽なら今のスクロール位置を保つ
function renderTable(toNow){
  const all=departures(),nm=nowMins(),keepTop=scroller.scrollTop;
  tableTitle.innerHTML=titleFor();
  timeline.innerHTML='';
  if(!all.length){timeline.innerHTML='<div class="empty">該当する時刻がありません。</div>';return;}
  const minM=Math.floor(all[0].mins/15)*15;
  const maxM=Math.ceil(all[all.length-1].mins/15)*15;

  // 列の配置。縦軸の位置は CSS の指定を読み取る
  const axisX=addEl(timeline,'tl-axis').offsetLeft;
  const width=scroller.clientWidth||600;
  const lanes=orderedLanes(all),laneX={};
  const laneStep=Math.floor((width-axisX-24)/lanes.length);
  lanes.forEach(([key],i)=>laneX[key]=axisX+16+i*laneStep);
  const layout={axisX,laneX,laneStep,width,labelW:measureLabelWidth()};

  renderLaneHeader(lanes,layout);
  timeline.style.height=`${Math.max(400,TOP+(maxM-minM)*PPM+40)}px`;
  renderGrid(minM,maxM,nm);
  renderDepartures(all,layout,minM,nm);
  // 現在時刻の線が、表示領域の上から 1/4 の位置に来るようにする
  scroller.scrollTop=toNow?TOP+(nm-minM)*PPM-scroller.clientHeight/4:keepTop;
}

function render(toNow){
  updateClock();
  const showNext=state.mode==='next';
  nextSection.hidden=!showNext;tableSection.hidden=showNext;
  if(!busData){nextWrap.innerHTML='<div class="empty">読み込み中...</div>';return;}
  showNext?renderNext():renderTable(toNow);
}

/* ── 切り替えボタン ── */
// 選択中を示す下敷き。切り替えるとスライドして移動する
const thumbs=[...document.querySelectorAll('.pill-toggle')].map(group=>{
  const thumb=document.createElement('span');
  thumb.className='pill-thumb';
  group.prepend(thumb);
  return{group,thumb};
});

function syncThumbs(animate=true){
  thumbs.forEach(({group,thumb})=>{
    const active=group.querySelector('button.active');
    if(!active)return;
    if(!animate)thumb.style.transition='none';
    thumb.style.width=`${active.offsetWidth}px`;
    thumb.style.height=`${active.offsetHeight}px`;
    thumb.style.transform=`translate(${active.offsetLeft}px, ${active.offsetTop}px)`;
    // 初期表示や画面幅の変化ではアニメーションさせずに位置だけ合わせる
    if(!animate){void thumb.offsetWidth;thumb.style.transition='';}
  });
}

// data-stop、data-day、data-mode のボタンの選択状態を state に合わせる
function markActive(key){
  document.querySelectorAll(`[data-${key}]`).forEach(b=>b.classList.toggle('active',b.dataset[key]===state[key]));
}

function select(key,value){
  state[key]=value;
  markActive(key);
  syncThumbs();render(true);
}

// 停留所を手で選んだ回数。位置の取得中に手で選ばれたら、取得結果は使わない
let manualPicks=0;
['stop','day','mode'].forEach(key=>{
  markActive(key);
  document.querySelectorAll(`[data-${key}]`).forEach(b=>b.addEventListener('click',()=>{
    if(key==='stop')manualPicks++;
    select(key,b.dataset[key]);
  }));
});

/* ── 現在地からの選択 ── */
// 近距離の比較なので、平面に近似した距離の2乗を使う
function nearestStop(lat,lng){
  const dist=([a,b])=>(a-lat)**2+((b-lng)*Math.cos(lat*Math.PI/180))**2;
  return Object.keys(STOP_POS).sort((x,y)=>dist(STOP_POS[x])-dist(STOP_POS[y]))[0];
}

const locateBtn=document.getElementById('locateBtn');
const toast=document.getElementById('toast');
let toastTimer;

function showToast(message){
  toast.textContent=message;toast.hidden=false;
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>{toast.hidden=true;},3000);
}

// ボタンの見た目で、直近の取得が成功したかどうかを示す
function setLocated(located){
  locateBtn.classList.remove('busy');
  locateBtn.classList.toggle('located',located);
  const label=located?'現在地を取得済み（押すと取り直す）':'現在地から停留所を選ぶ';
  locateBtn.title=label;locateBtn.setAttribute('aria-label',label);
}

// 現在地に最も近い停留所を選ぶ。silent が真なら、失敗しても知らせない
function locate(silent){
  const fail=message=>{setLocated(false);if(!silent)showToast(message);};
  if(!navigator.geolocation){fail('この端末では現在地を取得できません');return;}
  const picks=manualPicks;
  locateBtn.classList.add('busy');
  navigator.geolocation.getCurrentPosition(
    ({coords})=>{
      setLocated(true);
      if(picks===manualPicks)select('stop',nearestStop(coords.latitude,coords.longitude));
    },
    // code 1 は利用が許可されていない場合
    e=>fail(e.code===1?'位置情報の利用が許可されていません':'現在地を取得できませんでした'),
    {enableHighAccuracy:true,timeout:10000,maximumAge:60000}
  );
}

locateBtn.addEventListener('click',()=>locate(false));
// 許可済みの場合だけ、開いたときに自動で選ぶ。確認ダイアログはボタンを押すまで出さない
navigator.permissions?.query({name:'geolocation'})
  .then(p=>{if(p.state==='granted'&&!manualPicks)locate(true);})
  .catch(()=>{});

/* ── 起動 ── */
async function loadData(){
  try{
    const r=await fetch(DATA_URL);if(!r.ok)throw 0;
    busData=await r.json();render();
  }catch{nextWrap.innerHTML='<div class="empty">データを読み込めませんでした</div>';}
}

applyTheme(getDefaultTheme());
syncThumbs(false);
document.fonts?.ready.then(()=>syncThumbs(false));
// 見出しはスクロール領域の外にあるため、横スクロールには手動で追従させる
scroller.addEventListener('scroll',()=>{laneHeader.scrollLeft=scroller.scrollLeft;});
let resizeTimer;
window.addEventListener('resize',()=>{
  clearTimeout(resizeTimer);
  resizeTimer=setTimeout(()=>{render();syncThumbs(false);},1);
});
render();loadData();
setInterval(render,60000);
setInterval(updateClock,1000);
