var SPEC={
 arm:{name:'팔씨름 특화',max:3,tracks:{'톱롤':'Cable Top Roll','훅':'Cable Hook Pull','사이드 프레셔':'Cable Side Pressure','백 프레셔':'Cable Back Pressure','리스트·핑거':'Wrist Curl + Finger Curl','회내·회외':'Pronation / Supination','스타트·지구력':'Static Hold (초)'}},
 street:{name:'스트리트 리프팅 특화',max:3,tracks:{'Weighted Pull-up':'Weighted Pull-up','Weighted Chin-up':'Weighted Chin-up','Weighted Dips':'Weighted Dips','원암 풀·친업 단계':'원암 단계 훈련'}},
 sbd:{name:'SBD + 기술 하이브리드',max:2,tracks:{'스쿼트 우선':'Squat','벤치 우선':'Bench Press','데드 우선':'Deadlift','균형 합계':'균형'}}
};
/* 팔씨름 트랙별 도구: [코드, 이름표, 운동 이름, 하는 법]. 첫 줄이 기본값 */
var ATL={
'톱롤':[['cable','케이블','Cable Top Roll','스트랩을 손가락 쪽에 걸고 손목을 세우며 당기기'],['db','덤벨','DB Top Roll','덤벨 한쪽 끝을 잡고 엄지 쪽으로 세워 버티기'],['pin','로딩 핀','Loading Pin Top Roll','스트랩을 손가락 쪽에 걸고 엄지가 위로 가게 손목을 세워 들어 버티기']],
'훅':[['cable','케이블','Cable Hook Pull','손목을 말아 쥐고 몸 쪽으로 당기기'],['db','덤벨','DB Hook Curl','손목을 말아 쥔 채 컬, 90도에서 멈추기'],['pin','로딩 핀','Loading Pin Hook Lift','손목을 말아 쥔 채 팔꿈치를 굽혀 들고 멈추기']],
'사이드 프레셔':[['cable','케이블','Cable Side Pressure','팔꿈치를 고정하고 안쪽으로 밀기'],['db','덤벨','DB Side Pressure','옆으로 누워 팔꿈치 90도, 안쪽으로 돌리기. 가볍게'],['pin','로딩 핀','Loading Pin Side Pressure','옆으로 누워 팔꿈치 90도, 스트랩을 걸고 안쪽으로 돌려 올리기. 가볍게']],
'백 프레셔':[['cable','케이블','Cable Back Pressure','팔 각도를 고정하고 몸 뒤로 당기기'],['db','덤벨','DB Back Pressure','가슴을 벤치에 대고 뉴트럴 그립으로 당겨 멈추기'],['pin','로딩 핀','Loading Pin Back Pressure','벤치를 짚고 숙여 뉴트럴 그립으로 당겨 멈추기']],
'리스트·핑거':[['bar','바벨','Wrist Curl + Finger Curl','손가락까지 풀었다가 말아 올리기'],['cable','케이블','Cable Wrist Curl + Finger Curl','로우 풀리에 바를 걸고 같은 동작'],['db','덤벨','DB Wrist Curl + Finger Curl','덤벨로 같은 동작, 무게는 한 손 기준'],['pin','로딩 핀','Loading Pin Wrist Curl','팔뚝을 벤치에 대고 손가락까지 풀었다가 말아 올리기']],
'회내·회외':[['cable','케이블','Pronation / Supination','스트랩을 감고 손바닥 돌리기'],['db','덤벨','DB Pronation / Supination','덤벨 한쪽 끝을 잡고 손바닥 돌리기'],['pin','로딩 핀','Loading Pin Pronation / Supination','팔뚝을 벤치에 대고 스트랩을 손에 감아 손바닥 돌리기']],
'스타트·지구력':[['cable','케이블','Static Hold (초)','시작 자세로 버티기'],['db','덤벨','DB Static Hold (초)','팔꿈치 90도로 덤벨 버티기'],['pin','로딩 핀','Loading Pin Static Hold (초)','팔꿈치 90도, 시작 자세로 들고 버티기']]};
function trackOf(n){for(var t in ATL)if(ATL[t].some(function(v){return v[2]===n}))return t;return ''}
/* 고른 도구. 지금 장소에 없으면 있는 도구로 */
function armV(t){var L=ATL[t],p=L.filter(function(v){return v[0]===(S.at||{})[t]})[0]||L[0];return okTool(p[0])?p:L.filter(function(v){return okTool(v[0])})[0]||p}
function armN(t){return armV(t)[2]}
function cur(n){var t=trackOf(n);return t?armN(t):n}
function atSeg(t,now){return seg('at',ATL[t].map(function(v){return[v[0],v[1]]}),now[0],t+' 도구')+'<p class="fn">'+now[2]+': '+now[3]+(now[0]==='pin'?(/\.\s|\.$/.test(now[3])?' ':'. ')+'무게는 끼운 원판 합계로 적으세요':'')+'</p>'}
/* 팔씨름 실행 방식: [이름, 하는 법, 횟수 범위(없으면 강도 기준), RPE 상한] */
var XM={full:['Full ROM','끝에서 끝까지, 2초 올리고 2초 내리기'],
short:['Short ROM','시합 각도 앞뒤 짧은 범위에서만 움직이기. 끝까지 풀지 않습니다'],
exp:['Explosive','최대한 빠르게 올리고 천천히 돌아오기. 속도가 느려지면 세트를 끝냅니다',{H:[3,5],V:[4,6],L:[5,8]},7],
iso:['Isometric','시합 각도에서 움직이지 않고 버티기. 숫자는 초입니다',{H:[10,15],V:[15,20],L:[20,30]},8],
ecc:['Eccentric','올릴 때는 반대 손으로 돕고, 4~5초에 걸쳐 버티며 내리기',{H:[4,6],V:[5,8],L:[6,8]},8],
pulse:['Pulse','시합 각도에서 짧고 빠르게 튕기듯 반복하기. 가볍게',{H:[12,15],V:[15,20],L:[20,25]},8],
hold:['Rep + Hold','보통 반복을 하고, 세트마다 마지막 1회에서 10초 버티기']};
/* 강도별 추천 방식. 사이드 프레셔는 팔꿈치 부담이 커서 빠르거나 버티며 내리는 방식을 뺀다 */
var XD={'톱롤':{H:'short',V:'full',L:'exp'},'훅':{H:'short',V:'ecc',L:'exp'},'사이드 프레셔':{H:'short',V:'full',L:'iso'},'백 프레셔':{H:'short',V:'hold',L:'exp'},'리스트·핑거':{H:'full',V:'hold',L:'pulse'},'회내·회외':{H:'full',V:'short',L:'pulse'},'스타트·지구력':{H:'iso',V:'iso',L:'iso'}};
function xOpt(t){return t==='스타트·지구력'?['iso']:t==='사이드 프레셔'?['full','short','iso','hold']:Object.keys(XM)}
function exT(t,i){var c=(S.xm||{})[t+'|'+(i||'')],o=xOpt(t);return o.indexOf(c)>=0?c:XD[t][i]||(o[0])}
function exOf(n,i){var t=trackOf(n);return t?exT(t,i):''}
function xBase(m){return !m||m==='full'||m==='short'||m==='hold'}
function uOf(m){return m==='iso'?'초':'회'}
function xName(m){return XM[m]?XM[m][0]:''}
function xRow(t,i,m,lab,can){var k=t+'|'+(i||''),on=U.xo===k,o=xOpt(t),w=can&&o.length>1,h='<b style="color:var(--ink)">'+lab+xName(m)+'</b><br>'+XM[m][1];
 return (w?'<button class="cn" data-a="xo" data-t="'+k+'" aria-expanded="'+on+'"><span>'+h+'</span>'+chev(0)+'</button>':'<div class="cn"><span>'+h+'</span></div>')+(w&&on?'<div class="fopen" style="margin:2px 0 8px">'+xChips(t,i,m)+'</div>':'')}
function xChips(t,i,m){return '<div class="chs">'+xOpt(t).map(function(q){return '<button class="chip" data-a="xm" data-t="'+t+'|'+(i||'')+'" data-i="'+q+'" aria-pressed="'+(q===m)+'">'+XM[q][0]+'</button>'}).join('')+'</div>'}
function xSpec(t){var s=sched(),v={};ORDER.forEach(function(k){s[k].forEach(function(e){if(e.x===t)(v[e.i]=v[e.i]||[]).push(k)})});return '<div class="rt">실행 방식</div>'+Object.keys(v).sort(function(a,b){return IO[a]-IO[b]}).map(function(i){return xRow(t,i,exT(t,i),v[i].join('·')+' '+INT[i]+': ',1)}).join('')+(t==='사이드 프레셔'?'<p class="fn">팔꿈치 부담이 커서 Explosive, Eccentric, Pulse는 뺐습니다.</p>':'')}
var ONEARM=['Archer Pull-up','한 팔 보조','원암 이센트릭','보조 줄이기','One-arm Chin-up'];
var BASE={'Squat':[0,5],'Bench Press':[0,5],'Deadlift':[0,3],'Weighted Pull-up':[0,4],'Weighted Chin-up':[0,4],'Weighted Dips':[0,5],'Leg Extension':[0,12],'Hanging Leg Raise':[0,10],'Rope Pushdown':[0,12],'Pause Squat':[0,5],'Cable Crunch':[0,12],'Incline Barbell Press':[0,8],'Cable Fly Low-to-High':[0,12],'Overhead Cable Extension':[0,12],'Seated DB Shoulder Press':[0,10],'Lat Pulldown':[0,10],'Barbell Row':[0,8],'Hammer Curl':[0,10],'Pull-over':[0,12],'Reverse Curl':[0,12],'Bench Press (Pause)':[0,5],'Spoto Press':[0,6],'Feet-up Bench Press':[0,3],'RDL':[0,8]};
var ORDER=['A','B','C','D','E'];

var GEN={A:['Leg Extension','Hanging Leg Raise','Rope Pushdown'],B:['Incline Barbell Press','Cable Fly Low-to-High','Overhead Cable Extension'],C:['Lat Pulldown','Barbell Row','Hammer Curl'],D:['Lat Pulldown','Hammer Curl','Hanging Leg Raise'],E:['Bench Press (Pause)','Seated DB Shoulder Press','Overhead Cable Extension']};
var GOPT={A:['Cable Crunch'],B:['Seated DB Shoulder Press','Rope Pushdown'],C:['Pull-over','Reverse Curl'],D:['Reverse Curl','Pull-over'],E:['Cable Fly Low-to-High','Cable Crunch']};
function fill(ex){var i;
 ex.forEach(function(e){
  var b=BASE[e.name]||[0,10],h=last(e.name),w=b[0],r=b[1];
  if(e.arm){w=0;r=10;var hh=null;S.logs.forEach(function(l){if(l.ex===e.name)hh=l;});if(hh){w=hh.sets[0][0];r=hh.sets[0][1];}}
  else if(h){w=h.sets[0][0];r=h.sets[0][1];}
  e.sets=[];for(i=0;i<e.n;i++)e.sets.push({w:w,r:r,d:false});
  e.last=h?'지난번 '+h.sets[0][0]+'kg × '+h.sets.map(function(s){return s[1];}).join('·'):(e.one?'단계 기준 달성 시 다음 단계':'첫 기록');
  if(e.hold)e.last='유지 '+e.n+'세트 · '+e.last;
 });
}
function restOf(e){return /^Feet-up/.test(e.name)&&e.i==='H'?120:/^Feet-up/.test(e.name)?105:(e.req&&!e.arm&&!e.one&&/^(Squat|Bench|Deadlift|Weighted|Pause Squat|Spoto|RDL)/.test(e.name))?150:75;}
function estOf(e){return Math.round((e.n*(40+restOf(e))+90+(e.wu||0)*45)/60);}
function totalEst(a){var t=0;a.forEach(function(e){t+=estOf(e);});return t;}
function setN(e,n){e.n=n;e.sets=e.sets.slice(0,n);}
function isMain(e){return e.req&&!e.arm&&!e.g&&!e.hold;}
function fitTime(b){
 var ex=b.ex.slice(),before=ex.length,budget=S.mins||60,full=totalEst(ex);
 function drop(f){for(var i=ex.length-1;i>=0;i--){if(!ex[i].keep&&f(ex[i])){ex.splice(i,1);return true;}}return false;}
 function shrink(f,min){for(var i=ex.length-1;i>=0;i--){if(f(ex[i])&&ex[i].n>min){setN(ex[i],ex[i].n-1);return true;}}return false;}
 var guard=60;
 while(totalEst(ex)>budget&&guard-->0){
  if(drop(function(e){return !e.req&&!e.hold;}))continue;
  if(drop(function(e){return e.hold&&!e.arm&&!isMain(e);}))continue;
  if(drop(function(e){return e.hold&&e.arm;}))continue;
  if(shrink(function(e){return e.g;},2))continue;
  if(drop(function(e){return e.g;}))continue;
  var arms=ex.filter(function(e){return e.arm;});
  if(arms.length>1&&drop(function(e){return e===arms[arms.length-1];}))continue;
  if(shrink(function(e){return isMain(e)||e.hold;},3))continue;
  if(shrink(function(e){return e.arm;},2))continue;
  if(drop(function(e){return e.hold&&!e.arm;}))continue;
  var rq=ex.filter(function(e){return e.req&&!e.arm;}),rn=rq.filter(function(e){return !e.keep});if(rq.length>2&&rn.length&&drop(function(e){return e===rn[rn.length-1];}))continue;
  break;
 }
 b.ex=ex;b.est=totalEst(ex);b.full=full;
 b.cut=ex.length<before||b.est<full?(before-ex.length>0?before-ex.length+'개 줄임':'세트 조정'):'';
 return b;
}
function mk(name,req,n,o){var e={name:name,req:req,n:n};for(var k in (o||{}))e[k]=o[k];return e;}
function planBuild(key){
 if(!S.useRt||!S.rt||!S.rt.plan||!S.rt.plan[key])return null;
 var sn={},ex=S.rt.plan[key].map(function(x){return Object.assign({},x,{name:/^원암/.test(x.name)?oneN():cur(x.name),arm:!!x.arm||isArm(x.name)})}).filter(function(x){if(sn[x.name])return 0;return sn[x.name]=1}).map(function(x){return mk(x.name,x.tag!=='선택'&&x.tag!=='유지',x.sets,{hold:x.tag==='유지',arm:!!x.arm,i:x.i||'',x:VARX(x.name),track:x.arm?x.name:'',one:/^원암/.test(x.name),why:x.why||''});});
 fill(ex);
 ex.forEach(function(e){if(e.why)e.last=e.why+' · '+e.last;});
 return {key:key,name:sName(key),ex:ex,open:0,short:false,rt:true,note:(S.rt.notes||{})[key]||''};
}
function hist(ex){return S.logs.filter(function(l){return l.ex===ex;});}
function last(ex){var h=realH(ex).filter(function(l){return l.i!=='T'});return h.length?h[h.length-1]:null;}
function best(ex,xm){var m=0,q=xBase(xm)?((S.rec||{})[ex]||{}).b:null;realH(ex).forEach(function(l){if(xm?l.m!==xm:!xBase(l.m))return;l.sets.forEach(function(z){m=Math.max(m,eX(ex,z[0],z[1]))})});return q&&q.w!=null?Math.max(m,eX(ex,q.w,q.r)):m}
/* ---------- 상태 ---------- */
var KEY='stage-gym-v1',$=function(i){return document.getElementById(i)},app=$('app');
var DEF={ps:0,cycN:0,dl:0,dlNo:0,un:'kg',ux:{},at:{},xm:{},bwx:{},pg:'rec',pm:{},bw:70,rl:{},rec:{},nm:{},draft:null,fq:{},md:{},theme:'auto',lx:'auto',rs:[],cyT:0,upd:0,iv:null,prof:{},rtPrev:null,dur:[],bk:0,font:'do',fx:true,mins:60,places:[{id:'gym',n:'헬스장',t:['bar','bench','db','mach','cable','pull','belt','dip'],mx:0},{id:'home',n:'집',t:['pull'],mx:0}],pid:'gym',st:[],goals:[],chal:null,specOrder:['arm','street','sbd'],useRt:false,rt:null,pick:{arm:['톱롤','훅'],street:['Weighted Chin-up','Weighted Dips'],sbd:['균형 합계']},cyc:[],pref:{},armTurn:0,step:1,stepOk:0,logs:[],sess:null};
var S=JSON.parse(JSON.stringify(DEF));
try{var sv=JSON.parse(localStorage.getItem(KEY)||'null');if(sv){Object.assign(S,sv);S.upd=S.upd||1}}catch(e){}
if(!Array.isArray(S.logs))S.logs=[];if(Array.isArray(S.prof))S.prof={};
if(S.stD!==new Date().toDateString())S.st=[];
var U={tab:'home',prev:null,open:null,swap:null,add:null,log:'Bench Press',lv:'cal',mo:0,day:null,gid:null,gf:null,fx:{},enter:'home',ext:{}};
function esc(t){return String(t==null?'':t).replace(/[&<>"']/g,function(c){return '&#'+c.charCodeAt(0)+';'})}
/* ---------- 빈도와 강도 ---------- */
/* 한 순환(A~E 5세션)에 몇 번, 어느 세션에, 얼마나 무겁게 할지 정한다 */
var LIFT={'스쿼트 우선':['Squat'],'벤치 우선':['Bench Press'],'데드 우선':['Deadlift'],'균형 합계':['Bench Press','Squat','Deadlift'],'Weighted Pull-up':['Weighted Pull-up'],'Weighted Chin-up':['Weighted Chin-up'],'Weighted Dips':['Weighted Dips'],'원암 풀·친업 단계':['원암']};
var FQ={'Squat':2,'Bench Press':3,'Deadlift':1,'Weighted Pull-up':2,'Weighted Chin-up':2,'Weighted Dips':2,'원암':2};
/* 세션 배치 순서: 첫 칸이 주력 세션, 그다음은 회복 간격을 두고 */
var SLOT={'Squat':['A','D','B'],'Bench Press':['B','E','C','A'],'Deadlift':['C','A'],'Weighted Pull-up':['D','B','A'],'Weighted Chin-up':['D','B','A'],'Weighted Dips':['E','C','A','B'],'원암':['D','A','B']};
var VAR={'Squat':['Squat','Pause Squat','Squat'],'Bench Press':['Bench Press','Bench Press (Pause)','Spoto Press','Bench Press'],'Deadlift':['Deadlift','RDL']};
var INT={H:'무겁게',V:'보통',L:'가볍게',S:'싱글'},IO={H:0,V:1,L:2,S:0},MODE={bal:['H','V','L','V','L'],heavy:['H','H','V','V','L'],vol:['V','V','V','L','L']};
function VARX(n){for(var k in VAR)if(VAR[k].indexOf(n)>=0)return k;return n}
function fmax(x){return SLOT[x]?SLOT[x].length:5}
function fqOf(x,rank){var v=S.fq[x];return Math.max(1,Math.min(fmax(x),v||FQ[x]||(rank===0?3:2)))}
function modeOf(t){return MODE[S.md[t]]||MODE.bal}
var SHORT={'Squat':'스쿼트','Bench Press':'벤치','Deadlift':'데드','Weighted Pull-up':'풀업','Weighted Chin-up':'친업','Weighted Dips':'딥스','원암':'원암'},HOME={A:'스쿼트',B:'벤치',C:'데드',D:'친업',E:'딥스'};
function sName(k){if((S.nm||{})[k])return S.nm[k];if(S.useRt&&S.rt&&(S.rt.names||{})[k])return S.rt.names[k];
 return autoN()[k]}
/* 기본 루틴 이름: 그날 가장 무거운 리프트와 팔씨름 트랙. 다섯 개가 겹치지 않게 */
function autoN(){var s=sched(),o={},used={},on={};ORDER.forEach(function(k){s[k].forEach(function(e){on[SHORT[e.x]]=1})});
 ORDER.forEach(function(k){var e=s[k].slice().sort(function(a,b){return IO[a.i]-IO[b.i]}),M=e.filter(function(x){return !x.arm}).map(function(x){return SHORT[x.x]}),A=e.filter(function(x){return x.arm}).map(function(x){return x.t.split('·')[0]}),c=[];
  if(k!=='D'&&!on[HOME[k]])M.unshift(HOME[k]);if(!M.length)M=[HOME[k]];
  M.forEach(function(m){A.forEach(function(a){c.push(m+'·'+a)})});M.forEach(function(m){c.push(m+' 데이')});c.push(M[0]+' '+k);
  o[k]=c.filter(function(x){return !used[x]})[0];used[o[k]]=1});return o}
function sched(){var o={A:[],B:[],C:[],D:[],E:[]};
 /* 주력 세션을 먼저 놓고, 나머지 횟수는 덜 붐비는 세션부터 채운다 */
 var L=[],m={A:0,B:0,C:0,D:0,E:0};
 S.specOrder.forEach(function(sp){if(sp==='arm')return;S.pick[sp].forEach(function(t){(LIFT[t]||[]).forEach(function(x){L.push({t:t,x:x,sp:sp,n:fqOf(x),at:[]})})})});
 L.forEach(function(e){var sl=SLOT[e.x],k=sl[0];if(/Pull-up|Chin-up/.test(e.x)&&L.some(function(q){return q!==e&&/Pull-up|Chin-up/.test(q.x)&&q.at[0]==='D'}))k='B';e.at.push(k);m[k]++});
 for(var rd=1;rd<5;rd++)L.forEach(function(e){if(e.n<=rd)return;var c=SLOT[e.x].filter(function(k){return e.at.indexOf(k)<0});c.sort(function(a,b){return m[a]+SLOT[e.x].indexOf(a)*.4-m[b]-SLOT[e.x].indexOf(b)*.4});if(c.length){e.at.push(c[0]);m[c[0]]++}});
 L.forEach(function(e){var md=modeOf(e.t);e.at.forEach(function(k,i){o[k].push({t:e.t,x:e.x,sp:e.sp,i:md[i],name:e.x==='원암'?'원암 단계 훈련: '+S.step+'단계 '+ONEARM[S.step-1]:(VAR[e.x]||[])[i]||e.x})})});
 /* 팔씨름: 한 세션 최대 2개, 같은 트랙은 되도록 하루 이상 띄운다 */
 var ld={A:0,B:0,C:0,D:0,E:0};S.pick.arm.forEach(function(t,r){var n=fqOf(t,r),md=modeOf(t),used=[];for(var j=0;j<n;j++){var c=ORDER.filter(function(k){return used.indexOf(k)<0&&ld[k]<2});if(!c.length)break;
   c.sort(function(a,b){function sc(k){var ix=ORDER.indexOf(k),near=used.reduce(function(m,u){var d=Math.abs(ORDER.indexOf(u)-ix);return Math.max(m,d===1?4:d===4?2:0)},0);return ld[k]*10+near+Math.max(0,m[k]-2)*3+((ix-r*1+5)%5)*.1}return sc(a)-sc(b)});used.push(c[0]);ld[c[0]]++}
  used.sort().forEach(function(k,i){o[k].push({t:t,x:t,sp:'arm',arm:true,i:md[i],name:armN(t)})})});
 return o}
function lastOf(e){if(!e.i&&!e.m)return last(e.name);if(!e.i){var g=realH(e.name).filter(function(l){return !l.m||l.m===e.m});return g.length?g[g.length-1]:null}var h=realH(e.name).filter(function(l){return (l.i||'H')===e.i&&(!e.m||!l.m||l.m===e.m)});return h.length?h[h.length-1]:null}
/* ---------- 내 무게: 최고·최근 기록과 RPE로 시작 무게와 증량 조건을 정한다 ---------- */
/* n = 횟수 + 남긴 횟수(10 - RPE). 실패까지 n회 할 수 있는 무게에서 1RM 추정 */
function rmF(n){return n<=10?36/(37-n):1+n/30}
function isW(x){return /^Weighted/.test(x)}
function eX(x,w,r,p){if(!w&&!isW(x))return 0;var n=Math.max(1,r+(p?10-p:0)),b=isW(x)?S.bw||70:0;return (w+b)*rmF(n)-b}
function wAt(x,e,n){var b=isW(x)?S.bw||70:0;return (e+b)/rmF(n)-b}
var VF={'Pause Squat':['Squat',.92],'Bench Press (Pause)':['Bench Press',.97],'Spoto Press':['Bench Press',.95],'Feet-up Bench Press':['Bench Press',.9],'RDL':['Deadlift',.72]};
/* Feet-up: 최고의 약 75%로 3회씩 여러 세트. 지치기보다 견갑 자세를 반복한다 */
var RG={'Feet-up Bench Press':{H:[4,4],V:[3,3],L:[3,3]},'Squat':{H:[3,5],V:[6,8],L:[6,8]},'Bench Press':{H:[3,5],V:[5,6],L:[5,6],S:[1,1]},'Bench Press (Pause)':{H:[3,5],V:[4,4],L:[4,4]},'Deadlift':{H:[2,4],V:[4,4],L:[4,4]},'RDL':{H:[6,8],V:[6,8],L:[6,8]},'W':{H:[3,5],V:[5,8],L:[6,8]},'A':{H:[6,8],V:[10,12],L:[12,15]}};
function par(n){return VF[n]?VF[n][0]:n}
function isArm(n){return !!trackOf(n)}
function hasRec(){return Object.keys(S.rec||{}).some(function(k){var q=S.rec[k];return q.l||q.my})}
function realH(n){var h=hist(n);return hasRec()?h.filter(function(l){return !l.s}):h}
function isDB(n){return /^(DB|Hammer|Seated DB|Incline (DB|Dumbbell)|Dumbbell)/.test(n)}
function unit(n){var l=uN(n)==='lb';return isDB(n)?(l?5/LBS:2):isArm(n)?(l?2.5/LBS:1.25):l?5/LBS:2.5}
/* 증량 방식: 직접 고른 것 > 전체 설정 > 추천(팔씨름 보수적, SBD 적당히, 나머지 공격적) */
var PM={safe:'보수적',mid:'적당히',fast:'공격적'};
function recM(x){return isArm(x)?'safe':RG[x]&&x!=='W'&&x!=='A'?'mid':'fast'}
function pmOf(n){var x=par(n);if(/^Feet-up/.test(n))return 'safe';return (S.pm||{})[x]||(isArm(x)?'safe':'')||(S.pg&&S.pg!=='rec'?S.pg:recM(x))}
function cust(n){var x=par(n);return Object.keys(S.rl||{}).filter(function(k){return par(k.split('|')[0])===x})}
function rule(n,i,w){var P=par(n),arm=isArm(n),m=RG[n]||RG[P]||(isW(n)?RG.W:arm?RG.A:null),md=pmOf(n),R=m?(m[i||'V']||m.V):/Leg Extension|Raise|Crunch|Fly|Pushdown|Extension/.test(n)?[10,15]:[8,12];
 var lo=R[0],hi=R[1],low=/^(Squat|Pause Squat|Deadlift|RDL|Hack|Leg Press|Front)/.test(n),st=low?unit(n)*2:unit(n),rp=(m?8:9)+(md==='fast'?1:md==='safe'&&!m?-1:0),wide=0,xm=exOf(n,i),X=XM[xm];if(/^Feet-up/.test(n))rp=i==='H'?8:7;if(i==='S'||n==='Bench Press (Pause)'&&i!=='H')rp=7;if(X&&X[2]){lo=X[2][i||'V'][0];hi=X[2][i||'V'][1];rp=X[3]}
 if(md==='safe'&&!arm&&!isDB(n))st=st/2;
 if(!RG[P]&&!isW(n)&&w&&!(X&&X[2])){var q=st/w;wide=q>.15?3:q>.08?2:0;hi+=wide}
 var u=(S.rl||{})[n+'|'+(i||'')]||{};return{lo:lo,hi:Math.max(lo,u.hi||hi),rp:u.rp||rp,st:u.st&&(u.su||'kg')===uN(n)?u.st:st,wide:u.hi?0:wide,L:i==='L'&&!arm,arm:arm,xm:xm,u:uOf(xm),k:xm==='iso'?5:1,md:md,dbl:xm==='exp'||i==='S'?0:md==='fast'?7:md==='mid'?6:0}}
/* 지금 실력(1RM 추정): 앱 기록 > 최근과 최고를 섞은 값 */
function tm(n,xm){var x=par(n),f=VF[n]?VF[n][1]:1,q=(S.rec||{})[x]||{},h=realH(x).filter(function(l){return (xm?!l.m&&xBase(xm)||l.m===xm:xBase(l.m))&&l.i!=='L'&&!l.dl&&l.ts>(q.ts||0)&&Date.now()-l.ts<90*864e5&&l.sets[0][0]>0}).slice(-2);
 if(h.length)return{v:f*Math.max.apply(null,h.map(function(l){return Math.max.apply(null,l.sets.map(function(z){return eX(x,z[0],z[1],z[2])}))})),src:'앱 기록'};if(!xBase(xm))return null;
 var b=q.b&&q.b.w!=null?eX(x,q.b.w,q.b.r,q.b.p):0,l=q.l&&q.l.w!=null?eX(x,q.l.w,q.l.r,q.l.p):0;
 if(l&&b){var g=l/b;return{v:f*(g>=1||g<.9?l:l*.7+b*.3),src:g>=1?'최근 기록':g<.9?'최근 기록만 (최고와 차이가 커서)':'최근 70%, 최고 30%',g:g}}
 if(l)return{v:f*l,src:'최근 기록'};if(b)return{v:f*b*.93,src:'최고 기록에서 7% 낮춤'};return null}
function flo(w,u){return Math.max(0,Math.floor(w/u+.001)*u)}
/* 첫 무게: 세 세트를 모두 RPE 8 안에서 끝낼 수 있게. 지치는 만큼 빼는데 벤치는 적게 빼고, 중량 친업·풀업·딥스는 빼지 않는다 */
function startW(n,i){var t=tm(n,exOf(n,i));if(!t||!t.v)return null;var r=rule(n,i,t.v*.7),k=Math.min(r.hi,r.lo+1);var b=isW(n)?S.bw||70:0;return{w:flo(((wAt(n,t.v,k+10-(r.L?6.5:isW(n)?(i==='H'?9:8):/^Deadlift/.test(n)&&i!=='H'?7:Math.min(8,r.rp)))+b)*(isW(n)?1:par(n)==='Bench Press'?.98:.95)-b)*(isW(n)?1:.98)-(isW(n)?1:0),unit(n)),r:k,src:t.src}}
function okSet(l,r){var p=Math.max.apply(null,l.sets.map(function(z){return z[2]||0})),lo=l.sets.every(function(z){return z[1]>=r.lo});
 return{all:(l.sets.length>1||r.hi===1)&&(r.md==='fast'?l.sets[0][1]>=r.hi&&lo:l.sets.every(function(z){return z[1]>=r.hi})),miss:!lo,p:p}}
function good(o,r){return o.all&&(!o.p||o.p<=r.rp)}
/* 다음 무게: 올리는 조건과 실패했을 때는 증량 방식에 따라 다르다 */
function nextLoad(n,i){var g=nextL(n,i);if(g){g.w=uFit(n,g.w);if(g.up!=null)g.up=uFit(n,g.up)}return g}
/* 마지막 기록 뒤로 가장 길게 쉰 기간: 2주 5%, 4주 10%, 8주 15% 낮춘다 */
function layoff(ts){var a=S.logs.filter(function(l){return !l.s&&l.ts>ts}).map(function(l){return l.ts}).sort(function(x,y){return x-y}).concat(Date.now()),p=ts,m=0;a.forEach(function(t){m=Math.max(m,t-p);p=t});m/=864e5;return m>=56?.15:m>=28?.1:m>=14?.05:0}
function mainL(n){return !!RG[par(n)]&&!isArm(n)||isW(n)}
function arm2(n){return isArm(n)||isDB(n)}
/* 횟수만 세 번 채우면 올리는 예외: RPE 8.5까지. 벤치 계열, 데드, 팔씨름은 예외가 없다 */
function triOk(n){return !isArm(n)&&par(n)!=='Bench Press'&&!/^Deadlift/.test(n)}
function nextL(n,i){var q=(S.rec||{})[par(n)]||{},xm=exOf(n,i),H=realH(n).filter(function(l){return (i?(l.i||'H')===i:true)&&(!xm||(l.m?l.m===xm:xBase(xm)))&&l.ts>(q.ts||0)&&!l.o&&!l.dl&&l.i!=='T'}),l=H[H.length-1],br=l?layoff(l.ts):0;
 if(i==='L'&&!xm||!l){var s=startW(n,i);if(s){var lr=realH(par(n)).slice(-1)[0],b2=lr&&lr.ts>(q.ts||0)?layoff(lr.ts):0;return b2?{w:s.w*(1-b2),rs:[s.r],why:'오래 쉬어 '+b2*100+'% 낮춤'}:{w:s.w,rs:[s.r],why:'내 무게로 계산: '+s.src}}if(!l)return null}
 var w=l.sets[l.sets.length-1][0],r=rule(n,i,w),o=okSet(l,r),L=H[H.length-2],same=L&&Math.abs(L.sets[L.sets.length-1][0]-w)<.05,rs=l.sets.map(function(z){return Math.max(r.lo,Math.min(r.hi,z[1]))}),j=rs.findIndex(function(x){return x<r.hi}),up1=function(){rs[j]=Math.min(r.hi,rs[j]+r.k)};
 if(br&&w)return{w:Math.floor(w*(1-br)/unit(n)+.01)*unit(n),rs:[r.lo],why:'오래 쉬어 '+Math.round(br*100)+'% 낮춤, 채우면 다시 올림'};
 if(!w){if(j>=0)up1();return{w:0,rs:rs,why:o.all?'횟수를 다 채웠습니다. 중량을 더해 보세요':'지난번보다 1회 더'}}
 if(good(o,r)){if(r.md==='safe'&&!(same&&good(okSet(L,r),r)))return{w:w,rs:rs,why:'무게 유지, 한 번 더 채우면 올림'};
  if(r.md!=='safe'&&!o.p&&mainL(n)&&!(same&&okSet(L,r).all))return{w:w,rs:rs,why:'무게 유지, RPE를 안 적어 한 번 더 채우면 올림'};
  var k=o.p&&o.p<=r.dbl?2:1;return{w:w+r.st*k,rs:[r.lo],why:'+'+uF(n,r.st*k)+' 올림, 지난번 조건을 채움',up:w}}
 /* 횟수는 다 채웠는데 RPE 때문에 묶인 것이 세 번째면 반 칸 */
 if(o.all&&!o.miss&&o.p&&triOk(n)){var sc=0;for(var z=H.length-1;z>=0;z--){var oz=okSet(H[z],r);if(Math.abs(H[z].sets[H[z].sets.length-1][0]-w)<.05&&oz.all&&!oz.miss&&oz.p&&oz.p<=8.5)sc++;else break}if(sc>=3){var hs=arm2(n)||r.md==='safe'?r.st:r.st/2;return{w:w+hs,rs:[r.lo],why:'+'+uF(n,hs)+' 올림, 세 번 연속 횟수를 채움',up:w}}}
 if(o.miss&&r.md==='safe')return{w:Math.max(0,w-r.st),rs:[r.lo],why:uF(n,r.st)+' 내림, 지난번 최소 횟수 부족'};
 if(o.miss&&same&&okSet(L,r).miss){var pc=r.md==='fast'?7.5:5;return{w:flo(w*(1-pc/100),unit(n)),rs:[r.lo],why:pc+'% 내림, 두 번 연속 부족'}}
 if(j>=0&&!o.miss)up1();return{w:w,rs:rs,why:o.all?'무게 유지, 지난번이 RPE '+o.p+'로 힘들었음':o.miss?'무게 유지, 횟수부터 회복':r.k>1?'무게 유지, 한 세트 '+r.k+'초 더':'무게 유지, 한 세트 1회 더'}}
/* 공격적으로 하다 최근 6번 중 두 번 내려갔으면 적당히를 권한다 */
function drops(n){if(pmOf(n)!=='fast')return false;return kinds(par(n)).some(function(k){var h=realH(k[0]).filter(function(l){return !l.o&&!l.dl&&l.i!=='T'&&(k[1]?(l.i||'H')===k[1]:true)}).slice(-6),c=0;for(var j=1;j<h.length;j++)if(h[j].sets[0][0]<h[j-1].sets[0][0]-.3)c++;return c>1})}
function condT(n,i,w){var r=rule(n,i,w);if(i==='L'&&!r.arm)return '무겁게·보통 날 기록이 오르면 따라 오릅니다. 이날은 횟수를 채우지 않아도 됩니다.';var rp=r.rp<10?', RPE '+r.rp+' 이하':'';
 return (r.md==='fast'?'첫 세트 '+r.hi+r.u+', 나머지 '+r.lo+r.u+' 이상'+rp+'면 ':r.md==='safe'?'모든 세트 '+r.hi+r.u+rp+'를 두 번 연속 채우면 ':'모든 세트 '+r.hi+r.u+rp+'면 ')+'+'+uF(n,r.st)+(r.dbl&&r.dbl<r.rp?', RPE '+r.dbl+' 이하면 +'+uF(n,r.st*2):'')+(r.rp<8.5&&triOk(n)?'. RPE 8.5까지는 세 번 연속 채워도 '+uF(n,arm2(n)||r.md==='safe'?r.st:r.st/2)+' 올립니다':'')+(r.md!=='safe'&&mainL(n)?'. RPE를 안 적으면 두 번 채워야 올립니다':'')+(r.wide?'. 한 칸이 상대적으로 커서 횟수를 '+r.wide+'회 더 채웁니다':'')+(r.arm?'. 팔꿈치나 손목이 아프면 올리지 않습니다':'')}
function pmSeg(n){var c=cust(n).length;return seg('pm',[['safe','보수적'],['mid','적당히'],['fast','공격적']],c?'':pmOf(n),n+' 증량 방식')+(c?'<p class="fn">직접 설정한 조건을 쓰는 중입니다. 방식을 고르면 자동 조건으로 돌아갑니다.</p>':'')}
function dropBox(n){return drops(n)?'<div class="box" style="margin-top:8px">최근에 무게가 두 번 내려갔습니다. 적당히로 바꾸면 더 꾸준히 올릴 수 있습니다.<button class="sb" data-a="pm" data-i="mid">적당히로 바꾸기</button></div>':''}
function load(e){if(e.one||e.orig)return;if(isArm(e.name))e.m=exOf(e.name,e.i||'');var g=nextLoad(e.name,e.i||'');if(!g){if(e.m){var r0=rule(e.name,e.i||'',0);e.sets.forEach(function(s){s.w=0;s.r=r0.lo})}else e.sets.forEach(function(s){s.w=uFit(e.name,s.w)});e.guess=1;return}delete e.guess;e.sets.forEach(function(s,j){s.w=g.w;s.r=g.rs[Math.min(j,g.rs.length-1)]});e.wy=g.why;e.up=g.up!=null;if(e.up&&(S.st.indexOf('tired')>=0||hurt(e.name))){e.sets.forEach(function(s){s.w=g.up});e.wy='올릴 조건을 채웠지만 오늘 상태 때문에 유지';e.up=0}if(S.dl&&g.w){var dw=uFit(e.name,Math.floor((g.up||g.w)*.9/unit(e.name)+.01)*unit(e.name));e.sets.forEach(function(s){s.w=dw});e.wy='가벼운 순환이라 10% 낮춤';e.up=0}}
/* 입력 화면 */
var ML=['Squat','Bench Press','Deadlift','Weighted Pull-up','Weighted Chin-up','Weighted Dips'];
function supp(){var o={};ORDER.forEach(function(k){build0(k).ex.forEach(function(e){if(!e.one&&!VF[e.name]&&ML.indexOf(e.name)<0)o[e.name]=1})});Object.keys(S.rec||{}).forEach(function(k){if(ML.indexOf(k)<0)o[k]=1});return Object.keys(o).sort(function(a,b){return isArm(b)-isArm(a)})}
function kinds(n){var o=[];if(ML.indexOf(n)>=0){var u={};ORDER.forEach(function(k){sched()[k].forEach(function(e){if(e.x===n&&e.i&&!u[e.name+e.i]){u[e.name+e.i]=1;o.push([e.name,e.i])}})});if(!o.length)o=[[n,'H']];return o.sort(function(a,b){return IO[a[1]]-IO[b[1]]})}
 if(isArm(n)){var v={};ORDER.forEach(function(k){sched()[k].forEach(function(e){if(e.name===n)v[e.i]=1})});o=Object.keys(v).sort(function(a,b){return IO[a]-IO[b]}).map(function(i){return[n,i]})}return o.length?o:[[n,'']]}
function kT(k){return (k[1]?INT[k[1]]:'')}
function recS(n){var t=tm(n),a=kinds(n).map(function(k){var g=nextLoad(k[0],k[1]);return g?(kT(k)?kT(k)+' ':'')+kg(k[0],g.w):''}).filter(Boolean);return t&&a.length?a.join(', '):'입력하면 시작 무게를 계산합니다'}
function recOut(n){var t=tm(n);if(!t)return '<p class="fn">최근 기록만 적어도 계산합니다. 1회 최고 기록의 RPE를 모르면 10으로 두세요.</p>';
 return '<div class="box"><b>지금 실력</b> 1RM 약 '+(isW(n)?'+':'')+uR(n,t.v)+uN(n)+'<br><span style="color:var(--mute);font-weight:500">'+t.src+' 기준</span>'+(t.g&&t.g<.9?'<br><span style="color:var(--mute);font-weight:500">최근이 최고의 '+Math.round(t.g*100)+'%라 회복 구간입니다. 가볍게 느껴지면 두 칸씩 올라갑니다.</span>':'')+'</div>'+kinds(n).map(function(k){var g=nextLoad(k[0],k[1]);if(!g)return '';var r=rule(k[0],k[1],g.w);return '<div class="rc"><div class="rh"><span><b>'+(k[0]===n?kT(k)||'시작 무게':esc(k[0]))+'</b>'+(r.xm?'<small>'+xName(r.xm)+'</small>':'')+(k[0]!==n?'<small>'+kT(k)+'</small>':'')+'</span><b class="dp">'+kg(k[0],g.w)+(g.w?uN(k[0]):'')+' × '+r.lo+'~'+r.hi+(r.k>1?'초':'')+'</b></div><p>'+esc(condT(k[0],k[1],g.w))+'</p></div>'}).join('')+(isArm(n)?'<p class="fn">적은 기록은 Full ROM, Short ROM, Rep + Hold 무게에만 씁니다. 나머지 방식은 첫 세트에서 무게를 정합니다.</p>':'')}
function inp(n,t,f,v,l,mn,mx,st){return '<label>'+l+'<input type="number" inputmode="decimal" min="'+mn+'" max="'+mx+'" step="'+st+'" data-n="'+esc(n)+'" data-t="'+t+'" data-f="'+f+'" id="r-'+t+f+'" value="'+(v==null?'':v)+'"></label>'}
function recUI(n){var q=(S.rec||{})[n]||{},A=function(t,h){var v=q[t]||{};return '<div class="rt">'+h+'</div><div class="ri">'+inp(n,t,'w',v.w==null?v.w:uV(n,v.w),(isW(n)?'추가 무게':'무게')+' ('+uN(n)+')',0,1100,.25)+inp(n,t,'r',v.r,'횟수',1,30,1)+inp(n,t,'p',v.p,'RPE',5,10,.5)+'</div>'};
 return '<div class="fl" style="margin-top:0">단위<div style="width:130px">'+uSeg('ux',uN(n),n+' 단위')+'</div></div>'+A('b','최고 기록')+A('l','가장 최근')+'<div class="rt">증량 방식</div>'+pmSeg(n)+dropBox(n)+'<div id="rout">'+recOut(n)+'</div><button class="sb" data-a="rdt" aria-expanded="'+(U.rd===n)+'">'+(U.rd===n?'세부 조정 닫기':'세부 조정')+'</button>'+(U.rd!==n?'':kinds(n).filter(function(k){return k[1]!=='L'}).map(function(k){var r=rule(k[0],k[1],(nextLoad(k[0],k[1])||{}).w),a='data-t="'+esc(k[0]+'|'+k[1])+'"',ky=k[0]+'|'+k[1];return U.rx===ky?'<div class="rt">'+esc(k[0]===n?kT(k)||'증량 조건':k[0])+' 조건</div>'+[['hi','목표 횟수',r.hi+'회'],['rp','RPE 상한',r.rp],['st','한 칸',uF(k[0],r.st)]].map(function(z){return '<div class="fl">'+z[1]+'<div class="st">'+stp('rl',a+' data-f="'+z[0]+'"',z[2],z[1],U.fx.rl===z[0]?U.fx.dir:0)+'</div></div>'}).join('')+((S.rl||{})[ky]?'<button class="sb" data-a="rlx" '+a+'>자동 조건으로 되돌리기</button>':''):'<button class="sb" data-a="rlo" '+a+'>'+(k[0]===n?(kT(k)?kT(k)+' ':''):esc(k[0])+' ')+'증량 조건 바꾸기</button>'}).join(''))}
function vrec(){var row1=function(n,i){var on=U.rn2===n,q=(S.rec||{})[n]||{},t=tm(n),d=!!(q.l||q.my);return row({l:d&&!on?ck:i+1,k:'rc'+n,cls:on?'cur':d?'done':'',a:'rec',i:n,exp:on,t:n,s:(cust(n).length?'직접 설정':PM[pmOf(n)])+', '+recS(n),v:t?(isW(n)?'+':'')+uR(n,t.v):'',u:t?uN(n):'',x:on?recUI(n):'',xf:U.fx.rec})};
 return '<div class="box" style="margin-bottom:6px">최고 기록과 가장 최근 세트를 적으면 시작 무게와 증량 조건을 계산합니다. RPE가 애매하면 높은 쪽으로 적으세요. 오른쪽 숫자는 추정 1RM입니다.</div><div class="fl">체중<div class="st">'+stp('bw','data-i="bw"',uF('',S.bw||70),'체중',U.fx.bw)+'</div></div>'+sec('전체 증량 방식',Object.keys(S.pm||{}).length?'따로 고른 운동 '+Object.keys(S.pm).length+'개':'',[],seg('pg',[['rec','추천대로'],['safe','보수적'],['mid','적당히'],['fast','공격적']],S.pg||'rec','전체 증량 방식')+'<p class="fn" style="margin-top:8px">'+{rec:'팔씨름은 보수적, SBD는 적당히, 나머지는 공격적으로 올립니다.',safe:'두 번 연속 채워야 반 칸씩 올리고, 실패하면 바로 한 칸 내립니다.',mid:'모든 세트를 채우면 한 칸 올립니다.',fast:'첫 세트만 목표를 채워도 올립니다. 정체와 후퇴도 더 자주 옵니다.'}[S.pg||'rec']+(S.pg&&S.pg!=='rec'?' 팔씨름은 팔꿈치 보호를 위해 보수적으로 두고, 운동별로만 바꿀 수 있습니다.':'')+'</p>')+sec('주력 리프트','',ML.map(row1))+sec('보조와 팔씨름','최근 기록만 적어도 됩니다',supp().map(row1))}
function build0(key){var ab=planBuild(key);if(ab){ab.ex.forEach(load);return ab}
 var sc=sched()[key],P=S.pick,mains=[],arms=[],opts=[],own={A:'Squat',B:'Bench Press',C:'Deadlift',E:'Weighted Dips'}[key],all={};
 ORDER.forEach(function(k){sched()[k].forEach(function(e){all[e.x]=1})});
 sc.slice().sort(function(a,b){return IO[a.i]-IO[b.i]}).forEach(function(e){var low=S.specOrder.indexOf(e.sp)===2,n={H:5,V:4,L:3}[e.i]-(low&&e.i!=='L'?1:0);if(e.arm)arms.push(mk(e.name,true,{H:4,V:3,L:2}[e.i],{arm:true,track:e.t,sp:'arm',i:e.i,x:e.name}));else mains.push(mk(e.name,true,e.x==='원암'?4:n,{sp:e.sp,i:e.x==='원암'?'':e.i,x:e.x,one:e.x==='원암'}))});
 /* 고르지 않은 주력은 자기 세션에 유지 3세트 */
 if(own&&!all[own])mains.unshift(mk(own,true,3,{hold:true}));
 if(key==='D'&&!all['Weighted Pull-up']&&!all['Weighted Chin-up'])mains.push(mk('Weighted Chin-up',true,3,{hold:true}));
 var U0=Object.keys(SPEC.arm.tracks).filter(function(t){return P.arm.indexOf(t)<0}),ix=ORDER.indexOf(key);
 if(U0.length){var u=U0[(S.armTurn+ix)%U0.length],nm=armN(u);if(!arms.length)arms.push(mk(nm,true,3,{arm:true,track:u,keep1:1}));else if(arms.length<2)opts.push(mk(nm,false,2,{arm:true,track:u,hold:true}))}
 var nmz=mains.concat(arms).map(function(e){return e.name}),gen=GEN[key].filter(function(x){return nmz.indexOf(x)<0}).map(function(x){return mk(x,true,3,{g:true})}),go=GOPT[key].filter(function(x){return nmz.indexOf(x)<0}).map(function(x){return mk(x,false,3)});
 while(mains.length+gen.length+arms.length>6&&gen.length>1)opts.push(mk(gen.pop().name,false,3));
 var ex=mains.concat(gen,arms,opts,go);fill(ex);ex.forEach(load);return{key:key,name:sName(key),ex:ex,open:0,short:false}}
function wh(x,arm){var s=sched();return ORDER.filter(function(k){return s[k].some(function(e){return e.x===x})}).map(function(k){return k+' '+INT[s[k].filter(function(e){return e.x===x})[0].i]})}
/* ---------- 대체 운동 ---------- */
var TN={bar:'바벨',bench:'벤치',db:'덤벨',mach:'머신',cable:'케이블',pull:'풀업바',belt:'중량벨트',dip:'딥스대',body:'맨몸',wpull:'풀업바와 중량',wdip:'딥스대와 중량',pin:'로딩 핀'},TL=['bar','bench','db','mach','cable','pull','belt','dip','pin'];
var ST={busy:['사람 많음','케이블과 머신 보조 운동을 덤벨과 맨몸으로'],tired:['피곤함','보조와 팔씨름을 한 세트씩 줄이고, 메인은 무게를 올리지 않기'],elbow:['팔꿈치 불편','팔꿈치에 부담이 큰 운동 제외'],wrist:['손목 불편','손목에 부담이 큰 운동 제외'],shoulder:['어깨 불편','어깨에 부담이 큰 운동 제외'],back:['허리 불편','허리에 부담이 큰 운동 제외'],knee:['무릎 불편','무릎에 부담이 큰 운동 제외']};
var HURT={elbow:/Skull|Extension$|Pushdown|Curl|Close-grip|Dip|Chin-up|Hook|Top Roll|Side Pressure|Back Pressure|Pronation|원암|Static Hold|Hang$|Diamond/,wrist:/Wrist|Top Roll|Hook|Side Pressure|Pronation|Reverse Curl|Front Squat|Push-up|^Bench|Spoto|Feet-up|Close-grip Bench|Overhead Press|Towel|Static|Skull|Palm/,shoulder:/^Overhead|Shoulder Press|Dip|Incline|^Bench|Spoto|Feet-up|Fly|Pec Deck|Pike|Side Pressure|Internal|Pull-over|Decline|Palm/,back:/^Squat|Pause Squat|Front Squat|Deadlift|RDL|Barbell Row|^DB Row|Back Extension|Superman/,knee:/Squat|Leg Press|Leg Extension/};
var NB=/^(DB Bench|Bench|Spoto|Feet-up|Close-grip Bench|Incline (DB|Barbell)|Seated DB|Chest-supported|DB Pull-over|EZ-bar Skull|DB Skull)/;
function plc(){return S.places.filter(function(p){return p.id===S.pid})[0]||S.places[0]}
function okTool(t){var h=plc().t;if(!t||t==='body')return true;if(t==='wpull')return h.indexOf('pull')>=0&&h.indexOf('belt')>=0;if(t==='wdip')return h.indexOf('dip')>=0&&h.indexOf('belt')>=0;return h.indexOf(t)>=0}
function hurt(n){return S.st.some(function(k){return HURT[k]&&HURT[k].test(n)&&!(k==='elbow'&&/Leg|Back Ext/.test(n))})}
function okName(n){var t=toolOf(n);return okTool(t)&&(!NB.test(n)||plc().t.indexOf('bench')>=0)&&!hurt(n)}
var TOOL={'Squat':'bar','Pause Squat':'bar','Bench Press':'bar','Bench Press (Pause)':'bar','Spoto Press':'bar','Feet-up Bench Press':'bar','Deadlift':'bar','RDL':'bar','Weighted Pull-up':'wpull','Weighted Chin-up':'wpull','Weighted Dips':'wdip','Leg Extension':'mach','Hanging Leg Raise':'pull','Cable Crunch':'cable','Rope Pushdown':'cable','Overhead Cable Extension':'cable','Incline Barbell Press':'bar','Cable Fly Low-to-High':'cable','Seated DB Shoulder Press':'db','Lat Pulldown':'cable','Barbell Row':'bar','Hammer Curl':'db','Reverse Curl':'bar','Pull-over':'cable','Cable Top Roll':'cable','Cable Hook Pull':'cable','Cable Side Pressure':'cable','Cable Back Pressure':'cable','Wrist Curl + Finger Curl':'bar','Pronation / Supination':'cable','Static Hold (초)':'cable'};
/* [이름, 도구, 비슷한 점, 시작 무게 배율] 순서 = 추천 순서. 편측 운동과 새 장비는 넣지 않음 */
var SQ=[['Hack Squat','mach','무릎을 깊게 굽히는 같은 동작',.7],['Front Squat','bar','같은 랙, 앞쪽 허벅지 비중 증가',.65],['Leg Press','mach','허리 부담 없이 허벅지 자극',1.1],['Goblet Squat','db','덤벨 하나로 하는 스쿼트',.2],['Tempo Squat','body','5초 내려가기로 강도 보완',0]];
var BP=[['DB Bench Press','db','같은 가로 밀기, 무게는 한 손 기준',.34],['Machine Chest Press','mach','같은 가로 밀기, 혼자도 안전',.6],['Close-grip Bench Press','bar','같은 바벨, 삼두 비중 증가',.8],['DB Floor Press','db','벤치 없이 바닥에서 밀기, 한 손 기준',.3],['Tempo Push-up','body','3초 내려가기로 강도 보완',0]];
var HG=[['RDL','bar','같은 힌지, 더 가벼운 무게',.65],['DB RDL','db','같은 힌지, 무게는 한 손 기준',.2],['Back Extension','mach','허리와 햄스트링 유지',0],['Superman Hold','body','허리 버티기로 최소 유지',0]];
var ALT={'Squat':SQ,'Pause Squat':SQ,'Bench Press':BP,'Spoto Press':BP,'Feet-up Bench Press':BP,'Bench Press (Pause)':BP,'Deadlift':HG,
'RDL':[['DB RDL','db','같은 힌지, 무게는 한 손 기준',.3],['Lying Leg Curl','mach','햄스트링 직접 자극',.3],['Back Extension','mach','허리와 햄스트링 유지',0],['Superman Hold','body','허리 버티기로 최소 유지',0]],
'Weighted Pull-up':[['Weighted Chin-up','wpull','같은 세로 당기기, 이두 비중 증가',1],['Machine Pulldown','mach','같은 세로 당기기',0],['Lat Pulldown','cable','같은 세로 당기기',0],['Tempo Pull-up','pull','중량 없이 3초 내려가기',0],['DB Row','db','덤벨 두 개로 하는 등 당기기',0]],
'Weighted Chin-up':[['Weighted Pull-up','wpull','같은 세로 당기기, 등 비중 증가',.9],['Machine Pulldown','mach','같은 세로 당기기',0],['Lat Pulldown','cable','언더그립으로 하면 가장 비슷',0],['Tempo Chin-up','pull','중량 없이 3초 내려가기',0],['DB Row','db','덤벨 두 개로 하는 등 당기기',0]],
'Weighted Dips':[['Tempo Dips','dip','중량 없이 3초 내려가기',0],['Close-grip Bench Press','bar','가슴 아래와 삼두를 함께',0],['Machine Dip','mach','같은 내리밀기',0],['DB Bench Press','db','가슴과 삼두, 무게는 한 손 기준',0],['Diamond Push-up','body','삼두 비중이 큰 밀기',0]],
'Leg Extension':[['Leg Press','mach','발을 낮게 두면 앞쪽 허벅지 위주',1.5],['Goblet Squat','db','앞쪽 허벅지 위주',.4],['Front Squat','bar','앞쪽 허벅지 위주',.7],['Tempo Squat','body','5초 내려가기',0]],
'Hanging Leg Raise':[['Cable Crunch','cable','같은 복근, 무게 조절 가능',0],['Machine Crunch','mach','같은 복근, 무게 조절 가능',0],['Lying Leg Raise','body','누워서 하는 같은 동작',0]],
'Cable Crunch':[['Machine Crunch','mach','같은 말아 올리기',.8],['Hanging Leg Raise','pull','아랫배 비중 증가',0],['Reverse Crunch','body','누워서 하는 말아 올리기',0]],
'Rope Pushdown':[['EZ-bar Skull Crusher','bar','같은 팔꿈치 펴기',.8],['DB Skull Crusher','db','같은 팔꿈치 펴기, 한 손 기준',.3],['Machine Dip','mach','삼두 위주 내리밀기',1],['Diamond Push-up','body','삼두 비중이 큰 밀기',0]],
'Overhead Cable Extension':[['Overhead DB Extension','db','팔을 머리 위로 둔 같은 자세',.7],['EZ-bar Overhead Extension','bar','팔을 머리 위로 둔 같은 자세',.8],['Machine Triceps Extension','mach','같은 팔꿈치 펴기',.8],['Pike Push-up','body','팔을 머리 위로 두고 밀기',0]],
'Incline Barbell Press':[['Incline DB Press','db','같은 각도, 무게는 한 손 기준',.34],['Incline Machine Press','mach','같은 각도의 밀기',.6],['Decline Push-up','body','발을 올려 윗가슴 위주',0]],
'Cable Fly Low-to-High':[['Incline DB Fly','db','윗가슴 모으기, 한 손 기준',.6],['Pec Deck','mach','같은 가슴 모으기',1.5],['Decline Push-up','body','발을 올려 윗가슴 위주',0]],
'Seated DB Shoulder Press':[['Machine Shoulder Press','mach','같은 머리 위 밀기',1.3],['Overhead Press','bar','같은 머리 위 밀기',1.4],['Pike Push-up','body','머리 위 밀기에 가까운 맨몸 동작',0]],
'Lat Pulldown':[['Machine Pulldown','mach','거의 같은 동작',.8],['Pull-up','pull','같은 세로 당기기',0],['Barbell Row','bar','등 전체, 당기는 방향은 다름',.8],['DB Pull-over','db','광배를 길게 늘리는 동작',.3]],
'Barbell Row':[['Chest-supported DB Row','db','같은 가로 당기기, 한 손 기준',.3],['Machine Row','mach','같은 가로 당기기',.7],['Seated Cable Row','cable','같은 가로 당기기',.7],['Pull-up','pull','등 전체, 당기는 방향은 다름',0]],
'Hammer Curl':[['Rope Hammer Curl','cable','같은 그립, 두 손 합친 무게',1.2],['Reverse Curl','bar','팔뚝과 상완근 위주',1.2],['Preacher Curl Machine','mach','팔 굽히기, 그립은 다름',1.2],['Close-grip Chin-up','pull','이두 비중이 큰 당기기',0]],
'Reverse Curl':[['Cable Reverse Curl','cable','같은 그립, 같은 동작',.8],['DB Reverse Curl','db','같은 동작, 한 손 기준',.3],['Dead Hang','pull','팔뚝과 악력 유지',0]],
'Pull-over':[['DB Pull-over','db','같은 호를 그리는 동작',.8],['Machine Pull-over','mach','같은 호를 그리는 동작',1.2],['Tempo Pull-up','pull','광배 자극 유지',0]]};
var AX={'톱롤':[['Reverse Wrist Curl','bar','손등 쪽 팔뚝 강화',0],['Towel Hang','pull','손가락과 악력 버티기',0]],'훅':[['Barbell Wrist Curl','bar','손목 말아 쥐는 힘',0],['Chin-up Hold','pull','팔 굽힌 각도로 버티기',0]],'사이드 프레셔':[['Palm Press Hold','body','손바닥을 맞대고 밀어 버티기',0]],'백 프레셔':[['Chin-up Hold','pull','당긴 자세로 버티기',0]],'리스트·핑거':[['Dead Hang','pull','손가락 버티기',0]],'회내·회외':[['Reverse Curl','bar','팔뚝 바깥쪽 강화',0],['Towel Hang','pull','팔뚝과 악력 유지',0]],'스타트·지구력':[['Chin-up Hold','pull','같은 각도로 버티기',0]]};
Object.keys(ATL).forEach(function(t){ATL[t].forEach(function(v){TOOL[v[2]]=v[0];ALT[v[2]]=ATL[t].filter(function(q){return q!==v}).map(function(q){return[q[2],q[0],q[3],0]}).concat(AX[t])})});
/* 목록에 없는 운동은 동작 계열로 비슷한 운동을 찾는다 */
var FM=[
[/원암/,[['Weighted Chin-up','wpull','같은 턱걸이, 두 팔로 무겁게',0],['Tempo Chin-up','pull','중량 없이 3초 내려가기',0],['Lat Pulldown','cable','언더그립으로 하면 가장 비슷',0],['Machine Pulldown','mach','같은 세로 당기기',0]]],
[/Rear Delt|Reverse (Pec|Fly|Cable Fly)|Face Pull/i,[['Reverse Pec Deck','mach','같은 후면 어깨 벌리기',0],['Face Pull','cable','후면 어깨와 등 상부',0],['Rear Delt DB Fly','db','엎드려 벌리기, 한 손 기준',0],['Prone Y Raise','body','엎드려 팔을 Y자로 들기',0]]],
[/Lateral Raise|Upright/i,[['DB Lateral Raise','db','같은 옆으로 들기, 한 손 기준',0],['Machine Lateral Raise','mach','같은 옆으로 들기',0],['Machine Shoulder Press','mach','어깨 전체 밀기',0]]],
[/Crunch|Leg Raise|Knee Raise|Plank|Rollout|Sit-?up/i,[['Cable Crunch','cable','같은 복근, 무게 조절 가능',0],['Machine Crunch','mach','같은 복근, 무게 조절 가능',0],['Reverse Crunch','body','누워서 하는 말아 올리기',0],['Plank','body','버티기로 하는 복근',0]]],
[/Leg Curl/i,[['Lying Leg Curl','mach','같은 햄스트링 말기',0],['Seated Leg Curl','mach','같은 햄스트링 말기',0],['RDL','bar','햄스트링을 길게 늘리는 동작',0],['DB RDL','db','햄스트링, 무게는 한 손 기준',0]]],
[/Squat|Leg Press/i,SQ.concat([['Leg Extension','mach','앞쪽 허벅지만 따로',0]])],
[/Deadlift|RDL|Good Morning|Back Extension|Superman/i,HG],
[/Pushdown|Tricep|Skull|Overhead .*Extension|Kickback/i,[['Rope Pushdown','cable','같은 팔꿈치 펴기',0],['Overhead Cable Extension','cable','삼두를 길게 늘리는 동작',0],['EZ-bar Skull Crusher','bar','같은 팔꿈치 펴기',0],['Overhead DB Extension','db','삼두를 길게 늘리는 동작',0],['Machine Triceps Extension','mach','같은 팔꿈치 펴기',0],['Diamond Push-up','body','삼두 비중이 큰 밀기',0]]],
[/Reverse Curl/i,[['Cable Reverse Curl','cable','같은 그립, 같은 동작',0],['DB Reverse Curl','db','같은 동작, 한 손 기준',0],['Hammer Curl','db','팔뚝과 상완근 위주',0]]],
[/Curl/i,[['EZ-bar Curl','bar','같은 팔 굽히기',0],['DB Curl','db','같은 팔 굽히기, 한 손 기준',0],['Cable Curl','cable','같은 팔 굽히기, 장력 일정',0],['Preacher Curl Machine','mach','팔꿈치를 고정한 팔 굽히기',0],['Hammer Curl','db','상완근과 팔뚝 비중 증가',0],['Close-grip Chin-up','pull','이두 비중이 큰 당기기',0]]],
[/Pull-?over/i,[['DB Pull-over','db','같은 호를 그리는 동작',0],['Machine Pull-over','mach','같은 호를 그리는 동작',0],['Lat Pulldown','cable','광배 위주 세로 당기기',0]]],
[/Row/i,[['Seated Cable Row','cable','같은 가로 당기기',0],['Chest-supported DB Row','db','같은 가로 당기기, 한 손 기준',0],['Machine Row','mach','같은 가로 당기기',0],['Barbell Row','bar','같은 가로 당기기, 허리도 사용',0],['Pull-up','pull','등 전체, 당기는 방향은 다름',0]]],
[/Pull-?down|Pull-?up|Chin-?up/i,[['Lat Pulldown','cable','같은 세로 당기기',0],['Machine Pulldown','mach','같은 세로 당기기',0],['Pull-up','pull','같은 세로 당기기',0],['Seated Cable Row','cable','등 전체, 당기는 방향은 다름',0]]],
[/Incline.*Fly|Fly|Pec Deck|Crossover/i,[['Pec Deck','mach','같은 가슴 모으기',0],['Cable Fly Low-to-High','cable','윗가슴 모으기',0],['Incline DB Fly','db','윗가슴 모으기, 한 손 기준',0],['Tempo Push-up','body','3초 내려가기',0]]],
[/Incline/i,[['Incline DB Press','db','같은 각도, 한 손 기준',0],['Incline Barbell Press','bar','같은 각도의 밀기',0],['Incline Machine Press','mach','같은 각도의 밀기',0],['Cable Fly Low-to-High','cable','윗가슴 모으기',0],['Decline Push-up','body','발을 올려 윗가슴 위주',0]]],
[/Shoulder|Overhead Press|Military|Pike/i,[['Seated DB Shoulder Press','db','같은 머리 위 밀기, 한 손 기준',0],['Machine Shoulder Press','mach','같은 머리 위 밀기',0],['Overhead Press','bar','같은 머리 위 밀기',0],['Pike Push-up','body','머리 위 밀기에 가까운 동작',0]]],
[/Dip/i,[['Machine Dip','mach','같은 내리밀기',0],['Tempo Dips','dip','중량 없이 3초 내려가기',0],['Close-grip Bench Press','bar','가슴 아래와 삼두를 함께',0],['Diamond Push-up','body','삼두 비중이 큰 밀기',0]]],
[/Press|Bench|Push-?up/i,BP]];
function nk(n){return n.toLowerCase().replace(/dumbbell/g,'db').replace(/barbell bench/,'bench').replace(/[-\s]+/g,' ').trim()}
Object.keys(ALT).forEach(function(k){ALT[k].forEach(function(a){if(!TOOL[a[0]])TOOL[a[0]]=a[1]})});
var TK={},AK={};Object.keys(TOOL).forEach(function(n){TK[nk(n)]=TOOL[n]});Object.keys(ALT).forEach(function(n){AK[nk(n)]=n});
FM.forEach(function(f){f[1].forEach(function(a){if(!TOOL[a[0]]){TOOL[a[0]]=a[1];TK[nk(a[0])]=a[1]}})});
/* 이름으로 도구 짐작: 직접 적은 운동 이름도 장소 조건을 따르게 */
function toolOf(n){if(/^원암/.test(n))return 'pull';return TOOL[n]||TK[nk(n)]||(/Machine|Leg Press|Hack|Pec Deck|Leg Curl|Leg Extension/i.test(n)?'mach':/Cable|Pulldown|Pushdown|Face Pull|Rope/i.test(n)?'cable':/\bDB\b|Dumbbell|Hammer|Goblet/i.test(n)?'db':/Push-?up|Plank|Sit-?up|^(Reverse |Bicycle )?Crunch/i.test(n)?'body':/Pull-?up|Chin-?up|Hang/i.test(n)?'pull':/\bDips?\b/i.test(n)?'dip':/Barbell|EZ|Bench Press|Squat|Deadlift|Row|Overhead Press/i.test(n)?'bar':undefined)}
function altAll(o){var seen={},f=isArm(o)?null:FM.filter(function(q){return q[0].test(o)})[0];seen[nk(o)]=1;return (U.ext[o]||[]).concat(ALT[AK[nk(o)]]||[],f?f[1]:[]).filter(function(a){var k=nk(a[0]);if(seen[k])return false;return seen[k]=1})}
function alts(e,why,used){var o=e.orig||e.name,l=altAll(o).filter(function(a){return a[0]!==e.name&&okName(a[0])&&used.indexOf(a[0])<0});
 if(why==='tool')l=l.filter(function(a){return a[1]!==toolOf(o)});return l.slice(0,6)}
function setTo(e,a,o,ow){e.orig=o;e.name=a[0];delete e.i;delete e.m;e.sim=a[2];e.one=false;var h=last(a[0]),w=uFit(a[0],h?h.sets[0][0]:Math.floor((ow||0)*(a[3]||0)/2.5)*2.5),r=h?h.sets[0][1]:(e.sets[0]?Math.max(8,e.sets[0].r):10);e.est=!h;if(a[1]==='db'&&plc().mx)w=Math.min(w,plc().mx);
 e.sets=e.sets.map(function(){return{w:w,r:r,d:false}});return e}
var CHK={'Squat':'A','Bench Press':'B','Deadlift':'C','Weighted Pull-up':'D','Weighted Chin-up':'D','Weighted Dips':'E'};
function adapt(ex){var out=[],drop=[],used=ex.map(function(e){return e.name}),busy=S.st.indexOf('busy')>=0;
 ex.forEach(function(e){if(e.sets.some(function(x){return x.d})){if(!okName(e.name))e.sets=e.sets.filter(function(x){return x.d});out.push(e);return}var o=e.orig||e.name,ow=e.sets[0].w,p=S.pref[o];e.k=e.k||e.name;
  if(p&&e.name!==p&&okName(p)&&used.indexOf(p)<0){var a=altAll(o).concat([[p,toolOf(p),'계속 쓰기로 한 운동',0]]).filter(function(x){return x[0]===p})[0];setTo(e,a,o,ow);used.push(p)}
  if(!okName(e.name)){var c=alts(e,'',used);if(!c.length){drop.push(e.name);return}setTo(e,c[0],o,ow);used.push(c[0][0])}
  else if(busy&&!p&&!isMain(e)&&/cable|mach/.test(toolOf(e.name))){var f=alts(e,'',used).filter(function(x){return /db|body|pull/.test(x[1])});if(f.length){setTo(e,f[0],o,ow);used.push(f[0][0])}}
  if(toolOf(e.name)==='db'&&plc().mx)e.sets.forEach(function(x){x.w=Math.min(x.w,plc().mx)});
  out.push(e)});return{ex:out,drop:drop}}
/* 운동 순서: 가장 무거운 리프트의 부위부터 묶고, 팔씨름, 마무리(팔·후면 어깨·코어) 순 */
var AR={leg:'하체',pull:'당기기',push:'밀기',arm:'팔씨름',fin:'마무리'};
function area(e){var n=e.orig||e.name;if(e.arm||isArm(n))return 'arm';
 if(/Squat|Leg (Extension|Press|Curl)|Deadlift|RDL|Back Extension|Superman|Good Morning/i.test(n))return 'leg';
 if(/Crunch|Raise|Plank|Rollout|Curl|Pushdown|Triceps|Skull|Kickback|(Cable|DB|Dumbbell|Bar) Extension|Face Pull|Rear Delt|Reverse (Pec|Fly)|Shrug/i.test(n))return 'fin';
 if(/Row|Pull-?up|Chin-?up|Pull-?down|Pull-?over|원암/i.test(n))return 'pull';
 return /Press|Bench|Dip|Push-?up|Fly|Pec Deck/i.test(n)?'push':'fin'}
function oRank(e){var n=e.orig||e.name,a=area(e);if(e.sets.some&&e.sets.some(function(x){return x.ch}))return -1;
 if(e.i)return IO[e.i];if(/^원암/.test(n))return .5;
 if(a==='fin')return /Crunch|Leg Raise|Plank|Rollout/i.test(n)?5:/Face Pull|Rear Delt|Reverse|Raise|Shrug/i.test(n)&&!/Curl/.test(n)?4:3;
 return (/^(Squat|Pause Squat|Bench Press|Spoto|Feet-up|Deadlift|Weighted)/.test(n)?2.5:/Extension|Leg Curl|Fly|Pec Deck|Pull-?over/i.test(n)?4:3)+(e.hold||e.tag==='유지'?.3:0)}
/* 바벨 하체(스쿼트, 데드리프트, RDL): 등과 악력이 지치기 전에 한다 */
function legBar(e){var n=e.orig||e.name;return area(e)==='leg'&&(/^(Squat|Pause Squat|Deadlift|RDL)/.test(n)||toolOf(n)==='bar')}
/* 부위로 묶되, 그날 첫 부위가 하체가 아니면 바벨 하체를 첫 부위의 주력 바로 뒤로 올린다. 강도가 같거나 첫 부위에 주력이 없으면 하체가 맨 앞 */
function order(ex){var o=order0(ex),L=o.filter(legBar);if(!L.length||area(o[0])==='leg')return o;
 var a0=area(o[0]);if(a0==='arm'||a0==='fin')return L.concat(o.filter(function(e){return L.indexOf(e)<0}));
 var rest=o.filter(function(e){return L.indexOf(e)<0}),top=oRank(L[0])<=oRank(rest[0]),n=0;if(!top)while(n<1&&n<rest.length&&area(rest[n])===a0&&oRank(rest[n])<2.5)n++;
 return rest.slice(0,n).concat(L,rest.slice(n))}
function order0(ex){var m={};ex.forEach(function(e){var a=area(e);m[a]=Math.min(m[a]==null?9:m[a],oRank(e))});m.arm=20;m.fin=30;var ks=Object.keys(m);
 return ex.map(function(e,i){return{e:e,i:i,a:area(e),r:oRank(e)}}).sort(function(x,y){return m[x.a]-m[y.a]||ks.indexOf(x.a)-ks.indexOf(y.a)||x.r-y.r||x.i-y.i}).map(function(x){return x.e})}
/* 이 리프트가 들어 있는 세션(무겁게 하는 날 우선). 없으면 기본 자리 */
function planHas(x){return ORDER.filter(function(k){var a=S.useRt&&S.rt&&S.rt.plan&&S.rt.plan[k];return a?a.some(function(q){return q.name===x}):sched()[k].some(function(q){return q.name===x})})}
function chkOf(x){var K=planHas(x);return K.filter(function(k){var a=S.useRt&&S.rt&&S.rt.plan&&S.rt.plan[k]||sched()[k];return a.some(function(q){return q.name===x&&q.i==='H'})})[0]||K[0]||CHK[x]}
/* 시간에 맞춰 줄이기 전에: 목표 리프트는 빠지지 않게, 팔씨름은 무거운 날 외에 세트를 줄이고, 워밍업 시간을 넣는다 */
function prep(b,key){b.ex.forEach(function(e){if(e.arm&&!e.hold&&e.i!=='H'){var c=e.i==='L'?2:3;if(e.n>c)setN(e,c)}});
 S.goals.forEach(function(g){if(g.at>=g.to-.001||chkOf(g.ex)!==key)return;var e=b.ex.filter(function(q){return q.name===g.ex})[0];if(!e){e=mk(g.ex,true,3,{i:'V',x:g.ex,k:g.ex,sets:[0,0,0].map(function(){return{w:0,r:6,d:false}})});b.ex.push(e);load(e)}
  e.keep=1;if(e.hold||!e.req||!e.i){e.req=true;e.hold=false;if(!e.i)e.i='V';while(e.sets.length<3)e.sets.push(Object.assign({},e.sets[0]));e.n=e.sets.length;load(e)}});
 /* SBD는 목표가 없어도 한 순환에 한 번은 남긴다. 루틴에서 직접 뺀 운동은 되살리지 않는다 */
 ['Squat','Bench Press','Deadlift'].forEach(function(x){if(chkOf(x)!==key)return;var e=b.ex.filter(function(q){return q.name===x})[0];if(!e)return;e.keep=1;if(e.hold||!e.req){e.req=true;e.hold=false;if(!e.i)e.i='V';load(e)}});
 var seen={};order(b.ex).forEach(function(e){var a=area(e),t=toolOf(e.name),f=!seen[a];e.wu=e.one||e.hold||/^Feet-up/.test(e.name)&&b.ex.some(function(q){return q.i==='S'})?0:a==='arm'?(f?1:0):t==='bar'?(f&&/^(Squat|Pause Squat|Bench Press|Deadlift)/.test(e.name)?4:a==='fin'?0:1):t==='wpull'||t==='wdip'?(f?2:1):0;seen[a]=1});return b}
/* 워밍업 세트: 오늘 무게에서 계산. 기록에는 남기지 않는다 */
function warm(e,w){if(!e.wu||!w)return [];var n=e.name,lb=uN(n)==='lb',W=uV(n,w),bar=lb?45:20,st=isArm(n)?(lb?2.5:1.25):isW(n)?(lb?5:2.5):lb?10:5,R=function(p){return Math.round(W*p/st)*st},o=[],p=e.wu>3?[[.5,5],[.7,3],[.85,1]]:e.wu===2?[[.6,3]]:isArm(n)?[[.5,12]]:[[.7,3]],lo=0;
 if(e.wu>3){o.push(['빈 바',8]);lo=bar}else if(e.wu===2)o.push(['맨몸',5]);
 p.forEach(function(q){var v=R(q[0]);if(v>lo&&v<W*.95&&(toolOf(n)!=='bar'||isArm(n)||v>=bar)){o.push([(isW(n)?'+':'')+v,q[1]]);lo=v}});return o}
function build(key){var b0=prep(build0(key),key),was=b0.ex.filter(function(e){return e.i&&!b0.rt}).map(function(e){return e.name}),b=fitTime(b0);b.lost=was.filter(function(n){return !b.ex.some(function(e){return e.name===n})});b.ex.forEach(function(e){if(!e.i&&!e.m){var h=last(e.name);if(h)e.sets.forEach(function(x,j){x.r=(h.sets[j]||h.sets[h.sets.length-1])[1]})}});
 var r=adapt(b.ex),c=S.chal;b.ex=r.ex;b.drop=r.drop;if(S.dl)b.ex.forEach(function(e){var k=Math.max(2,Math.ceil(e.sets.length*.6));e.sets=e.sets.slice(0,k)});else if(S.st.indexOf('tired')>=0)b.ex.forEach(function(e){if(e.sets.length>2&&!e.one&&!e.keep&&(e.arm||!e.i))e.sets.pop()});
 b.ex.forEach(function(e){e.n=e.sets.length});b.est=totalEst(b.ex);b.nsw=b.ex.filter(function(e){return e.orig}).length;
 if(c&&!S.dl&&chkOf(c.ex)===key&&okName(c.ex)&&S.st.indexOf('tired')<0){var t=b.ex.filter(function(e){return e.name===c.ex})[0];if(!t){t={name:c.ex,k:c.ex,req:true,n:0,sets:[]};b.ex.unshift(t)}t.sets.unshift({w:c.w,r:1,d:false,ch:1});t.n=t.sets.length;b.ch=1;b.est+=4}
 b.ex=order(b.ex);return oneSet(b)}
/* ---------- 공통 양식 ---------- */
var ck='<svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10.5l4 4 8-9"/></svg>',
 plus='<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M8 2v12M2 8h12"/></svg>',
 upi='<svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 16V4M5 9l5-5 5 5"/></svg>',
 xi='<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 4l10 10M14 4L4 14"/></svg>';
var star='<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2l3 6.300 6.900.9-5 4.800 1.200 6.800L12 17.500 5.900 20.800l1.200-6.800-5-4.800 6.900-.9z"/></svg>';
function hd(t,m,back){return '<div class="hd">'+(back?'<button class="bk" data-a="back" aria-label="뒤로"><svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4l-7 7 7 7"/></svg></button>':'')+'<h1>'+t+'</h1><div class="meta">'+(m||'')+'</div>'}
function stp(a,at,txt,lab,dir){return '<div><button data-a="'+a+'" '+at+' data-d="-1" aria-label="'+lab+' 줄이기">−</button><b><span class="'+(dir?dir>0?'ru':'rd':'')+'">'+txt+'</span></b><button data-a="'+a+'" '+at+' data-d="1" aria-label="'+lab+' 늘리기">+</button></div>'}
function row(o){var at=o.a?' data-a="'+o.a+'" data-i="'+esc(o.i)+'"'+(o.exp!=null?' aria-expanded="'+o.exp+'"':''):'',
 L='<span class="m'+(o.l===plus?' plus':'')+'">'+o.l+'</span><span class="t"><b>'+esc(o.t)+'</b>'+(o.s?'<span class="'+(o.sc||'')+'">'+esc(o.s)+'</span>':'')+(o.q!=null?'<span class="qb"><u style="width:'+o.q+'%"></u></span>':'')+'</span>',tag=o.a?'button':'div',
 R=o.btns?'<div class="r"><'+tag+' class="rb"'+at+'>'+L+'</'+tag+'><span class="vs">'+o.btns+'</span></div>':'<'+tag+' class="r"'+at+'>'+L+'<span class="v">'+(o.v==null?'':o.v)+(o.u?'<small>'+o.u+'</small>':'')+'</span></'+tag+'>';
 return '<div class="it '+(o.cls||'')+'" data-k="'+esc(o.k||o.t)+'">'+R+(o.x?'<div class="x '+(o.xf?'fopen':'')+'">'+o.x+'</div>':'')+'</div>'}
function sec(t,m,rows,mid){return '<section>'+(t?'<div class="sh">'+t+'<i>'+(m||'')+'</i></div>':'')+(mid||'')+'<div>'+rows.join('')+'</div></section>'}
function seg(a,opts,cur,lab){return '<div class="seg" role="group" aria-label="'+lab+'">'+opts.map(function(o){return '<button data-a="'+a+'" data-i="'+o[0]+'" aria-pressed="'+(String(o[0])===String(cur))+'">'+(String(o[0])===String(cur)?'<i class="th"></i>':'')+'<span>'+o[1]+'</span></button>'}).join('')+'</div>'}
function nav(k){return '<nav>'+[['home','홈','<path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z"/>'],['spec','특화','<path d="M12 3l2.7 5.6 6.1.8-4.500 4.200 1.100 6L12 16.700 6.600 19.600l1.100-6L3.200 9.400l6.100-.8z"/>'],['coach','코치','<path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-8l-4 4v-4H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/>'],['goal','목표','<path d="M6 21V4M6 5h12l-3 4 3 4H6"/>'],['log','기록','<path d="M5 20v-8M12 20V4M19 20v-11"/>']].map(function(n){return '<button data-a="tab" data-i="'+n[0]+'"'+(n[0]===k?' aria-current="page"'+(U.nv===k?' class="nv"':''):'')+'><svg viewBox="0 0 24 24" aria-hidden="true">'+n[2]+'</svg>'+n[1]+'</button>'}).join('')+'</nav>'}
function btn(a,t,dis){return '<div class="ft"><button class="btn" data-a="'+a+'"'+(dis?' disabled':'')+'>'+t+'</button></div>'}
function isBody(n){return !!(S.bwx||{})[n]||/^Weighted|^원암|Back Extension|Superman/.test(n)||/^(body|pull|dip)$/.test(toolOf(n)||'')}
/* 무게 단위: 저장은 항상 kg, 보이고 입력하는 값만 운동별 단위로 바꾼다 */
var LBS=2.2046226;
function uN(n){return n&&(S.ux||{})[n]||S.un||'kg'}
function uV(n,w){if(uN(n)==='lb')return Math.round(w*LBS*2)/2;var q=Math.round(w*4)/4;return Math.abs(q-w)<.006?q:Math.round(w*10)/10}
function uK(n,v){return Math.round((uN(n)==='lb'?v/LBS:v)*1e4)/1e4}
function uF(n,w){return uV(n,w)+uN(n)}
function uR(n,w){return Math.round(w*(uN(n)==='lb'?LBS:1))}
/* 그 단위에서 딱 떨어지지 않는 무게(다른 단위로 적은 기록)는 가장 가까운 칸으로 */
function uFit(n,w){if(!w)return 0;if(uN(n)==='lb'?Math.abs(w*LBS*2-Math.round(w*LBS*2))<.06:Math.abs(w*4-Math.round(w*4))<.03)return uK(n,uV(n,w));var u=unit(n);return uK(n,uV(n,Math.max(1,Math.round(w/u))*u))}
/* 한 칸 올리고 내리기: 칸에 안 맞는 값이면 먼저 칸에 맞춘다 */
function uStep(n,w,st,d){var g=uN(n)==='lb'?2.5/LBS:/^(DB|Hammer|Seated DB|Incline (DB|Dumbbell)|Dumbbell)/.test(n||'')?1:1.25,on=Math.abs(w/g-Math.round(w/g))<.008,v=on?w+st*d:(d>0?Math.ceil(w/st-.01):Math.floor(w/st+.01))*st;return Math.max(0,uK(n,uV(n,v)))}
function uSeg(a,cur,lab){return seg(a,[['kg','kg'],['lb','lb']],cur,lab)}
function kg(e,w){return w?((/^Weighted|^원암/.test(e)?'+':'')+uV(e,w)):isBody(e)?'맨몸':'미정'}
/* 기록이 없어 첫 세트에서 무게를 정해야 하는 운동 */
function noW(e){return !e.one&&!isBody(e.name)&&e.sets.some(function(x){return !x.d&&!x.w})}
function fwUI(e,i,q){var r=rule(e.name,e.i||'',0);return '<div class="ri" style="grid-template-columns:1fr 1fr;margin-top:8px"><label>첫 세트 무게 ('+uN(e.name)+')<input type="number" inputmode="decimal" id="fw" min="0" max="1100" step=".5" data-x="'+i+'" value="'+(q.w?uV(e.name,q.w):'')+'"></label><div style="font-size:12px;font-weight:600;color:var(--mute)">'+(e.m==='iso'?'버티는 시간':'횟수')+'<div class="st" style="display:block;margin:3px 0 0">'+stp('adj','data-i="'+i+'" data-f="r"',q.r+uOf(e.m),e.m==='iso'?'버티는 시간':'횟수',U.fx.adj==='r'?U.fx.dir:0)+'</div></div></div><p class="fn">기록이 없는 운동입니다. '+(e.m==='iso'?r.lo+'~'+r.hi+'초를 버티고 5초쯤 더 버틸 수 있을':e.m==='exp'?r.lo+'~'+r.hi+'회 내내 속도가 떨어지지 않을':(e.orig?q.r+'회':r.lo+'~'+r.hi+'회')+'를 하고 2회쯤 더 할 수 있을')+' 무게로 시작하세요. 적은 무게는 남은 세트에도 들어갑니다.</p>'+(isArm(e.name)?'':'<button class="sb" data-a="bwx" data-i="'+i+'">무게 없이 맨몸으로 하기</button>')}
function day(ts){var d=new Date(ts);return (d.getMonth()+1)+'월 '+d.getDate()+'일'}
var WD=['일','월','화','수','목','금','토'];
function nextKey(){if(S.sess)return S.sess.key;return ORDER.filter(function(k){return S.cyc.indexOf(k)<0})[0]||'A'}
/* 특화 레벨: 기록한 세트 40개마다 1 */
function specOf(n){if(isArm(n))return 'arm';if(/^Weighted|^원암/.test(n))return 'street';if(/^(Squat|Pause Squat|Bench Press|Spoto|Feet-up|Deadlift|RDL)/.test(n))return 'sbd';return null}
function nset(k){return S.logs.reduce(function(a,l){return a+(specOf(l.o||l.ex)===k?l.sets.length:0)},0)}
function lv(k){var n=nset(k);return{l:Math.floor(n/40)+1,p:n%40/40*100,left:40-n%40}}
/* ---------- 화면 ---------- */
var V={};
/* 쉬어도 순서는 그대로: 마지막으로 한 세션과 쉰 날을 문장으로 알린다 */
function rXY(t){t=t*Math.PI/180;return[+(50+50*Math.sin(t)).toFixed(2),+(50-50*Math.cos(t)).toFixed(2)]}
/* 다음 세션이 바뀌면 고리를 돌려 맨 위로 데려온다 */
function spin(){var k=nextKey(),p=U.lk;U.lk=k;if(!p||p===k||quiet())return;var f=((ORDER.indexOf(k)-ORDER.indexOf(p)+5)%5)*72,E=[].slice.call(app.querySelectorAll('.ring [data-t]')),t0=0;
 function go1(t){t0=t0||t;var q=Math.min(1,(t-t0)/650),e=1-Math.pow(1-q,3);E.forEach(function(x){var a=rXY(+x.dataset.t+f*(1-e));x.style.left=a[0]+'%';x.style.top=a[1]+'%'});if(q<1&&E[0].isConnected)requestAnimationFrame(go1)}
 requestAnimationFrame(go1)}
function dStr(d){return new Date(d).toDateString()}
function dAgo(ts){var a=new Date(ts),b=new Date();a.setHours(0,0,0,0);b.setHours(0,0,0,0);return Math.round((b-a)/864e5)}
function isRest(){var d=dStr(Date.now());return (S.rs||[]).indexOf(d)>=0&&!S.sess&&!S.logs.some(function(l){return l.k&&dStr(l.ts)===d})}
function flow(k){var l=S.logs.filter(function(x){return x.k}).pop(),g=l?dAgo(l.ts):0;
 if(S.sess)return k+' 세션을 하던 중입니다.';
 if(isRest())return '오늘은 쉬는 날입니다. '+k+'는 그대로 기다립니다.';
 if(!l)return '하고 싶은 날에 하나씩. 쉬어도 순서는 그대로입니다.';
 if(g<=0)return '오늘 '+l.k+'를 끝냈습니다. 다음은 '+k+', 하고 싶은 날에 하세요.';
 if(g===1)return '어제 '+l.k+'를 했습니다. 오늘은 '+k+'부터 이어서 합니다.';
 return (g-1)+'일 쉬었습니다. '+k+'부터 이어서 합니다.'}
V.home=function(){var k=nextKey(),b=S.sess||build(k),now=new Date(),wk='',i;
 for(i=6;i>=0;i--){var d=new Date(now);d.setDate(d.getDate()-i);var ds=dStr(d),hit=S.logs.filter(function(l){return l.k&&dStr(l.ts)===ds}),c,t;if(hit.length){c='w';t=hit[hit.length-1].k}else if(!i&&!isRest()){c='n';t=k}else{c='q';t=S.logs.length&&+d>=S.logs[0].ts||!i?'쉼':'·'}wk+='<div>'+(i?WD[d.getDay()]:'오늘')+'<i class="'+c+'">'+t+'</i></div>'}
 var cur=ORDER.indexOf(k),sg='',ns='';
 ORDER.forEach(function(q,n){var o=(n-cur+5)%5,dn=S.cyc.indexOf(q)>=0,c=o?dn?'d':'u':'c',a=rXY(o*72),z=rXY(o*72+72),m=rXY(o*72+(o?36:41)),sty='" style="left:'+a[0]+'%;top:'+a[1]+'%"';
  sg+='<path vector-effect="non-scaling-stroke" d="M'+a.join(' ')+'A50 50 0 0 1 '+z.join(' ')+'" fill="none" stroke="'+(dn?'#FFC928':'var(--nu)')+'" stroke-width="12"/>';
  ns+='<i class="ar'+(dn?' g':'')+'" style="left:'+m[0]+'%;top:'+m[1]+'%;--t:'+(o*72+36)+'deg"></i><button class="pl '+c+'" data-a="prev" data-i="'+q+'" data-t="'+o*72+'" aria-label="'+q+' '+esc(sName(q))+(dn?', 이번 순환 완료':'')+' 미리보기'+sty+'>'+q+'</button>'+(o?'<div class="rl'+(o===1?' rr':o===4?' rf':'')+'" data-t="'+o*72+sty+'>'+esc(sName(q))+'</div>':'')});
 var ring='<div class="ring"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">'+sg+'</svg>'+ns+'<div class="rc0"><small>'+((S.cyT||0)+1)+'번째 순환</small><b>'+esc(sName(k))+'</b><span>운동 '+b.ex.length+'개, 약 '+b.est+'분'+(b.ch?', 도전 포함':'')+'</span></div></div>';
 return hd('오늘','순환 '+S.cyc.length+' / 5')+'<button class="aa dp" data-a="deco" aria-label="설정"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 8h9M19 8h1M4 16h1M11 16h9"/><circle cx="16" cy="8" r="2.600"/><circle cx="8" cy="16" r="2.600"/></svg></button></div><div class="wk">'+wk+'</div><p class="flow">'+flow(k)+'</p><div class="mp">'+ring+'</div><div class="sheet">'+(dlDue()?'<button class="cb" data-a="cond"><span>'+S.cycN+'순환 완료, 가볍게 갈 차례</span><em>고르기</em></button>':'')+(hasRec()?'':'<button class="cb" data-a="tome"><span>내 무게 입력하기</span><em>시작 무게 계산</em></button>')+'<div class="cbs"><button class="cb" data-a="cond"><span>조건</span><em>'+esc(cSum())+'</em></button><button class="cb" data-a="tab" data-i="coach"><span>루틴</span><em>'+(S.draft?'새 루틴 확인':S.rt&&S.useRt?'맞춤, '+day(S.rt.at||Date.now()):'기본')+'</em></button></div>'+seg('mins',[30,45,60,75,90].map(function(m){return[m,m+'분']}),S.mins,'오늘 가능한 시간')+'<div class="go2">'+(S.sess||S.logs.some(function(l){return l.k&&dStr(l.ts)===dStr(Date.now())})?'':'<button class="sb" data-a="dayoff" aria-pressed="'+isRest()+'">'+(isRest()?'쉬기 취소':'오늘 쉬기')+'</button>')+btn('start',S.sess?k+' 이어하기':k+' 시작')+'</div></div>'+nav('home')};
function pvW(e){if(e.one||!e.sets[0])return '';if(noW(e))return ', 무게는 첫 세트에서';var w=e.sets[0],q=e.orig?null:rule(e.name,e.i||'',w.w);return ', '+kg(e.name,w.w)+(w.w?uN(e.name):'')+(q?' × '+q.lo+'~'+q.hi+(q.k>1?'초':''):'')+(e.up?' ↑':'')}
function pvRow(e,i){return row({l:i+1,k:e.k,t:e.name,s:e.orig?e.orig+' 대신, '+e.sim:e.hold?'유지'+(e.m?', '+xName(e.m):'')+pvW(e):e.i?INT[e.i]+(e.m?', '+xName(e.m):'')+pvW(e):e.arm?(xName(e.m)||'팔씨름')+pvW(e):({street:'스트리트',sbd:'SBD'}[specOf(e.name)]||'보조')+pvW(e),sc:e.orig?'sw':'',v:e.sets.length,u:'세트'})}
function dlDue(){return !S.dl&&!S.dlNo&&(S.cycN||0)>=4&&!S.cyc.length}
function cSum(){return [plc().n].concat(S.dl?['가벼운 순환']:[],S.st.map(function(k){return ST[k][0]})).join(', ')}
V.cond=function(){var k=nextKey(),b=S.sess?null:build(k),p=plc();
 var P=S.places.map(function(q,i){var on=q.id===S.pid;return row({l:on?ck:i+1,k:'p'+q.id,cls:on?'cur':'',a:'pid',i:q.id,exp:on,t:q.n,s:q.t.length===TL.length?'모든 도구':q.t.length?q.t.map(function(t){return TN[t]}).join(', '):'맨몸만',xf:U.fx.pid,x:on?'<div class="chs">'+TL.map(function(t){var h=q.t.indexOf(t)>=0;return '<button class="chip" data-a="tool" data-i="'+t+'" aria-pressed="'+h+'">'+(h?ck:plus)+TN[t]+'</button>'}).join('')+'</div>'+(q.t.indexOf('db')>=0?'<div class="fl">덤벨 최대<div class="st">'+stp('mx','data-i="mx"',q.mx?uF('',q.mx):'제한 없음','덤벨 최대 무게',U.fx.mx)+'</div></div>':'')+(U.ren?'<div class="fl"><input type="text" id="pn" maxlength="12" aria-label="장소 이름" value="'+esc(q.n)+'"></div><button class="sb" data-a="rens">이름 저장</button>':'<button class="sb" data-a="ren">이름 바꾸기</button>')+(S.places.length>1?'<button class="sb" data-a="pdel">이 장소 지우기</button>':''):''})});
 if(S.places.length<6)P.push(row({l:plus,k:'padd',a:'padd',i:0,t:'장소 추가',s:'학교, 호텔, 본가처럼 도구가 다른 곳'}));
 var msg;if(b)msg=k+' 세션: 운동 '+b.ex.length+'개, 약 '+b.est+'분'+(b.nsw?', '+b.nsw+'개 바꿈':'')+(b.drop.length?', '+b.drop.length+'개 뺌':'');else msg='진행 중인 '+k+' 세션은 아직 시작하지 않은 운동만 바뀝니다.';
 return hd('조건','약 '+S.mins+'분',1)+'</div><main>'+sec('이번 순환',(S.cycN||0)+'순환 완료',[],seg('dlc',[['0','보통'],['1','가볍게']],S.dl?'1':'0','이번 순환 강도')+'<p class="fn">'+(S.dl?'세트를 40% 줄이고 무게를 10% 낮춥니다. 이 순환이 끝나면 저절로 보통으로 돌아갑니다.':dlDue()?'네 순환을 마쳤습니다. 이번 한 순환은 가볍게 가서 피로를 빼는 것을 권합니다.':'네 순환을 마칠 때마다 가벼운 순환을 권합니다. 많이 지쳤으면 그전에 골라도 됩니다.')+'</p>')+sec('장소와 도구','',P)+sec('오늘 상태','여러 개 가능',[],'<div class="chs">'+Object.keys(ST).map(function(q){var h=S.st.indexOf(q)>=0;return '<button class="chip" data-a="stt" data-i="'+q+'" aria-pressed="'+h+'">'+(h?ck:'')+ST[q][0]+'</button>'}).join('')+'</div>'+(S.st.length?'<div class="box" style="margin-top:10px">'+S.st.map(function(q){return ST[q][0]+': '+ST[q][1]}).join('<br>')+(S.st.some(function(q){return HURT[q]})?'<br>통증이 심하거나 계속되면 쉬고 진료를 받아 보세요.':'')+'</div>':''))
 +sec('시간','',[],seg('mins',[30,45,60,75,90].map(function(m){return[m,m+'분']}),S.mins,'오늘 가능한 시간'))+'<p style="font-size:14px;font-weight:600;color:var(--mute);margin-top:16px">'+esc(msg)+'</p></main>'+btn(b?'condp':'conds',b?'바뀐 루틴 보기':'남은 운동에 적용')};
V.prev=function(){var dr=U.pvD&&S.draft,b=dr?onDraft(function(){return build(U.prev)}):build(U.prev),G=[],n=function(a){return a.reduce(function(x,e){return x+e.sets.length},0)+'세트'};b.ex.forEach(function(e,i){var a=area(e),g=G[G.length-1];if(!g||g.a!==a)G.push(g={a:a,e:[],r:[]});g.e.push(e);g.r.push(pvRow(e,i))});
 return hd(U.prev+' '+esc(b.name),'약 '+b.est+'분',1)+'</div><main>'+((dr?S.draft:S.useRt&&S.rt||{notes:{}}).notes[U.prev]?'<div class="box" style="margin-bottom:12px">'+(dr?'새 루틴: ':'')+esc((dr?S.draft:S.rt).notes[U.prev])+'</div>':'')+(b.lost.length?'<div class="box" style="margin-bottom:12px">'+S.mins+'분에 맞추느라 빠진 특화 운동: '+b.lost.map(esc).join(', ')+'</div>':'')+(b.nsw||b.drop.length||S.st.length?'<div class="box" style="margin-bottom:12px">'+esc(cSum())+': '+(b.nsw?b.nsw+'개를 비슷한 운동으로 바꿨습니다.':'바꿀 운동이 없습니다.')+(b.drop.length?' 대신할 운동이 없어 뺀 것: '+b.drop.map(esc).join(', '):'')+'</div>':'')+G.map(function(g){return sec(AR[g.a],n(g.e),g.r)}).join('')+(dr?'':U.rn===U.prev?'<div class="fl" style="margin-top:14px"><input type="text" id="rn" maxlength="16" aria-label="세션 이름" value="'+esc(sName(U.prev))+'"></div><button class="sb" data-a="rns">이름 저장</button>':'<button class="sb" style="margin-top:14px" data-a="edit">운동 추가, 빼기, 세트 고치기</button><button class="sb" data-a="rn">이름 바꾸기</button>')+'</main>'+(dr?btn('apply','홈에 덮어쓰기'):btn('startp',S.sess?(S.sess.key===U.prev?U.prev+' 이어하기':S.sess.key+' 세션을 먼저 마쳐 주세요'):U.prev+' 시작',S.sess&&S.sess.key!==U.prev))};
function cnt(){var t=0,d=0;S.sess.ex.forEach(function(e){t+=e.sets.length;e.sets.forEach(function(x){if(x.d)d++})});return[d,t]}
function curI(){var ex=S.sess.ex,o=S.sess.open;if(ex[o]&&ex[o].sets.some(function(x){return !x.d}))return o;return ex.findIndex(function(e){return e.sets.some(function(x){return !x.d})})}
function swapUI(e,i){var why=U.why||'place',used=S.sess.ex.map(function(x){return x.name}),h='<div class="alt fopen">'+seg('why',[['place','자리 없음'],['tool','도구 없음'],['pain','아픔']],why,'못 하는 이유');
 if(why==='pain')return h+'<p>아픈 채로 비슷한 운동을 이어 가면 같은 부위에 부담이 갑니다. 오늘은 건너뛰고, 통증이 계속되면 진료를 받아 보세요.</p><button class="sb" data-a="skip" data-i="'+i+'">오늘은 건너뛰기</button></div>';
 var l=alts(e,why,used);if(e.orig&&used.indexOf(e.orig)<0)l=[[e.orig,toolOf(e.orig),'원래 운동으로 되돌리기',1]].concat(l);
 h+=l.length?'<div class="rt">비슷한 운동으로 바꾸기</div>':'<p>지금 조건에 맞는 비슷한 운동이 없습니다. 도감에서 찾거나 건너뛰세요.</p>';
 h+=l.map(function(a){return '<button class="ar" data-a="pick" data-i="'+i+'" data-n="'+esc(a[0])+'"><span class="t"><b>'+esc(a[0])+'</b><span>'+esc((TN[a[1]]?TN[a[1]]+', ':'')+a[2])+'</span></span><span class="go">바꾸기</span></button>'}).join('');
 return h+('<label class="ck"><input type="checkbox" id="keep"'+(U.keep?' checked':'')+'>다음에도 이 운동으로</label><button class="sb" data-a="dxs" data-i="'+i+'">도감에서 더 찾기</button>')+'<button class="sb" data-a="skip" data-i="'+i+'">오늘은 건너뛰기</button></div>'}
/* 세션: 홈과 같은 지도(운동이 스테이지) 위에 지금 운동의 세트를 다루는 시트 */
function sMap(s,oi){var X=[54,100],n=s.ex.length,Y=function(i){return 64+i*92},sg='',ns='';
 s.ex.forEach(function(e,i){var dn=e.sets.every(function(x){return x.d}),c=i===oi,x=X[i%2],y=Y(i),h=e.sets[0],w=e.sets.filter(function(z){return !z.d})[0]||h,nx=e.sets.findIndex(function(z){return !z.d}),W=function(z){return e.one?'':noW(e)?'무게 미정':kg(e.name,z.w)+(z.w?uN(e.name):'')};
  if(i){var px=X[(i-1)%2],py=Y(i-1),m=(py+y)/2,ok=s.ex[i-1].sets.every(function(z){return z.d});sg+='<path d="M'+px+' '+py+'C'+px+' '+m+' '+x+' '+m+' '+x+' '+y+'" fill="none" stroke="'+(ok?'#FFC928':'var(--nu)')+'" stroke-width="12" stroke-linecap="round"/>'}
  var tag=e.orig?e.orig+' 대신':[e.i?INT[e.i]:e.hold?'유지':'',e.m?xName(e.m):''].filter(Boolean).join(', '),sub=dn?[W(h),e.sets.map(function(z){return z.r}).join('·')+uOf(e.m)].filter(Boolean).join(' × '):c?(tag?tag+', ':'')+(nx+1)+' / '+e.sets.length+'세트':[W(w),e.sets.length+'세트'].filter(Boolean).join(', ');
  ns+='<button class="pl '+(c?'c':dn?'d':'u')+(c&&dn?' cd':'')+(U.fx.fin===i?' fpop':'')+'" data-a="open" data-i="'+i+'" aria-label="'+esc(e.name)+(dn?' 완료':'')+'"'+(c?' aria-current="step"':'')+' style="left:'+x+'px;top:'+y+'px">'+(dn?ck:i+1)+'</button><div class="lb '+(c?'big':'')+'" data-a="open" data-i="'+i+'" style="left:'+(x+(c?54:42))+'px;top:'+y+'px"><b'+(e.name.length>22?' class="ln"':'')+'>'+esc(e.name)+'</b><span>'+esc(sub)+'</span></div>'});
 return '<div class="mp"><div class="map" style="height:'+(Y(n-1)+66)+'px"><svg width="100%" height="'+(Y(n-1)+66)+'" aria-hidden="true">'+sg+'</svg>'+ns+'</div></div>'}
function tile(a,at,l,v,on){return '<button class="cb" data-a="'+a+'" '+at+' aria-expanded="'+!!on+'"><span>'+l+'</span><em>'+v+'</em></button>'}
V.sess=function(){var s=S.sess,c=cnt(),ci=curI(),fx=U.fx,i=s.ex[s.open]?s.open:ci<0?s.ex.length-1:ci,e=s.ex[i],nx=e.sets.findIndex(function(x){return !x.d}),h=lastOf(e),q=e.sets[nx<0?e.sets.length-1:nx],un=nx>=0&&(U.fw===e.k||noW(e)),sx=U.swap===i?'sw':U.sx,ti=[],pn='',arm=isArm(e.name)&&!e.orig,tr=arm&&trackOf(e.name);s.open=i;
 var x='<div class="coins" style="grid-template-columns:repeat('+e.sets.length+',1fr)">'+e.sets.map(function(z,j){var p=h&&!z.ch&&h.sets[j-(e.sets[0].ch?1:0)];return '<div class="'+(z.d?'d':'')+'"><button class="set '+(z.d?'d':j===nx?'c':'')+(fx.set===i+'-'+j?' fpop':'')+'" data-a="set" data-i="'+i+'" data-j="'+j+'" aria-label="'+(j+1)+'세트 '+z.r+uOf(e.m)+' '+(z.d?'완료, 누르면 취소':'기록')+'">'+z.r+'</button><span>'+(z.ch?'도전':p?'지난 '+p[1]:(j+1)+'세트')+'</span></div>'}).join('')+'</div>';
 if(nx>=0){
  x+=q.ch?'<div class="box" style="margin-top:10px">도전 '+kg(e.name,q.w)+uN(e.name)+' × 1. 가벼운 무게로 충분히 몸을 푼 뒤 시도하세요.<button class="sb" data-a="chf" data-i="'+i+'">이번엔 실패, 다음에 다시</button></div>':un?fwUI(e,i,q):'<div class="st">'+stp('adj','data-i="'+i+'" data-f="w"',kg(e.name,q.w)+(q.w?'<small>'+uN(e.name)+'</small>':''),'무게',fx.adj==='w'?fx.dir:0)+stp('adj','data-i="'+i+'" data-f="r"',q.r+'<small>'+uOf(e.m)+'</small>',e.m==='iso'?'버티는 시간':'횟수',fx.adj==='r'?fx.dir:0)+'</div>';
  var note=[e.orig&&e.est&&q.w?'<b>시작 무게는 추정입니다.</b>':'',!un&&!q.ch&&e.wy?'<b>'+esc(e.wy)+'</b>':!un&&!q.ch&&e.guess&&q.w?'<b>임의로 정한 시작 무게입니다. 기록 탭의 내 무게에 적으면 계산합니다.</b>':'',e.m?xName(e.m)+': '+XM[e.m][1]:''].filter(Boolean).join('<br>');
  if(/^Feet-up/.test(e.name))note=(note?note+'<br>':'')+'내리면서 견갑을 모으고, 밀면서 자연스럽게 벌립니다. 아치는 일부러 높이지 않습니다. 가슴에 안 닿았으면 한 세트만 더 합니다. 지쳐서 그런 거라면 더 하지 말고, 어깨가 아프면 발을 내립니다.';if(e.i==='S')note=(note?note+'<br>':'')+'가볍게 확인하는 한 번입니다. RPE를 안 적으면 7로 기록합니다.';var wm=nx===0&&!un&&!q.ch?warm(e,q.w):[],fu=/^Bench Press( \(Pause\))?$/.test(e.name)&&planHas('Feet-up Bench Press').length&&!hurt('Feet-up Bench Press');if(wm.length)x+='<div class="wu"><span>'+(fu?'발 들고 워밍업':'워밍업')+'</span>'+wm.map(function(c){return '<b>'+c[0]+'<i>×'+c[1]+'</i></b>'}).join('')+'</div>';if(e.one)note=(note?note+'<br>':'')+'기준: '+CR[S.step-1]+'. 두 세션 연속 채우면 다음 단계 ('+S.stepOk+' / 2)';
  if(note)x+='<p class="fn">'+note+'</p>';
  var add=function(k,l,v){ti.push(tile('sx','data-i="'+k+'"',l,v,sx===k));};
  if(e.m)add('xm','실행 방식',xName(e.m));if(arm)add('at','도구',ATL[tr].filter(function(v){return v[2]===e.name})[0][1]);
  if(!q.ch&&!e.one&&!e.orig&&!un)add('pg','증량',cust(e.name).length?'직접 설정':PM[pmOf(e.name)]);
  if(!e.one)add('un','단위',uN(e.name));
  ti.push(tile('swap','data-i="'+i+'"','못 해요','바꾸기',sx==='sw'));
  if(sx==='sw')pn=swapUI(e,i);
  else if(sx==='xm'&&e.m)pn=nx||e.orig?'<p>실행 방식은 첫 세트를 하기 전에만 바꿀 수 있습니다.</p>':xChips(tr,e.i||'',e.m)+'<p>다음에도 이 방식으로 이어집니다.</p>';
  else if(sx==='at'&&arm)pn=nx?'<p>이미 시작한 운동입니다. 도구를 바꾸면 남은 세트만 바뀝니다.</p>'+atSeg(tr,ATL[tr].filter(function(v){return v[2]===e.name})[0]):atSeg(tr,ATL[tr].filter(function(v){return v[2]===e.name})[0]);
  else if(sx==='pg'&&!e.one&&!e.orig&&!un&&!q.ch)pn=pmSeg(e.name)+'<p>다음 증량: '+esc(condT(e.name,e.i||'',q.w))+'</p><p>오늘 무게는 그대로이고 다음 세션부터 적용됩니다.</p>';
  else if(sx==='un'&&!e.one)pn=uSeg('ux',uN(e.name),'이 운동 단위')+'<p>이 운동만 바뀝니다. 전체는 홈의 설정에서 바꾸세요.</p>';
  x+='<div class="cbs">'+ti.join('')+'</div>'+(pn?sx==='sw'?pn:'<div class="alt'+(fx.sx?' fopen':'')+'">'+pn+'</div>':'')+(!e.one&&!e.orig&&!un?dropBox(e.name):'')}
 else x+='<p class="fn" style="text-align:center">끝낸 운동입니다. 잘못 눌렀다면 세트를 눌러 취소하세요.</p>';
 if(/^Feet-up/.test(e.name)&&!e.orig&&!e.xs)x+='<button class="sb" data-a="more" data-i="'+i+'">한 세트 더</button>';
 if(ci>=0&&c[0])x+='<button class="sb" data-a="finish">여기까지 하고 마치기</button>';
 var lt=s.lt&&s.ex.filter(function(q){return q.k===s.lt.k})[0],ls=lt&&lt.sets[s.lt.j],rp=ls&&ls.d?'<div class="rp"><span>방금 세트 RPE</span>'+seg('rpe',[6,7,7.5,8,8.5,9,10].map(function(v){return[v,v]}),ls.p||'','방금 세트 RPE')+'</div>':'';
 var foot=T.end?'<div class="ft">'+rp+'<div class="tm" id="tm"><div class="f"></div><b></b><button data-a="rest" data-i="-15">−15초</button><button data-a="rest" data-i="15">+15초</button><button data-a="rest" data-i="0">건너뛰기</button></div></div>':'<div class="ft">'+rp+(ci<0?'<button class="btn" data-a="finish">'+s.key+' 클리어</button>':ci!==i?'<button class="btn" data-a="open" data-i="'+ci+'">남은 운동으로 가기</button>':'<button class="btn" data-a="nextset">'+(nx+1)+'세트 완료</button>')+'</div>';
 return hd(s.key+' '+esc(s.name),c[0]+' / '+c[1]+'세트',1)+'</div>'+sMap(s,i)+'<div class="sheet"><div class="sc">'+x+'</div>'+foot+'</div>'};
V.clr=function(){var r=U.res,n=Math.min(r.ex,6),p='',i;for(i=0;i<n;i++){var h=96-i*9,dl='animation-delay:'+(i*.07)+'s',c=i%2?'#2B50F0':'#14204A';p+='<rect class="ld" style="'+dl+'" x="'+(196+i*14)+'" y="'+(55-h/2)+'" width="12" height="'+h+'" rx="4" fill="'+c+'"/><rect class="ldl" style="'+dl+'" x="'+(112-i*14)+'" y="'+(55-h/2)+'" width="12" height="'+h+'" rx="4" fill="'+c+'"/>'}
 var ks=Object.keys(r.up),nk=nextKey();
 return '<div class="top"><svg width="320" height="110" viewBox="0 0 320 110" role="img" aria-label="원판을 끼운 바벨"><rect x="14" y="51" width="292" height="8" rx="4" fill="#A87D00"/><rect x="126" y="43" width="7" height="24" rx="2" fill="#7A5B00"/><rect x="187" y="43" width="7" height="24" rx="2" fill="#7A5B00"/>'+p+'</svg><h1>'+(r.goals&&r.goals.some(function(g){return g.boss})?'보스 클리어':r.k+' 클리어')+'</h1><div class="s3"><div><b class="dp" data-n="'+r.sets+'">'+r.sets+'</b><span>세트</span></div><div><b class="dp" data-n="'+r.min+'">'+r.min+'</b><span>분</span></div><div><b class="dp" data-n="'+r.pr+'">'+r.pr+'</b><span>신기록</span></div></div></div><main>'+(r.goals&&r.goals.length?sec('목표 스테이지','',r.goals.map(function(g){return row({l:g.boss?star:ck,cls:'done'+(g.boss?' boss':''),t:g.ex,s:g.boss?'목표 무게 달성':'다음은 '+uF(g.ex,g.nx),v:uV(g.ex,g.w),u:uN(g.ex)})})):'')+(r.one?sec('원암 단계','',[row({l:r.one>1?ck:'1',cls:r.one>1?'done':'cur',t:r.one===3?'One-arm Chin-up 달성':r.one===2?S.step+'단계 '+ONEARM[S.step-1]:'기준 통과 1 / 2',s:r.one===3?'마지막 단계를 채웠습니다':r.one===2?'다음 세션부터 이 단계로 합니다':'다음에 한 번 더 채우면 단계가 오릅니다'})]):'')+(ks.length?sec('오늘 오른 것','',ks.map(function(k,i){var L=lv(k);return row({l:i+1,t:SPEC[k].name.replace(/ 특화| \+.*/,''),s:'Lv.'+L.l+', 다음까지 '+L.left+'세트',v:'+'+r.up[k],u:'세트'})})):'')+sec('다음',r.cyc?(S.cyT||1)+'번째 순환 완료, 다시 A부터':'순환 '+S.cyc.length+' / 5 완료',[row({l:nk,cls:'cur',t:sName(nk),s:'쉬고 와도 순서는 그대로입니다'})])+'</main>'+btn('home','확인')};
function fqS(t,r){var xs=LIFT[t]||[t];if(xs.length>1)return xs.map(function(x){return x.split(' ')[0]+' '+fqOf(x)+'회'}).join(', ');return fqOf(xs[0],r)+'회: '+wh(xs[0]).join(', ')}
function fqUI(k,t,r){var xs=LIFT[t]||[t],one=/^원암/.test(t);return xs.map(function(x){return '<div class="fl">'+(xs.length>1?x:'한 순환에')+'<div class="st">'+stp('fq','data-t="'+x+'" data-r="'+r+'"',fqOf(x,r)+'회',x+' 빈도',U.fx.fq===x?U.fx.dir:0)+'</div></div>'+(xs.length>1?'<p class="fn">'+wh(x).join(', ')+'</p>':'')}).join('')+(one?'<p class="fn">강도는 단계 기준을 따릅니다. 지금은 '+S.step+'단계 '+ONEARM[S.step-1]+'입니다.</p>':'<div style="margin-top:8px">'+seg('md',[['heavy','무겁게 위주'],['bal','섞어서'],['vol','볼륨 위주']],S.md[t]||'bal',t+' 강도')+'</div>')}
function fqMap(){var s=sched(),rows=[];S.specOrder.forEach(function(sp){S.pick[sp].forEach(function(t){(LIFT[t]||[t]).forEach(function(x){rows.push([x,sp])})})});if(!rows.length)return '';
 return '<section><div class="sh">순환 배치<i>'+plc().n+' '+S.mins+'분</i></div><div class="gr" role="table" aria-label="트랙별 세션 배치"><span></span>'+ORDER.map(function(k){return '<b class="dp">'+k+'</b>'}).join('')+rows.map(function(w){return '<span>'+(w[0]==='원암'?'원암 단계':w[0])+'</span>'+ORDER.map(function(k){var e=s[k].filter(function(q){return q.x===w[0]})[0];return '<i class="'+(e?'g'+e.i:'')+'"'+(e?' role="img" aria-label="'+k+' '+INT[e.i]+'"':'')+'></i>'}).join('')}).join('')+'</div><div class="lg"><i class="gH"></i>무겁게<i class="gV"></i>보통<i class="gL"></i>가볍게</div>'+(S.rt&&S.useRt?'<div class="box" style="margin-top:10px">지금은 맞춤 루틴을 쓰는 중입니다. 특화나 빈도를 바꾸면 루틴을 다시 만들어야 반영됩니다.</div>':'')+'</section><div style="height:18px"></div>'}
V.spec=function(){return hd('특화','순서가 우선순위')+'</div><main>'+fqMap()+S.specOrder.map(function(k,si){var sp=SPEC[k],on=S.pick[k],L=lv(k),off=Object.keys(sp.tracks).filter(function(t){return on.indexOf(t)<0}),nm=sp.name.replace(/ 특화| \+.*/,'');
  var rows=on.map(function(t,i){var one=/^원암/.test(t);return row({l:i+1,k:k+t,t:one?'원암 단계':t,a:'trx',i:t,exp:U.tx===t,cls:U.tx===t?'cur':'',s:(k==='arm'?armV(t)[1]+', ':'')+fqS(t,i),x:U.tx===t?(k==='arm'?'<div class="rt">도구</div>'+atSeg(t,armV(t))+xSpec(t):'')+fqUI(k,t,i):'',xf:U.fx.tx,btns:(one?'<button class="ib" data-a="one" aria-label="원암 단계 보기" style="width:auto;padding:0 8px;font-weight:700;color:var(--link)">단계</button>':'')+(i?'<button class="ib" data-a="tup" data-k="'+k+'" data-i="'+i+'" aria-label="'+t+' 순위 올리기">'+upi+'</button>':'')+'<button class="ib" data-a="trk" data-k="'+k+'" data-t="'+esc(t)+'" aria-label="'+t+' 빼기">'+xi+'</button>'})});
  if(on.length<sp.max)rows.push(row({l:plus,k:k+'add',a:'add',i:k,exp:U.add===k,t:'트랙 추가',s:on.length?'나머지 '+off.length+'개는 가볍게 유지':'고르지 않으면 기본 구성으로 진행',x:U.add===k?off.map(function(t){return '<button class="sb" data-a="trk" data-k="'+k+'" data-t="'+esc(t)+'">'+t+'</button>'}).join(''):'',xf:U.fx.add}));
  return '<div data-k="sec-'+k+'">'+sec('<span>'+(si+1)+'. '+nm+'</span>'+(si?'<button class="ib" data-a="sup" data-i="'+si+'" aria-label="'+nm+' 순위 올리기">'+upi+'</button>':''),on.length+' / '+sp.max,rows,'<div class="lv"><b>Lv.'+L.l+'</b><i><u style="width:'+L.p+'%"></u></i>다음까지 '+L.left+'세트</div>')+'</div>'}).join('<div style="height:18px"></div>')
 +''+'</main>'+btn('iv','이 특화로 루틴 만들기')+nav('spec')};
/* 단계 기준: 세트마다 이 횟수로 3세트 */
var CN=[5,3,3,2,1];
function oneN(){return '원암 단계 훈련: '+S.step+'단계 '+ONEARM[S.step-1]}
function oneSet(b){b.ex.forEach(function(e){if(!e.one)return;e.sets.forEach(function(x){if(!x.d)x.r=CN[S.step-1]})});return b}
var CR=['한쪽 5회 × 3세트','보조 받아 한쪽 3회 × 3세트','한쪽 5초 × 3회, 3세트','보조 손가락 두 개로 한쪽 2회 × 3세트','양쪽 1회씩'];
V.one=function(){return hd('원암 단계',S.step+' / 5단계',1)+'</div><main>'+sec('','',ONEARM.map(function(n,i){var s=i+1,c=s===S.step;return row({l:s<S.step?ck:s,k:'o'+i,cls:s<S.step?'done':c?'cur':'',t:n,s:CR[i],v:s<S.step?'통과':'',x:c?'<div class="box">'+CR[i]+'를 두 세션 연속 채우면 저절로 통과합니다 ('+S.stepOk+' / 2). 팔꿈치가 아프면 단계를 낮추세요.<button class="sb" data-a="ok1">이미 할 수 있어요, 다음 단계로</button>'+(S.step>1?'<button class="sb" data-a="down1">한 단계 낮추기</button>':'')+'</div>':''})}))+'</main>'};
V.logx=function(){var N={};S.logs.forEach(function(l){N[l.ex]=1});var names=Object.keys(N).sort(function(a,b){return hist(b).slice(-1)[0].ts-hist(a).slice(-1)[0].ts}),sd=S.logs.some(function(l){return l.s});
 return (names.length?sec('','',names.map(function(n){var h=hist(n),l=h[h.length-1],b=l.m?l.sets[0][0]:best(n),op=U.log===n,x='';
  if(op){var p=h.filter(function(q){return q.m===l.m}).slice(-8).map(function(q){return Math.max.apply(null,q.sets.map(function(z){return l.m?z[0]:eX(n,z[0],z[1])}))}),mn=Math.min.apply(null,p),mx=Math.max.apply(null,p);
   if(p.length>1&&mx>0){var g=mx-mn||1,P=p.map(function(v,i){return[8+i*230/(p.length-1),58-(v-mn)/g*44]});x+='<svg viewBox="0 0 290 72" width="100%" role="img" aria-label="'+(l.m?'무게 ':'추정 1RM ')+uR(n,p[0])+'에서 '+uF(n,p[p.length-1])+'"><path d="M0 68H290" stroke="var(--ln)"/><polyline pathLength="1" points="'+P.map(function(q){return q.join(',')}).join(' ')+'" fill="none" stroke="var(--link)" stroke-width="3.500" stroke-linejoin="round" stroke-linecap="round" '+(U.fx.log?'style="stroke-dasharray:1;animation:draw .6s var(--out)"':'')+'/><circle cx="'+P[P.length-1][0]+'" cy="'+P[P.length-1][1]+'" r="5.500" fill="var(--link)"/><text x="248" y="'+(P[P.length-1][1]+5)+'" font-size="15" font-weight="700" fill="var(--ink)">'+uR(n,p[p.length-1])+'</text></svg>'}
   x+='<div class="hs">'+h.slice(-5).reverse().map(function(q){return '<div><span>'+day(q.ts)+'</span><b>'+kg(n,q.sets[0][0])+' × '+q.sets.map(function(z){return z[1]}).join('·')+(q.m==='iso'?'초':'')+(q.m?' '+xName(q.m):'')+'</b></div>'}).join('')+'</div>'}
  return row({l:/^Cable/.test(n)?n[6]:n[0],a:'log',i:n,exp:op,cls:op?'cur':'',t:n,s:day(l.ts)+(l.m?', '+xName(l.m)+' 최근 무게':'')+(l.o?', '+l.o+' 대신':''),v:b?(l.m?uV(n,b):uR(n,b)):'맨몸',u:b?uN(n):'',x:x,xf:op&&U.fx.log})})):'<div class="box">아직 기록이 없습니다. 홈에서 세션을 시작하면 여기에 쌓입니다.</div>')+(sd?'<button class="sb" data-a="wipe">예시 기록 지우고 새로 시작</button>':'')};
/* 신기록은 기록에서 계산: 같은 운동의 이전 최고 추정 1RM을 넘은 날 */
function prMap(){var b={},m={};S.logs.slice().sort(function(a,c){return a.ts-c.ts}).forEach(function(l){var v=Math.max.apply(null,l.sets.map(function(x){return eX(l.ex,x[0],x[1])}));var bk=l.ex+'|'+(l.m||'');if(b[bk]&&v>b[bk]+.01)(m[new Date(l.ts).toDateString()]=m[new Date(l.ts).toDateString()]||{})[l.ex]=1;b[bk]=Math.max(b[bk]||0,v)});return m}
function mon(t){var d=new Date(t);d.setHours(0,0,0,0);d.setDate(d.getDate()-(d.getDay()+6)%7);return d}
function days(l){var o={};l.forEach(function(x){o[new Date(x.ts).toDateString()]=1});return Object.keys(o).length}
/* 순환 퀘스트: 기한 없이 이번 순환이 끝날 때까지 */
function cycT(){var m=0;S.cyc.forEach(function(k){var l=S.logs.filter(function(x){return x.k===k}).pop();if(l){var d=new Date(l.ts);d.setHours(0,0,0,0);m=m?Math.min(m,+d):+d}});return m}
function quests(pm){var t=cycT(),l=t?S.logs.filter(function(x){return x.ts>=t}):[],pr=0;if(t)Object.keys(pm).forEach(function(k){if(+new Date(k)>=t)pr+=Object.keys(pm[k]).length});
 return[['세션 다섯 개 끝내기',S.cyc.length,5,'개'],['특화 운동 40세트',l.reduce(function(a,x){return a+(specOf(x.o||x.ex)?x.sets.length:0)},0),40,'세트'],['신기록 1개',pr,1,'개']]}
function nSes(){var o={};S.logs.forEach(function(l){if(l.k)o[dStr(l.ts)+l.k]=1});return Object.keys(o).length}
var chev=function(l){return '<svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+(l?'M12 4l-6 6 6 6':'M8 4l6 6-6 6')+'"/></svg>'};
function vcal(){var n=new Date(),f=new Date(n.getFullYear(),n.getMonth()+U.mo,1),y=f.getFullYear(),m=f.getMonth(),L=new Date(y,m+1,0).getDate(),pm=prMap(),by={},h='',mk=0,mp=0,all=[];
 S.logs.forEach(function(l){var k=new Date(l.ts).toDateString();(by[k]=by[k]||[]).push(l)});
 var c=mon(f),sel=U.day||(U.mo===0?(by[n.toDateString()]?n.toDateString():Object.keys(by).filter(function(k){return new Date(k)<=n}).sort(function(a,b){return new Date(b)-new Date(a)})[0]):null),j=0;
 while(c<=new Date(y,m,L)){for(var i=0;i<7;i++){var k=c.toDateString(),l=by[k];if(c.getMonth()!==m)h+='<span></span>';else{var pr=pm[k]?Object.keys(pm[k]).length:0;if(l){mk++;mp+=pr;all=all.concat(l)}h+='<button class="'+(l?'w ':'')+(k===n.toDateString()?'td ':'')+(k===sel?'sel ':'')+(pr?'pr1 ':'')+(c>n&&k!==n.toDateString()?'fu':'')+'" data-a="day" data-i="'+k+'" aria-label="'+(m+1)+'월 '+c.getDate()+'일'+(l?' '+(l[0].k||'')+' 세션 완료':'')+(pr?' 신기록':'')+'"><u style="animation-delay:'+(l?j++*.025:0)+'s">'+(l&&l[0].k?l[0].k:c.getDate())+'</u></button>'}c.setDate(c.getDate()+1)}}
 var wk=nSes();
 var dl=sel&&by[sel],sd=sel&&new Date(sel);
 return '<div class="mo"><button data-a="mo" data-i="-1" aria-label="이전 달">'+chev(1)+'</button><b class="dp">'+y+'년 '+(m+1)+'월</b><button data-a="mo" data-i="1" aria-label="다음 달"'+(U.mo>=0?' disabled style="opacity:.3"':'')+'>'+chev(0)+'</button></div><div class="s3 ln"><div><b class="dp">'+mk+'</b><span>운동한 날</span></div><div><b class="dp">'+wk+'</b><span>끝낸 세션</span></div><div><b class="dp">'+mp+'</b><span>신기록</span></div></div><div class="cal">'+['월','화','수','목','금','토','일'].map(function(x){return '<i>'+x+'</i>'}).join('')+h+'</div><p style="font-size:13px;color:var(--mute);margin:8px 0 4px">파란 점은 신기록입니다.</p>'
 +(sd?sec((sd.getMonth()+1)+'월 '+sd.getDate()+'일 '+WD[sd.getDay()]+'요일',dl?dl.reduce(function(a,l){return a+l.sets.length},0)+'세트':'',dl?dl.map(function(l,i){return row({l:i+1,k:'d'+l.ex,a:'dl',i:l.ex,t:l.ex,s:(l.m?xName(l.m)+', ':'')+l.sets.map(function(z){return z[1]}).join('·')+uOf(l.m)+(l.o?', '+l.o+' 대신':'')+(pm[sel]&&pm[sel][l.ex]?', 신기록':''),sc:pm[sel]&&pm[sel][l.ex]?'sw':'',v:kg(l.ex,l.sets[0][0]),u:l.sets[0][0]?uN(l.ex):''})}):[],dl?'':'<div class="box">'+(sd>n?'아직 오지 않은 날입니다.':'쉰 날입니다.')+'</div>'):'')}
V.log=function(){return hd('기록',U.lv==='ex'?'추정 1RM':'')+'</div><main>'+seg('lv',[['cal','달력'],['ex','운동별'],['me','내 무게']],U.lv,'기록 보기 방식')+'<div style="height:10px"></div>'+(U.lv==='cal'?vcal():U.lv==='me'?vrec():V.logx())+'</main>'+nav('log')};
/* ---------- 목표 ---------- */
/* 다른 단위로 만든 목표는 스테이지를 지금 단위의 칸(5lb, 2.5kg)에 맞춘다 */
function gSt(g){var l=uN(g.ex)==='lb',b=l?5/LBS:2.5,k=g.step/b;return Math.abs(k-Math.round(k))<.02||!l&&Math.abs(g.step*4-Math.round(g.step*4))<.02?g.step:Math.max(1,Math.round(k))*b}
function stg(g){var a=[],l=uN(g.ex)==='lb',b=l?5/LBS:2.5,st=gSt(g),f=uV(g.ex,g.from),off=l?f%5:Math.abs(g.from*4-Math.round(g.from*4))>.03,w=(off?Math.floor(g.from/b+.01)*b:g.from)+st;while(w<g.to-.05){if(w>g.from+.05)a.push(Math.round(w*1e4)/1e4);w+=st}a.push(Math.round(g.to*1e4)/1e4);return a}
function nxt(g){return stg(g).filter(function(w){return w>g.at})[0]}
function goalCur(){return S.goals.filter(function(g){return g.id===U.gid})[0]||S.goals[0]}
function gE1(g){var t=tm(g.ex);return t?t.v:g.at}
function newG(ex){var P={'Squat':100,'Bench Press':70,'Deadlift':120,'Weighted Dips':20,'Weighted Chin-up':10,'Weighted Pull-up':10},b=best(ex),u=unit(ex),f=b>0?uK(ex,uV(ex,Math.floor(b/u+.01)*u)):P[ex];return{ex:ex,from:f,to:f+10,step:uN(ex)==='lb'?5/LBS:2.5,bw:/^Weighted/.test(ex)?S.bw||70:0}}
/* 실제 원판 구성: 진한 것은 지금 드는 무게, 점선은 목표까지 남은 무게 */
function plts(kgs,lb){var a=[],r=kgs;(lb?[45,35,25,10,5,2.5]:[25,20,15,10,5,2.5,1.25]).forEach(function(p){while(r>=p-.01){a.push(p);r-=p}});return a}
function barSvg(g){var wt=/^Weighted/.test(g.ex),lb=uN(g.ex)==='lb',ga=uV(g.ex,g.at),gt=uV(g.ex,g.to),bb=lb?45:20,cur=wt?ga:(ga-bb)/2,to=wt?gt:(gt-bb)/2,A=plts(Math.max(0,cur),lb),B=plts(Math.max(0,to-cur),lb),h=lb?{45:92,35:82,25:72,10:58,5:46,2.5:36}:{25:92,20:92,15:78,10:64,5:48,2.5:38,1.25:30},H='',cx=160;
 function put(dir){var x=dir>0?cx+34:cx-34;A.concat(B).forEach(function(p,i){var w=p>=15?13:p>=5?10:7,gh=i>=A.length;if(dir<0)x-=w;H+='<rect class="'+(dir>0?'ld':'ldl')+'" style="animation-delay:'+(i*.06)+'s" x="'+x+'" y="'+(52-h[p]/2)+'" width="'+w+'" height="'+h[p]+'" rx="4" '+(gh?'fill="none" stroke="#FFC928" stroke-width="2" stroke-dasharray="4 3"':'fill="'+(p>=20?'#FFC928':p>=5?'#fff':'#B9C5FA')+'"')+'/>';x+=dir>0?w+3:-3})}
 if(wt){cx=60;put(1)}else{put(1);put(-1)}
 return '<svg viewBox="0 0 320 104" role="img" aria-label="지금 '+uF(g.ex,g.at)+', 목표 '+uF(g.ex,g.to)+'"><rect x="'+(wt?40:14)+'" y="48" width="'+(wt?240:292)+'" height="8" rx="4" fill="#14204A"/>'+(wt?'<rect x="84" y="40" width="7" height="24" rx="2" fill="#14204A"/>':'<rect x="184" y="40" width="7" height="24" rx="2" fill="#14204A"/><rect x="129" y="40" width="7" height="24" rx="2" fill="#14204A"/>')+H+'</svg>'}
function gForm(){var f=U.gf,fx=U.fx,s=function(k,t,l){return '<div class="fl">'+l+'<div class="st">'+stp('gst','data-f="'+k+'"',t,l,fx.gs===k?fx.dir:0)+'</div></div>'};
 return (f.id?'':'<div class="chs">'+Object.keys(CHK).filter(function(e){return !S.goals.some(function(g){return g.ex===e})}).map(function(e){return '<button class="chip" data-a="gex" data-i="'+e+'" aria-pressed="'+(e===f.ex)+'">'+e+'</button>'}).join('')+'</div>')+s('from',uF(f.ex,f.from),'지금 최고')+s('to',uF(f.ex,f.to),'목표')+s('step',uF(f.ex,gSt(f)),'한 칸')+(f.bw?s('bw',uF(f.ex,f.bw),'체중'):'')+'<div class="box" style="margin-top:10px">스테이지 '+stg(f).length+'개, 마지막은 보스 '+uF(f.ex,f.to)+'</div><button class="btn" data-a="gsave" style="margin:10px 0 6px">'+(f.id?'저장':'목표 시작')+'</button>'+(f.id?'<button class="sb" data-a="gdel">목표 지우기</button>':'')}
V.goal=function(){var pm=prMap(),Q=quests(pm),dn=Q.filter(function(q){return q[1]>=q[2]}).length,g=goalCur(),h='';
 if(S.goals.length>1)h+='<div class="chs">'+S.goals.map(function(q){return '<button class="chip" data-a="gid" data-i="'+q.id+'" aria-pressed="'+(q===g)+'">'+q.ex+'</button>'}).join('')+'</div>';
 if(g){var A=stg(g),n=nxt(g),rd=n?Math.min(100,Math.floor(gE1(g)/n*100)):100,on=S.chal&&S.chal.ex===g.ex;
  h+='<div class="hero"><div class="k"><span>'+g.ex+'</span><span>'+A.filter(function(w){return w<=g.at}).length+' / '+A.length+' 스테이지</span></div>'+barSvg(g)+(n?'<div class="big dp">'+(n>=g.to-.001?'보스 ':'다음 ')+uF(g.ex,n)+'</div><div class="k" style="margin-top:10px"><span>준비도</span><span>'+rd+'%</span></div><div class="g"><u style="width:'+rd+'%"></u></div>'+(on?'<button class="btn" data-a="chx">'+chkOf(g.ex)+' 세션에 도전 예약됨, 취소</button>':'<button class="btn '+(rd>=100?'rdy':'')+'" data-a="chal"'+(rd<100?' disabled':'')+'>'+(rd<100?'준비도 100%에 열립니다':uF(g.ex,n)+' 도전하기')+'</button>'):'<div class="big dp">보스 클리어</div><div class="k" style="margin-top:8px">아래에서 목표를 더 올려 보세요</div>')+'</div>'
  +sec('스테이지','한 칸 '+uF(g.ex,gSt(g)),A.map(function(w,i){var d=w<=g.at,c=w===n,b=w>=g.to-.001;return row({l:d?(b?star:ck):b?star:i+1,k:'g'+w,cls:(d?'done ':c?'cur ':'')+(b?'boss':''),t:(b?'보스 ':'')+uF(g.ex,w),s:d?'클리어':c?(rd>=100?'도전할 수 있습니다':'추정 1RM '+uR(g.ex,gE1(g))+uN(g.ex)+', '+Math.max(1,uR(g.ex,w-gE1(g)))+uN(g.ex)+' 남음'):'잠김',v:''})}),'')
  +'<button class="sb" data-a="gedit">'+(U.gf&&U.gf.id?'닫기':'목표 고치기')+'</button>'+(U.gf&&U.gf.id?'<div class="'+(U.fx.gf?'fopen':'')+'">'+gForm()+'</div>':'')}
 var one=S.pick.street.some(function(t){return /^원암/.test(t)});
 h+=sec('이번 순환 퀘스트',dn+' / 3',Q.map(function(q,i){var d=q[1]>=q[2];return row({l:d?ck:i+1,k:'q'+i,cls:d?'done':'',t:q[0],s:'',q:Math.min(100,q[1]/q[2]*100),v:Math.min(q[1],q[2]),u:' / '+q[2]+q[3]})}))
 +sec('다른 목표','',[row({l:S.step,k:'one',cls:one?'cur':'',a:'one',i:0,t:'One-arm Chin-up',s:ONEARM[S.step-1]+(one?'':', 특화에서 고르면 세션에 들어갑니다'),v:S.step,u:' / 5단계'})].concat(S.goals.length<6?[row({l:plus,k:'gadd',a:'gadd',i:0,exp:!!(U.gf&&!U.gf.id),t:'목표 추가',s:'무게를 정하면 스테이지로 나눕니다',x:U.gf&&!U.gf.id?gForm():'',xf:U.fx.gf})]:[]));
 return hd('목표',g?'':'첫 목표를 만들어 보세요')+'</div><main>'+h+'</main>'+nav('goal')};
/* ---------- 그리기 ---------- */
var MQ=matchMedia('(prefers-color-scheme:dark)');var thk='';function forced(){var i=document.createElement('i'),c;i.style.cssText='position:absolute;background:canvas';document.body.append(i);c=getComputedStyle(i).backgroundColor;i.remove();return c!=='rgb(255, 255, 255)'||/Whale\//.test(navigator.userAgent)}function theme(){var d=document.documentElement,t=S.theme==='auto'?(MQ.matches?'dark':'light'):S.theme,k=t+S.lx;d.dataset.theme=t;if(k===thk)return;thk=k;if(t==='light'&&(S.lx==='on'||S.lx!=='off'&&forced()))d.dataset.fix='1';else delete d.dataset.fix}MQ.addEventListener('change',theme);
function quiet(){return !S.fx||matchMedia('(prefers-reduced-motion:reduce)').matches}
/* 로딩 핀이 생기기 전에 저장한 장소와 선택을 한 번만 옮긴다 */
function anyD(s){return s.ex.some(function(e){return e.sets.some(function(x){return x.d})})}
function mig(){if(S.dl!==0&&S.dl!==1)S.dl=0;if(S.sess&&U.tab!=='sess'&&!anyD(S.sess)&&Date.now()-S.sess.t0>6*36e5){S.sess=null;stopRest()}S.places.forEach(function(q){if(q.pv)return;q.pv=1;if(q.t.indexOf('cable')>=0&&q.t.indexOf('pin')<0)q.t.push('pin')});for(var t in S.at||{})if(S.at[t]==='mach')S.at[t]='pin'}
function render(ent){mig();var mn=app.querySelector('main,.mp'),st=mn?mn.scrollTop:0,sc0=app.querySelector('.sc'),sst=sc0?sc0.scrollTop:0,mv=U.fx.open!=null||U.fx.nw!=null,old={},same=!ent;
 var th={};if(same)app.querySelectorAll('.seg').forEach(function(g){var t=g.querySelector('.th');if(t)th[g.getAttribute('aria-label')]=t.getBoundingClientRect().left});
 if(same)app.querySelectorAll('[data-k]').forEach(function(e){old[e.dataset.k]=e.getBoundingClientRect().top});
 var foc=same&&document.activeElement&&app.contains(document.activeElement)?Object.assign({},document.activeElement.dataset):null;
 document.documentElement.dataset.font=S.font;theme();app.className=U.tab+(S.fx?'':' off')+(U.tab==='home'&&ent?' fh':'')+(U.tab==='clr'&&ent?' fc':'')+(U.tab==='goal'&&(ent||U.fx.go)?' fgo':'')+(U.tab==='log'&&(ent||U.fx.cal)?' fcal':'');var kp=[].slice.call(app.querySelectorAll('.toast,.pban'));app.innerHTML=V[U.tab]();kp.forEach(function(e){e.style.animation='none';app.append(e)});U.fx={};U.nv=null;if(!quiet())app.querySelectorAll('.seg').forEach(function(g){var t=g.querySelector('.th'),o=th[g.getAttribute('aria-label')];if(t&&o!=null){var d=o-t.getBoundingClientRect().left;if(Math.abs(d)>1)t.animate([{transform:'translateX('+d+'px)'},{transform:'none'}],{duration:240,easing:'cubic-bezier(.3,1.3,.5,1)'})}});
 mn=app.querySelector('main,.mp');if(mn){if(U.tab==='home')spin();if(same)mn.scrollTop=st;else if(U.tab==='sess'){var c=app.querySelector('.pl.c');if(c)mn.scrollTop=c.offsetTop+c.offsetHeight/2-mn.clientHeight/2}if(U.tab==='sess'&&same){var sc=app.querySelector('.sc');if(sc&&!mv)sc.scrollTop=sst;var pc=app.querySelector('.pl.c');if(pc)mn.scrollTo({top:pc.offsetTop+pc.offsetHeight/2-mn.clientHeight/2,behavior:quiet()?'auto':'smooth'})}if(ent&&ent!=='home')mn.classList.add(ent)}
 if(same&&!quiet())app.querySelectorAll('[data-k]').forEach(function(e){var o=old[e.dataset.k];if(o==null||e.parentElement.closest('[data-k]'))return;var d=o-e.getBoundingClientRect().top;if(Math.abs(d)>2&&Math.abs(d)<900)e.animate([{transform:'translateY('+d+'px)'},{transform:'none'}],{duration:280,easing:'cubic-bezier(.2,.8,.2,1)'})});
 if(foc&&foc.a){var f=[].find.call(app.querySelectorAll('[data-a="'+foc.a+'"]'),function(e){return e.dataset.i===foc.i&&e.dataset.j===foc.j&&e.dataset.f===foc.f&&e.dataset.d===foc.d});if(f)f.focus({preventScroll:true})}
 if(T.end)tick();if(U.tab==='clr'&&ent&&!quiet())roll()}
function here(){var m=app.querySelector('main,.mp');U.st=(U.st||[]).concat([{t:U.tab,ek:U.ek,y:m?m.scrollTop:0,p:U.prev,d:U.pvD}]).slice(-6)}
function goBack(){var b=(U.st||[]).pop();if(!b){go('home','home');return}U.prev=b.p;if(b.ek)U.ek=b.ek;U.pvD=b.d;go(b.t,b.t==='home'?'home':'inl');var m=app.querySelector('main');if(m)m.scrollTop=b.y}
function go(t,dir){if(/^(home|spec|coach|goal|log|sess|clr)$/.test(t)&&dir!=='inl')U.st=[];U.tab=t;render(dir||'inr')}
function roll(){app.querySelectorAll('[data-n]').forEach(function(e,i){var n=+e.dataset.n,t0=performance.now()+650+i*120;e.textContent=0;(function f(t){var p=Math.min(1,Math.max(0,(t-t0)/450));e.textContent=Math.round(n*(1-Math.pow(1-p,3)));if(p<1&&e.isConnected)requestAnimationFrame(f)})(performance.now())})}
function toast(m){var o=app.querySelector('.toast');if(o)o.remove();var d=document.createElement('div');d.className='toast';d.setAttribute('role','status');d.textContent=m;app.append(d);setTimeout(function(){d.remove()},2600)}
function banner(e,x,b,ch){var o=app.querySelector('.pban');if(o)o.remove();var d=document.createElement('div');d.className='pban';d.setAttribute('role','status');d.innerHTML='<svg width="46" height="46" viewBox="0 0 46 46" aria-hidden="true"><circle cx="23" cy="23" r="23" fill="#14204A"/><path d="M23 33V14M14 22l9-9 9 9" fill="none" stroke="#FFC928" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg><div><b class="dp">'+(ch?'도전 성공 '+kg(e.name,x.w)+uN(e.name):'신기록 '+kg(e.name,x.w)+uN(e.name)+' × '+x.r)+'</b><span>'+esc(e.name)+(ch?', 세션을 마치면 스테이지가 열립니다':', 추정 1RM '+uR(e.name,b)+' → '+uR(e.name,eX(e.name,x.w,x.r))+uN(e.name))+'</span></div>';app.append(d);setTimeout(function(){d.remove()},3200)}
var T={end:0,tot:0,iv:0};
function rest(sec){T.tot=sec;T.end=Date.now()+sec*1000;clearInterval(T.iv);T.iv=setInterval(tick,250)}
function stopRest(){T.end=0;clearInterval(T.iv)}
function tick(){var l=Math.max(0,(T.end-Date.now())/1000),e=$('tm');if(l<=0){stopRest();if(U.tab==='sess'){render();toast('휴식 끝, 다음 세트로')}return}if(!e)return;var s=Math.ceil(l);e.querySelector('b').textContent=Math.floor(s/60)+':'+('0'+s%60).slice(-2);e.querySelector('.f').style.transform='scaleX('+Math.min(1,l/T.tot)+')';e.classList.toggle('beat',s<=3)}
/* ---------- 동작 ---------- */
function mark(i,j){var s=S.sess,e=s.ex[i],x=e.sets[j];if(!x.d&&!x.ch&&!x.w&&noW(e)){s.open=i;U.swap=null;render();var fw=$('fw');if(fw){fw.scrollIntoView({block:'center'});fw.focus()}toast('첫 세트 무게를 먼저 적어 주세요');return}U.fw=null;x.d=!x.d;if(x.d){if(!s.t1)s.t1=Date.now();s.tl=Date.now()}delete x.p;s.lt=x.d?{k:e.k,j:j}:null;U.sx=null;U.fx={set:i+'-'+j};U.swap=null;s.open=i;
 if(x.d){var b=Math.max(best(e.name,e.m),s.pb[e.name]||0),v=eX(e.name,x.w,x.r),pr=x.w>0&&b>0&&v>b+.01;if(pr){s.pb[e.name]=v;s.pr=(s.pr||0)+1;x.pr=1}
  var left=s.ex.some(function(q){return q.sets.some(function(z){return !z.d})});
  if(e.sets.every(function(z){return z.d})){U.fx.fin=i;var n=s.ex.findIndex(function(q,k){return k>i&&q.sets.some(function(z){return !z.d})});if(n<0)n=curI();if(n>=0){s.open=n;U.fx.open=n}}
  if(left)rest(restOf(e));else stopRest();save();render();if(x.ch)banner(e,x,b,1);else if(pr)banner(e,x,b)}
 else{if(x.pr){s.pr--;delete x.pr;delete s.pb[e.name]}stopRest();save();render()}}
function finish(){var s=S.sess,n=s.tl&&Date.now()-s.tl>2*36e5?s.tl:Date.now(),one=0,up={},sets=0,ex=0;s.ex.forEach(function(e){var d=e.sets.filter(function(x){return x.d});if(!d.length)return;ex++;if(e.one&&!s.dl&&/^원암/.test(e.name)&&d.length>=3){if(d.filter(function(x){return x.r>=CN[S.step-1]}).length>=3){S.stepOk++;one=S.stepOk>=2?2:1;if(one===2){S.stepOk=0;if(S.step<5)S.step++;else one=3}}else S.stepOk=0}var ch=d.filter(function(x){return x.ch});if(ch.length)S.logs.push({ts:n-1,k:s.key,ex:e.name,i:'T',sets:ch.map(function(x){return[x.w,x.r]})});d=d.filter(function(x){return !x.ch});sets+=ch.length;if(!d.length)return;sets+=d.length;var l={ts:n,k:s.key,ex:e.name,sets:d.map(function(x){var p=x.p||(e.i==='S'?7:0);return p?[x.w,x.r,p]:[x.w,x.r]})};if(s.dl)l.dl=1;if(e.m)l.m=e.m;if(e.orig)l.o=e.orig;else if(e.i)l.i=e.i;S.logs.push(l);var k=specOf(e.orig||e.name);if(k)up[k]=(up[k]||0)+d.length});
 if(!sets)return;var gl=[];S.goals.forEach(function(g){var mx=0;s.ex.forEach(function(e){if(e.name===g.ex)e.sets.forEach(function(x){if(x.d)mx=Math.max(mx,x.w)})});var a=stg(g).filter(function(w){return w<=mx+.06&&w>g.at}).pop();if(a){g.at=a;gl.push({ex:g.ex,w:a,boss:a>=g.to-.001,nx:stg(g).filter(function(w){return w>a})[0]});if(S.chal&&S.chal.ex===g.ex&&S.chal.w<=a)S.chal=null}});if(S.cyc.indexOf(s.key)<0)S.cyc.push(s.key);var all=S.cyc.length>=5;if(all){S.cyT=(S.cyT||0)+1;S.cyc=[];S.cycN=S.dl?0:(S.cycN||0)+1;S.dl=0;S.dlNo=0}S.armTurn++;var mn7=Math.max(1,Math.round(((s.tl||n)-(s.t1||s.t0))/60000)+2);if(s.t1&&sets>=8&&!s.dl)S.dur=(S.dur||[]).concat([[n,mn7,s.est||S.mins]]).slice(-12);U.res={k:s.key,sets:sets,ex:ex,min:mn7,one:one,pr:s.pr||0,up:up,cyc:all,goals:gl};S.sess=null;stopRest();save();go('clr','inr')}
function start(k){if(!S.sess){var b=build(k);if(!b.ex.length){toast('이 조건에서 할 수 있는 운동이 없습니다');return}S.sess=Object.assign(b,{t0:Date.now(),pb:{},open:0,dl:S.dl?1:0});if(b.nsw||b.drop.length)setTimeout(function(){toast((b.nsw?b.nsw+'개를 비슷한 운동으로 바꿨습니다. ':'')+(b.drop.length?b.drop.length+'개는 뺐습니다.':''))},300)}save();go('sess')}
function useAlt(i,a){var s=S.sess,e=s.ex[i],o=e.orig||e.name,ow=(BASE[o]||[0])[0],h=last(o);if(h)ow=h.sets[0][0];var dn=e.sets.filter(function(x){return x.d}),n=JSON.parse(JSON.stringify(e));n.sets=e.sets.filter(function(x){return !x.d});if(!n.sets.length)return;
 if(a[0]===o){n.name=o;if(isArm(o))n.m=exOf(o,'');n.one=/^원암/.test(o);delete n.orig;delete n.sim;var w=ow,r=h?h.sets[0][1]:(BASE[o]||[0,10])[1];n.sets=n.sets.map(function(){return{w:w,r:r,d:false}})}else setTo(n,a,o,ow);
 var at=i;n.k=o+'-'+Date.now();if(dn.length){e.sets=dn;s.ex.splice(i+1,0,n);at=i+1}else s.ex[i]=n;if(U.keep){if(a[0]===o)delete S.pref[o];else S.pref[o]=a[0]}s.open=at;U.swap=null;U.fx={nw:at,open:at};save();render();toast(U.keep?'다음에도 '+a[0]+' 운동으로 진행합니다':a[0]+' 운동으로 바꿨습니다')}
/* 팔씨름 도구 바꾸기: 같은 트랙이라 대체가 아니라 그 도구의 기록으로 이어 간다 */
function setArm(i,tool,keep){var s=S.sess,e=s.ex[i],t=trackOf(e.orig||e.name),v=ATL[t].filter(function(x){return x[0]===tool})[0];if(!v)return;if(!okTool(tool)){toast(plc().n+'에는 '+v[1]+' 도구가 없습니다. 홈의 조건에서 켜 주세요');return}
 if(keep){S.at=S.at||{};S.at[t]=tool}var dn=e.sets.filter(function(x){return x.d}),n=JSON.parse(JSON.stringify(e)),h=last(v[2]);['orig','sim','est','guess','wy','up'].forEach(function(k){delete n[k]});n.name=v[2];n.arm=true;n.sets=e.sets.filter(function(x){return !x.d}).map(function(){return{w:h?h.sets[0][0]:0,r:h?h.sets[0][1]:10,d:false}});load(n);n.k=v[2]+'-'+Date.now();var at=i;if(dn.length){e.sets=dn;s.ex.splice(i+1,0,n);at=i+1}else s.ex[i]=n;s.open=at;U.swap=null;U.fw=null;U.fx={open:at};save();render();toast(v[2]+(keep?'로 바꿨습니다. 다음에도 이 도구로 합니다':'로 바꿨습니다'))}
/* 단위를 바꾸면 아직 안 한 세트만 그 단위의 가까운 칸으로 맞춘다 */
function uSes(n){if(S.sess)S.sess.ex.forEach(function(e){if(n&&e.name!==n)return;delete e.wy;e.sets.forEach(function(x){if(!x.d&&!x.ch)x.w=uFit(e.name,x.w)})})}
function deco(){var f=[['do','도현','각지고 굵은 간판 글씨'],['jua','주아','둥글고 부드러운 글씨'],['han','검은고딕','가장 무거운 제목 글씨'],['pre','프리텐다드','지금까지 쓰던 기본 글씨']],m={do:"'Do Hyeon'",jua:"'Jua'",han:"'Black Han Sans'",pre:'var(--body);font-weight:800'};
 $('dg').innerHTML='<h2 id="dgt">설정</h2><div class="sh">화면</div>'+seg('theme',[['auto','기기 따라'],['light','라이트'],['dark','다크']],S.theme,'화면 밝기')+(S.theme==='dark'?'':'<div class="rt">라이트인데 어둡게 나올 때</div>'+seg('lx',[['auto','자동'],['on','보정 켜기'],['off','끄기']],S.lx,'라이트 색 보정'))+(document.fullscreenEnabled?'<button class="sb" data-a="full">'+(document.fullscreenElement?'전체 화면 끝내기':'전체 화면으로 보기')+'</button>':'')+'<div class="sh" style="margin-top:10px">무게 단위</div>'+uSeg('un',S.un||'kg','무게 단위')+'<p class="fn">모든 운동에 적용됩니다. 케이블만 lb처럼 섞어 쓰려면 운동 화면의 단위 버튼에서 따로 바꾸세요.</p><div class="sh" style="margin-top:10px">제목과 숫자 글꼴</div>'+f.map(function(x){return '<button class="fo" data-a="font" data-i="'+x[0]+'" aria-pressed="'+(S.font===x[0])+'"><span style="font-family:'+m[x[0]]+'">'+x[1]+' 100kg<small>'+x[2]+'</small></span><i></i></button>'}).join('')+'<label class="ck" style="border-top:1px solid var(--fill);min-height:56px"><input type="checkbox" id="fxck"'+(S.fx?' checked':'')+'>움직임 효과 켜기</label>'+bkUI()+appUI()+'<button class="btn" data-a="close" style="margin-top:6px">완료</button>'}
function same(a){return [].filter.call(app.querySelectorAll('[data-a="'+a.a+'"]'),function(e){return Object.keys(a).every(function(k){return e.dataset[k]===a[k]})})[0]}
function tapFx(d){if(quiet())return;var e=same(d);if(!e||e.matches('.r,.set,.pl,.btn'))return;e.animate([{transform:'scale(.9)'},{transform:'scale(1.05)'},{transform:'none'}],{duration:220,easing:'cubic-bezier(.2,.8,.2,1)'})}
document.addEventListener('touchstart',function(){},{passive:true});
var HT=0;function hold(){clearTimeout(HT);clearInterval(HT)}
document.addEventListener('pointerdown',function(ev){var b=ev.target.closest('[data-d]');if(!b)return;var d=Object.assign({},b.dataset);hold();HT=setTimeout(function(){HT=setInterval(function(){act(d)},110)},420)});['pointerup','pointercancel','blur'].forEach(function(n){addEventListener(n,hold)});
document.addEventListener('click',function(ev){var b=ev.target.closest('[data-a]');if(!b)return;var d=Object.assign({},b.dataset),t=U.tab;
 if(!quiet()&&(d.a==='trk'&&S.pick[d.k].indexOf(d.t)>=0||d.a==='skip'||d.a==='pdel')){var it=b.closest('.it');if(it){it.animate([{},{opacity:0,transform:'translateX(-40px)'}],{duration:160,easing:'ease-in',fill:'forwards'}).onfinish=function(){act(d)};return}}
 act(d);if(U.tab===t)tapFx(d)});
function act(d){var i=+d.i,p;
 switch(d.a){
 case'tab':if(U.tab!==d.i){U.nv=d.i;go(d.i,d.i==='home'?'home':'inr')}break;
 case'cond':here();U.ren=0;go('cond');break;case'condp':here();U.pvD=0;U.prev=nextKey();go('prev');break;
 case'conds':p=adapt(S.sess.ex);S.sess.ex=p.ex;if(!p.ex.length){S.sess=null;stopRest();save();go('home','home');toast('할 수 있는 운동이 없어 세션을 닫았습니다');break}S.sess.open=curI();save();go('sess');toast(p.drop.length?p.drop.length+'개를 빼고 적용했습니다':'조건을 적용했습니다');break;
 case'pid':if(S.pid!==d.i){S.pid=d.i;U.ren=0;U.fx={pid:1};save();render()}break;
 case'tool':p=plc().t;if(p.indexOf(d.i)>=0)p.splice(p.indexOf(d.i),1);else p.push(d.i);p.sort(function(a,b){return TL.indexOf(a)-TL.indexOf(b)});save();render();break;
 case'mx':p=plc();p.mx=uN()==='lb'?Math.max(0,Math.min(60,uK('',Math.round(uV('',p.mx||0)/5)*5+5*d.d))):Math.max(0,Math.min(60,Math.round((p.mx||0)/2)*2+2*d.d));U.fx={mx:+d.d};save();render();break;
 case'ren':U.ren=1;render();$('pn').focus();$('pn').select();break;case'rens':p=$('pn').value.trim();if(p)plc().n=p;U.ren=0;save();render();break;
 case'padd':p='p'+Date.now();S.places.push({id:p,n:'새 장소',t:['db','bench'],mx:0});S.pid=p;U.ren=1;U.fx={pid:1};save();render();$('pn').focus();$('pn').select();break;
 case'pdel':S.places=S.places.filter(function(q){return q.id!==S.pid});S.pid=S.places[0].id;U.ren=0;save();render();break;
 case'dlc':S.dl=+d.i?1:0;S.dlNo=S.dl?0:1;if(reSess())toast('진행 중인 세션은 그대로이고 다음 세션부터 적용됩니다');save();render();break;
 case'stt':p=S.st.indexOf(d.i);if(p>=0)S.st.splice(p,1);else S.st.push(d.i);S.stD=new Date().toDateString();save();render();break;
 case'lv':U.lv=d.i;U.fx={cal:1,log:1};render();break;case'mo':U.mo+=i;U.day=null;U.fx={cal:1};render();p=app.querySelector('.cal');if(p&&!quiet())p.animate([{transform:'translateX('+(i*50)+'px)',opacity:0},{transform:'none',opacity:1}],{duration:240,easing:'cubic-bezier(.2,.8,.2,1)'});break;
 case'rec':U.rn2=U.rn2===d.i?null:d.i;U.rx=null;U.fx={rec:1};render();break;case'tome':U.nv='log';U.lv='me';U.rn2='Squat';go('log');break;
 case'bw':S.bw=Math.max(40,Math.min(150,uK('',Math.round(uV('',S.bw||70))+ +d.d)));U.fx={bw:+d.d};save();render();break;
 case'pgo':var pk=S.sess.ex[i].k;U.po=U.po===pk?null:pk;render();break;case'rdt':U.rd=U.rd===U.rn2?null:U.rn2;U.rx=null;render();break;
 case'pm':p=par(U.tab==='sess'?S.sess.ex[S.sess.open].name:U.rn2);S.pm=S.pm||{};S.pm[p]=d.i;cust(p).forEach(function(k){delete S.rl[k]});if(U.tab!=='sess')reSess();save();render();break;
 case'pg':S.pg=d.i;S.pm={};S.rl={};reSess();save();render();toast(d.i==='rec'?'운동별 추천 방식으로 맞췄습니다':(d.i==='safe'?'모든 운동을 ':'팔씨름을 뺀 운동을 ')+PM[d.i]+' 방식으로 맞췄습니다');break;
 case'rlo':U.rx=d.t;render();break;case'rlx':delete S.rl[d.t];save();render();break;
 case'rl':S.rl=S.rl||{};p=d.t.split('|');var rq=rule(p[0],p[1],(nextLoad(p[0],p[1])||{}).w),ru=S.rl[d.t]=Object.assign({},S.rl[d.t]);if(d.f==='hi')ru.hi=Math.max(rq.lo,Math.min(30,rq.hi+ +d.d));else if(d.f==='rp')ru.rp=Math.max(6,Math.min(10,rq.rp+ +d.d));else{var sl=uN(p[0]),sz=sl==='lb'?[1,2.5,5,10,20]:[.5,1.25,2,2.5,5,10],sv=uV(p[0],rq.st),si=0;sz.forEach(function(z,k){if(Math.abs(z-sv)<Math.abs(sz[si]-sv))si=k});ru.st=uK(p[0],sz[Math.max(0,Math.min(sz.length-1,si+ +d.d))]);ru.su=sl}U.fx={rl:d.f,dir:+d.d};save();render();break;
 case'rpe':p=S.sess;var re=p.ex.filter(function(q){return q.k===p.lt.k})[0];if(re){var rs=re.sets[p.lt.j];rs.p=rs.p===i?0:i;save();render()}break;
 case'dl':U.lv='ex';U.log=d.i;U.fx={log:1};render();p=app.querySelector('.it.cur');if(p)p.scrollIntoView({block:'center'});break;
 case'day':U.day=d.i;render();p=app.querySelector('.cal .sel u');if(p&&!quiet())p.animate([{transform:'scale(.75)'},{transform:'scale(1.15)'},{transform:'none'}],{duration:260});break;
 case'gid':U.gid=i;U.gf=null;U.fx={go:1};render();break;
 case'chal':p=goalCur();S.chal={ex:p.ex,w:nxt(p)};save();render();toast(chkOf(p.ex)+' 세션 첫 세트로 넣었습니다');break;case'chx':S.chal=null;save();render();break;
 case'chf':p=S.sess.ex[i];p.sets=p.sets.filter(function(x){return !x.ch});S.chal=null;if(!p.sets.length)S.sess.ex.splice(i,1);if(!S.sess.ex.length){S.sess=null;save();go('home','home')}else{S.sess.open=curI();save();render()}toast('괜찮습니다. 준비도가 차면 다시 도전하세요');break;
 case'gadd':U.gf=U.gf&&!U.gf.id?null:newG('Squat');U.fx={gf:1};render();break;case'gedit':p=goalCur();U.gf=U.gf&&U.gf.id?null:Object.assign({},p);U.fx={gf:1};render();break;
 case'gex':U.gf=newG(d.i);render();break;
 case'gst':p=U.gf;var gl=uN(p.ex)==='lb',g1=gl?5/LBS:2.5;if(d.f==='step')p.step=d.d>0?g1*2:g1;else if(d.f==='bw')p.bw=Math.max(40,uK(p.ex,Math.round(uV(p.ex,p.bw))+ +d.d));else p[d.f]=uStep(p.ex,p[d.f],g1,+d.d);if(p.to<=p.from+.05)p.to=uK(p.ex,uV(p.ex,p.from+g1));U.fx={gs:d.f,dir:+d.d};render();break;
 case'gsave':p=U.gf;var og=S.goals.filter(function(g){return g.id===p.id})[0];if(og){Object.assign(og,p);og.at=Math.max(p.from,Math.min(og.at,p.to))}else{p.id=Date.now();p.at=p.from;S.goals.push(p)}U.gid=p.id;U.gf=null;U.fx={go:1};save();go('goal','inr');toast(og?'목표를 고쳤습니다':'새 목표를 시작합니다');break;
 case'gdel':S.goals=S.goals.filter(function(g){return g.id!==U.gf.id});if(S.chal&&S.chal.ex===U.gf.ex)S.chal=null;U.gf=null;U.gid=null;save();render();break;

 case'back':if(U.tab==='sess')go('home','home');else goBack();break;
 case'home':go('home','home');break;
 case'deco':deco();$('dg').showModal();break;case'close':$('dg').close();render();break;
 case'font':S.font=d.i;save();render();deco();break;
 case'mins':S.mins=i;save();render();break;
 case'prev':here();U.pvD=U.tab==='coach'&&S.draft?1:0;U.prev=d.i;go('prev');break;case'start':start(nextKey());break;case'dayoff':var rd0=dStr(Date.now());S.rs=isRest()?S.rs.filter(function(x){return x!==rd0}):(S.rs||[]).concat([rd0]).slice(-60);save();render();break;case'startp':start(U.prev);break;
 case'open':S.sess.open=i;U.swap=null;U.sx=null;U.fw=null;U.fx={open:i};save();render();break;case'sx':U.swap=null;U.sx=U.sx===d.i?null:d.i;U.fx={sx:1};render();var pa=app.querySelector('.alt');if(pa)pa.scrollIntoView({block:'nearest',behavior:quiet()?'auto':'smooth'});break;
 case'set':mark(i,+d.j);break;
 case'nextset':p=curI();mark(p,S.sess.ex[p].sets.findIndex(function(x){return !x.d}));break;
 case'adj':var e=S.sess.ex[i],st=d.f==='r'?(e.m==='iso'?5:1):unit(e.name);e.sets.forEach(function(x){if(!x.d)x[d.f]=d.f==='r'?Math.max(1,x.r+st*d.d):uStep(e.name,x.w,st,+d.d)});U.fx={adj:d.f,dir:+d.d};save();render();break;
 case'rest':if(!i)stopRest();else{var tb=app.querySelector('#tm b');if(tb&&!quiet())tb.animate([{transform:'translateY('+(i>0?10:-10)+'px)',opacity:.3},{transform:'none',opacity:1}],{duration:200,easing:'ease-out'});T.end+=i*1000;T.tot=Math.max(T.tot,(T.end-Date.now())/1000)}if(T.end)tick();else render();break;
 case'xo':U.xo=U.xo===d.t?null:d.t;render();break;
 case'xm':S.xm=S.xm||{};S.xm[d.t]=d.i;U.xo=null;var xk=d.t.split('|');ATL[xk[0]].forEach(function(v){if(S.rl)delete S.rl[v[2]+'|'+xk[1]]});if(U.tab==='sess'){p=S.sess.ex[S.sess.open];['wy','up','guess'].forEach(function(k){delete p[k]});U.fw=null;load(p)}else reSess();save();render();toast(XM[d.i][0]+' 방식으로 바꿨습니다'+(U.tab==='sess'?'. 다음에도 이 방식으로 합니다':''));break;
 case'un':S.un=d.i;S.ux={};uSes();save();render();deco();break;
 case'ux':p=U.tab==='sess'?S.sess.ex[S.sess.open].name:U.rn2;S.ux=S.ux||{};if(d.i===(S.un||'kg'))delete S.ux[p];else S.ux[p]=d.i;uSes(p);save();render();break;
 case'bwx':p=S.sess.ex[i];S.bwx=S.bwx||{};S.bwx[p.name]=1;p.sets.forEach(function(x){if(!x.d)x.w=0});U.fw=null;save();render();break;
 case'at':if(U.tab==='sess'){setArm(S.sess.open,d.i,1);break}S.at=S.at||{};p=ATL[U.tx].filter(function(v){return v[0]===d.i})[0];S.at[U.tx]=d.i;reSess();save();render();if(!okTool(d.i))toast(plc().n+'에는 '+p[1]+' 도구가 없습니다. 홈의 조건에서 켜 주세요');break;
 case'swap':if(U.swap===i){U.swap=null;render();break}U.sx=null;U.swap=i;U.why='place';U.keep=false;render();var al=app.querySelector('.alt');if(al)al.scrollIntoView({block:'nearest',behavior:quiet()?'auto':'smooth'});break;case'why':U.why=d.i;render();break;
 case'pick':var c=S.sess.ex[i],o=c.orig||c.name,a=[[o,toolOf(o),'',1]].concat(altAll(o)).filter(function(x){return x[0]===d.n})[0];if(a&&isArm(o)&&isArm(d.n))setArm(i,a[1],U.keep);else if(a)useAlt(i,a);break;
 case'skip':p=S.sess.ex[i];var kd=p.sets.filter(function(x){return x.d});if(kd.length)p.sets=kd;else S.sess.ex.splice(i,1);U.swap=null;if(!S.sess.ex.length){S.sess=null;stopRest();save();go('home','home');break}S.sess.open=curI();save();render();toast('오늘은 건너뜁니다');break;
 case'more':var mx=S.sess&&S.sess.ex[+d.i];if(mx&&!mx.xs){mx.xs=1;var ml=mx.sets[mx.sets.length-1];mx.sets.push({w:ml.w,r:rule(mx.name,mx.i||'',ml.w).lo,d:false});mx.n=mx.sets.length;U.open=+d.i;save();render()}break;case'finish':finish();break;
 case'add':U.add=U.add===d.i?null:d.i;U.fx={add:1};render();break;
 case'trk':p=S.pick[d.k];var q=p.indexOf(d.t);if(q>=0)p.splice(q,1);else{if(d.k==='sbd'){if(d.t==='균형 합계')p.length=0;else if(p.indexOf('균형 합계')>=0)p.splice(p.indexOf('균형 합계'),1)}if(p.length<SPEC[d.k].max)p.push(d.t)}U.add=null;save();render();break;
 case'tup':p=S.pick[d.k];p.splice(i-1,0,p.splice(i,1)[0]);save();render();break;case'sup':S.specOrder.splice(i-1,0,S.specOrder.splice(i,1)[0]);save();render();break;
 case'one':here();go('one');break;case'ok1':S.stepOk=0;if(S.step<5){S.step++;reSess();toast(S.step+'단계가 열렸습니다')}else toast('One-arm Chin-up 달성');save();render();break;case'down1':S.step--;S.stepOk=0;reSess();save();render();break;
 case'log':U.log=U.log===d.i?null:d.i;U.fx={log:1};render();break;
 case'wipe':S.wiped=1;S.logs=S.logs.filter(function(l){return !l.s});S.cyc=S.cyc.filter(function(k){return S.logs.some(function(l){return l.k===k})});save();render();toast('예시 기록을 지웠습니다');break;
 
 case'trx':U.tx=U.tx===d.i?null:d.i;U.fx={tx:1};render();break;case'fq':S.fq[d.t]=Math.max(1,Math.min(fmax(d.t),fqOf(d.t,+d.r)+ +d.d));U.fx={fq:d.t,dir:+d.d};save();render();break;case'md':S.md[U.tx]=d.i;save();render();break;
 case'rn':U.rn=U.prev;render();p=$('rn');p.scrollIntoView({block:'center'});p.focus();p.select();break;case'rns':p=$('rn').value.trim();S.nm=S.nm||{};if(p)S.nm[U.prev]=p;else delete S.nm[U.prev];if(S.sess&&S.sess.key===U.prev)S.sess.name=sName(U.prev);U.rn=null;save();render();toast(p?'이름을 바꿨습니다':'원래 이름으로 되돌렸습니다');break;
 case'theme':S.theme=d.i;save();render();deco();break;case'lx':S.lx=d.i;save();render();deco();break;case'full':if(document.fullscreenElement)document.exitFullscreen();else document.documentElement.requestFullscreen().catch(function(){toast('이 기기에서는 전체 화면을 쓸 수 없습니다')});$('dg').close();break;default:act2(d)}
}
function recIn(t){var d=t.dataset,n=d.n,v=t.value===''?null:Math.max(+t.min,Math.min(+t.max,parseFloat(t.value.replace(',','.'))));if(v!=null&&!isFinite(v))return;if(v!=null&&d.f==='w')v=uK(n,v);S.rec=S.rec||{};var q=S.rec[n]=S.rec[n]||{},o=q[d.t]=q[d.t]||{};o[d.f]=v;
 if(o.w!=null){if(!o.r){o.r=1;var a=$('r-'+d.t+'r');if(a&&a!==t)a.value=1}if(!o.p){o.p=10;var b=$('r-'+d.t+'p');if(b&&b!==t)b.value=10}}else if(d.f==='w')delete q[d.t];
 q.my=1;q.ts=Date.now();if(!q.b&&!q.l)delete S.rec[n];save();var z=$('rout');if(z)z.innerHTML=recOut(n);var it=t.closest('.it');if(it){it.querySelector('.r .t span').textContent=(cust(n).length?'직접 설정':PM[pmOf(n)])+', '+recS(n);var tt=tm(n);it.querySelector('.r .v').innerHTML=tt?(isW(n)?'+':'')+uR(n,tt.v)+'<small>'+uN(n)+'</small>':''}}
document.addEventListener('focusin',function(e){if(e.target.dataset&&e.target.dataset.n&&e.target.type==='number')e.target.select()});
document.addEventListener('input',function(e){if(e.target.id==='fw'){var fe=S.sess&&S.sess.ex[+e.target.dataset.x],fv=Math.max(0,Math.min(1100,parseFloat(e.target.value)||0));if(fe){fv=uK(fe.name,fv);U.fw=fe.k;delete fe.guess;fe.sets.forEach(function(x){if(!x.d&&!x.ch)x.w=fv});save()}return}if(e.target.type==='number'&&e.target.dataset.n)recIn(e.target);});
document.addEventListener('change',function(e){if(e.target.type==='number'&&e.target.dataset.n&&S.sess)reSess();if(e.target.id==='keep')U.keep=e.target.checked;if(e.target.id==='fxck'){S.fx=e.target.checked;save();render()}});

$('dg').addEventListener('click',function(e){if(e.target===this){this.close();render()}});
/* ---------- 저장: 이 기기의 브라우저에만 ---------- */
function save(){S.upd=Date.now();try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){if(!U.full){U.full=1;setTimeout(function(){toast('저장 공간이 부족합니다. 설정에서 백업해 주세요')},50)}}}
function stDoc(){return JSON.parse(JSON.stringify(S))}
/* 백업 파일에서 온 글자는 화면에 그대로 들어가므로 꺾쇠와 따옴표를 뺀다 */
function clean(v,d){d=d||0;if(d>12)return null;if(typeof v==='string')return v.replace(/[<>"`\\]/g,'').slice(0,600);if(typeof v==='number')return isFinite(v)?v:0;if(typeof v==='boolean'||v===null)return v;
 if(Array.isArray(v))return v.slice(0,50000).map(function(x){return clean(x,d+1)});
 if(typeof v==='object'){var o={};Object.keys(v).slice(0,2000).forEach(function(k){if(/^(__proto__|constructor|prototype)$/.test(k))return;o[k.replace(/[<>"`\\]/g,'').slice(0,120)]=clean(v[k],d+1)});return o}return null}
function kindOf(v){return Array.isArray(v)?'a':v===null?'n':typeof v}
function okPlan(r){return r&&typeof r==='object'&&r.plan&&ORDER.some(function(k){return Array.isArray(r.plan[k])})}
function fixRt(r){if(!okPlan(r))return null;var o={plan:{},notes:kindOf(r.notes)==='object'?r.notes:{},names:kindOf(r.names)==='object'?r.names:{},summary:typeof r.summary==='string'?r.summary:'',at:+r.at||Date.now(),ch:Array.isArray(r.ch)?r.ch.filter(function(c){return typeof c==='string'}):[]};
 ORDER.forEach(function(k){if(!Array.isArray(r.plan[k]))return;var L=r.plan[k].filter(function(x){return x&&typeof x.name==='string'&&x.name}).slice(0,12).map(function(x){return{name:x.name.slice(0,60),sets:Math.max(1,Math.min(10,Math.round(+x.sets)||3)),tag:['필수','유지','선택'].indexOf(x.tag)>=0?x.tag:'선택',arm:!!x.arm,i:/^[HVLS]$/.test(x.i)?x.i:'',why:typeof x.why==='string'?x.why.slice(0,24):''}});if(L.length)o.plan[k]=L});return okPlan(o)?o:null}
/* 불러오기: 아는 항목만, 형식이 맞을 때만 받는다. 이전 앱의 이름(ai)도 읽는다 */
function readBk(txt){var j;try{j=JSON.parse(txt)}catch(e){return null}if(!j||typeof j!=='object')return null;var d=clean(j.data||j);if(!d||typeof d!=='object')return null;
 if(d.ai&&!d.rt){d.rt=d.ai;d.useRt=d.useAI!==false}
 if(!Array.isArray(d.logs)&&!d.rec&&!d.rt&&!d.goals)return null;
 var o=JSON.parse(JSON.stringify(DEF));Object.keys(DEF).forEach(function(k){if(!(k in d)||k==='sess'||k==='draft'||k==='iv')return;var a=kindOf(DEF[k]),b=kindOf(d[k]);if(a===b||a==='n')o[k]=d[k]});
 o.rt=fixRt(d.rt);o.rtPrev=null;o.ps=1;o.useRt=!!(o.rt&&d.useRt);
 o.logs=(Array.isArray(d.logs)?d.logs:[]).filter(function(l){return l&&+l.ts>0&&typeof l.ex==='string'&&Array.isArray(l.sets)&&l.sets.length&&l.sets.every(function(z){return Array.isArray(z)&&z.every(function(n){return typeof n==='number'})})&&!l.s}).sort(function(a,b){return a.ts-b.ts});
 o.goals=o.goals.filter(function(g){return g&&CHK[g.ex]&&+g.to>0&&+g.from>=0&&+g.step>0}).map(function(g){g.at=+g.at||+g.from;return g});
 o.places=o.places.filter(function(p){return p&&typeof p.n==='string'&&Array.isArray(p.t)}).map(function(p){p.id=String(p.id);p.t=p.t.filter(function(t){return TL.indexOf(t)>=0});p.mx=+p.mx||0;return p});if(!o.places.length)o.places=JSON.parse(JSON.stringify(DEF.places));if(!o.places.some(function(p){return p.id===o.pid}))o.pid=o.places[0].id;
 ['arm','street','sbd'].forEach(function(k){o.pick[k]=(Array.isArray(o.pick[k])?o.pick[k]:[]).filter(function(t){return SPEC[k].tracks[t]}).slice(0,SPEC[k].max)});
 if(o.specOrder.slice().sort().join()!=='arm,sbd,street')o.specOrder=DEF.specOrder.slice();o.cyc=o.cyc.filter(function(k){return ORDER.indexOf(k)>=0});o.step=Math.max(1,Math.min(5,Math.round(o.step)||1));
 if([30,45,60,75,90].indexOf(o.mins)<0)o.mins=60;if(o.chal&&!CHK[o.chal.ex])o.chal=null;Object.keys(o.rec).forEach(function(n){if(kindOf(o.rec[n])!=='object')delete o.rec[n]});return o}
function bkName(){var d=new Date();return 'stage-gym-'+d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2)+'-'+('0'+d.getDate()).slice(-2)+'.json'}
function backup(){var b=new Blob([JSON.stringify({app:'stage-gym',v:1,at:Date.now(),data:stDoc()})],{type:'application/json'}),a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=bkName();document.body.append(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(a.href)},4000);S.bk=Date.now();save();deco();toast('백업 파일을 저장했습니다')}
function takeBk(f){if(!f)return;if(f.size>2e7){U.imp={e:'파일이 너무 큽니다.'};deco();return}var r=new FileReader();r.onload=function(){var o=readBk(String(r.result));U.imp=o?{o:o}:{e:'이 앱의 백업 파일이 아니거나 깨진 파일입니다.'};deco();var q=$('impb');if(q)q.scrollIntoView({block:'center'})};r.readAsText(f)}
function bkUI(){var m=U.imp,und=null;try{und=localStorage.getItem(KEY+'-undo')}catch(e){}
 return '<div class="sh" style="margin-top:10px">기록 보관</div><p class="fn">기록은 이 기기의 브라우저에만 저장됩니다. 브라우저 데이터를 지우거나 폰을 바꾸면 사라지니 가끔 백업해 주세요.'+(S.bk?' 마지막 백업은 '+day(S.bk)+'입니다.':'')+'</p><div class="cbs" style="margin:8px 0 0"><button class="cb" data-a="bk"><span>백업 파일 저장</span></button><label class="cb" tabindex="0" id="impl"><span>파일 불러오기</span><input type="file" id="imp" accept=".json,application/json" hidden></label></div>'
 +(m?'<div class="box" id="impb" style="margin-top:8px">'+(m.e?m.e:'운동 기록 '+m.o.logs.length+'개, 목표 '+m.o.goals.length+'개'+(m.o.rt?', 맞춤 루틴':'')+'이 들어 있습니다. 불러오면 지금 내용을 대신합니다.<button class="btn" data-a="impok" style="margin:12px 0 5px">불러오기</button>')+'<button class="sb" data-a="impno">'+(m.e?'닫기':'취소')+'</button></div>':und?'<button class="sb" data-a="impun">불러오기 전으로 되돌리기</button>':'')}
/* ---------- 앱 설치와 오프라인 ---------- */
var INS=null;addEventListener('beforeinstallprompt',function(e){e.preventDefault();INS=e});addEventListener('appinstalled',function(){INS=null;toast('홈 화면에 설치했습니다')});
function appUI(){var sa=matchMedia('(display-mode:standalone)').matches||navigator.standalone;return sa?'':'<div class="sh" style="margin-top:10px">앱으로 쓰기</div>'+(INS?'<button class="sb" data-a="ins">홈 화면에 설치</button>':'<p class="fn">브라우저 메뉴에서 "홈 화면에 추가"를 누르면 앱처럼 열리고 인터넷이 없어도 됩니다.</p>')}
if('serviceWorker' in navigator)addEventListener('load',function(){navigator.serviceWorker.register('sw.js').catch(function(){})});
if(navigator.storage&&navigator.storage.persist)navigator.storage.persist().catch(function(){});
/* ---------- 부위와 세트 수 ---------- */
var PT={chest:'가슴',upchest:'윗가슴',delt:'어깨',rear:'후면 어깨',lat:'광배',upper:'등 상부',bi:'이두',tri:'삼두',quad:'앞허벅지',ham:'뒤허벅지',core:'코어',arm:'팔씨름',fore:'전완'};
var TGT={chest:9,upchest:3,delt:3,rear:3,lat:10,upper:6,bi:5,tri:6,quad:9,ham:5,core:3};
function pOf(n){if(isArm(n))return 'arm';if(/Towel|Hang$|Hold|Reverse (Wrist )?Curl|Wrist Curl/i.test(n))return 'fore';
 if(/Leg Curl|Deadlift|RDL|Good Morning|Back Extension|Superman/i.test(n))return 'ham';if(/Squat|Leg (Press|Extension)/i.test(n))return 'quad';
 if(/Crunch|Leg Raise|Knee Raise|Plank|Rollout|Sit-?up/i.test(n))return 'core';if(/Face Pull|Rear Delt|Reverse (Pec|Fly|Cable Fly)|Y Raise/i.test(n))return 'rear';
 if(/원암|Pull-?up|Chin-?up|Pull-?down|Pull-?over/i.test(n))return 'lat';if(/Row/i.test(n))return 'upper';if(/Pushdown|Tricep|Skull|Overhead .*Extension|Kickback|Diamond|Close-grip Bench/i.test(n))return 'tri';
 if(/Curl/i.test(n))return 'bi';if(/Incline|Low-to-High|Decline Push/i.test(n))return 'upchest';if(/Lateral|Shoulder|Overhead Press|Pike|Upright/i.test(n))return 'delt';return 'chest'}
/* 한 세트가 채우는 부위. 보조로 쓰이는 부위는 반만 센다 */
function crd(n){var p=pOf(n),o={};o[p]=1;if(p==='chest'||p==='upchest')o.tri=.5;if(p==='delt')o.tri=.3;if(p==='lat'&&!/over/i.test(n))o.bi=.5;if(p==='upper')o.lat=.4;if(/^(Squat|Pause Squat)/.test(n))o.ham=.3;if(/^Deadlift/.test(n)){o.upper=.4;o.quad=.3}return o}
function tally(L,o){L.forEach(function(e){var c=crd(e.orig||e.name),n=e.n||e.sets;for(var p in c)o[p]=(o[p]||0)+c[p]*n});return o}
function wants(){var w=((S.prof||{}).want||[]),f=((S.prof||{}).focus||[])[0]||'',o={};Object.keys(TGT).forEach(function(p){var t=TGT[p]*(/근비대/.test(f)?1.15:/스트렝스/.test(f)?.8:1);if(w.indexOf(PT[p])>=0)t=Math.max(t*1.5,t+3);o[p]=Math.round(t)});return o}
/* ---------- 루틴 빌더 ---------- */
var POOL={chest:['DB Bench Press','Pec Deck','Machine Chest Press'],upchest:['Incline DB Press','Incline Barbell Press','Cable Fly Low-to-High'],delt:['Seated DB Shoulder Press','DB Lateral Raise','Machine Shoulder Press'],rear:['Face Pull','Reverse Pec Deck','Rear Delt DB Fly'],lat:['Lat Pulldown','Machine Pulldown','Pull-up'],upper:['Seated Cable Row','Barbell Row','Chest-supported DB Row'],bi:['EZ-bar Curl','Hammer Curl','DB Curl'],tri:['Rope Pushdown','Overhead Cable Extension','EZ-bar Skull Crusher'],quad:['Leg Extension','Front Squat','Hack Squat'],ham:['RDL','Lying Leg Curl','DB RDL'],core:['Cable Crunch','Hanging Leg Raise','Lying Leg Raise']};
/* 막히는 구간마다 도움이 되는 보조 운동 */
var WK={'Squat':[['바닥에서 올라올 때','바닥',['Front Squat','Leg Extension']],['중간에서 멈춤','중간',['Hack Squat','Leg Extension']],['상체가 앞으로 숙여짐','상체 버티기',['Barbell Row','RDL']]],
'Bench Press':[['가슴에서 뗄 때','가슴 출발',['Incline DB Press','DB Bench Press']],['중간에서 멈춤','중간',['Incline Barbell Press','Seated DB Shoulder Press']],['끝에서 팔을 펼 때','락아웃',['Close-grip Bench Press','Overhead Cable Extension']]],
'Deadlift':[['바닥에서 뗄 때','바닥 출발',['Leg Press','Front Squat']],['무릎을 지날 때','무릎',['RDL','Barbell Row']],['끝에서 몸을 펼 때','락아웃',['RDL','Back Extension']]],
'Weighted Chin-up':[['매달려 시작할 때','시작',['Lat Pulldown','Machine Pulldown']],['턱을 넘길 때','꼭대기',['Seated Cable Row','Hammer Curl']]],
'Weighted Pull-up':[['매달려 시작할 때','시작',['Lat Pulldown','Machine Pulldown']],['턱을 넘길 때','꼭대기',['Chest-supported DB Row','Seated Cable Row']]],
'Weighted Dips':[['바닥에서 올라올 때','바닥',['Incline DB Press','DB Bench Press']],['끝에서 팔을 펼 때','락아웃',['Rope Pushdown','Close-grip Bench Press']]]};
var NONE='잘 모르겠음';
function mainsNow(){var o=[];S.specOrder.forEach(function(sp){if(sp==='arm')return;S.pick[sp].forEach(function(t){(LIFT[t]||[]).forEach(function(x){if(WK[x]&&o.indexOf(x)<0)o.push(x)})})});return o}
function planNames(){var o=[];ORDER.forEach(function(k){items(k).forEach(function(x){if(!x.arm&&!/^원암/.test(x.name)&&!CHK[x.name]&&o.indexOf(x.name)<0)o.push(x.name)})});return o}
function startIv(){var P=S.prof||{},q=[{id:'focus',q:'이번 블록의 초점은?',o:['근비대 위주','균형 있게','스트렝스 위주']}];
 mainsNow().slice(0,4).forEach(function(x){q.push({id:'wk:'+x,q:x+', 어디서 막히나요?',o:WK[x].map(function(w){return w[0]}).concat([NONE])})});
 q.push({id:'want',q:'더 키우고 싶은 부위는?',o:Object.keys(TGT).map(function(p){return PT[p]}),m:1});
 var av=(P.avoid||[]),nm=av.concat(planNames().filter(function(n){return av.indexOf(n)<0})).slice(0,14);q.push({id:'avoid',q:'빼고 싶은 운동은?',o:nm,m:1});
 q.push({id:'mins',q:'한 번에 얼마나 운동하나요?',o:['45분','60분','75분','90분']});
 S.iv={qs:q,cur:0,ans:q.map(function(z){var d=z.id==='mins'?[S.mins+'분']:P[z.id]||[];return{sel:z.o.map(function(o,j){return d.indexOf(o)>=0?j:-1}).filter(function(j){return j>=0})}})};U.fx={iv:1};save();go('ask','inr')}
function ansT(q,a){return a.sel.map(function(j){return q.o[j]}).join(', ')}
V.ask=function(){var iv=S.iv;if(!iv)return hd('루틴 만들기','',1)+'</div><main></main>';
 return hd('루틴 만들기',(iv.cur+1)+' / '+iv.qs.length,1)+'</div><main>'+sec('','',iv.qs.map(function(q,i){var a=iv.ans[i],op=i===iv.cur,sn=i<iv.cur||(!op&&a.sel.length),x='';
  if(op)x=q.m?'<div class="chs">'+q.o.map(function(o,j){var on=a.sel.indexOf(j)>=0;return '<button class="chip" data-a="ivo" data-i="'+j+'" aria-pressed="'+on+'">'+(on?ck:'')+esc(o)+'</button>'}).join('')+'</div>':q.o.map(function(o,j){var on=a.sel.indexOf(j)>=0;return '<button class="op" data-a="ivo" data-i="'+j+'" aria-pressed="'+on+'"><i>'+(on?ck:'')+'</i>'+esc(o)+'</button>'}).join('');
  return row({l:sn&&!op?ck:i+1,k:'iv'+i,cls:op?'cur':sn?'done':'',a:op?'':'ivg',i:i,t:q.q,s:op?(q.m?'여러 개 고를 수 있고, 없으면 넘어가세요':'하나만 고릅니다'):a.sel.length?ansT(q,a):i<iv.cur?'건너뜀':'대기',x:x,xf:U.fx.iv})}))+'</main>'+btn('ivn',iv.cur>=iv.qs.length-1?'루틴 만들기':'다음')};
function onRt(r,f){var a=S.rt,u=S.useRt,n=S.nm;S.rt=r;S.useRt=true;S.nm={};try{return f()}finally{S.rt=a;S.useRt=u;S.nm=n}}
function onDraft(f){return onRt(S.draft,f)}
var NMS={'Squat':['바닥 탈출 작전','스쿼트 정복전','하체 대공사'],'Bench Press':['가슴 위 한 뼘','벤치 돌파구','밀어 올리기 결전'],'Deadlift':['바닥에서 뽑기','데드 대작전','무릎 위 돌파'],'Weighted Chin-up':['친업 바닥 뽑기','턱 걸고 버티기','등판 공사'],'Weighted Pull-up':['풀업 등반','철봉 점령전','등판 넓히기'],'Weighted Dips':['딥스 승부','락아웃 압박전','평행봉 결전'],'원암':['한 팔로 가는 길','원암 수련','외팔 등반'],arm:['손목 요새','팔씨름 도장','악수 금지의 날']};
/* 배치(sched)로 주력과 팔씨름을 놓고, 막히는 구간 → 모자란 부위 순으로 보조를 채운다. 시간 안에 드는 만큼만 */
function mkPlan(sh){var P=S.prof||{},s=sched(),plan={},cnt={},T=wants(),av=(P.avoid||[]).map(nk),str=/스트렝스/.test((P.focus||[])[0]||''),hyp=/근비대/.test((P.focus||[])[0]||''),all={},shut={};
 Object.keys(T).forEach(function(p){T[p]=Math.round(T[p]*Math.max(1,Math.min(1.7,S.mins/60*1.1)))});var it=function(n,sets,tag,o){return Object.assign({name:n,sets:sets,tag:tag,arm:false,i:'',why:''},o||{})},un=Object.keys(SPEC.arm.tracks).filter(function(t){return S.pick.arm.indexOf(t)<0});
 ORDER.forEach(function(k){s[k].forEach(function(e){all[e.x]=1})});
 ORDER.forEach(function(k,ix){var L=plan[k]=[];s[k].forEach(function(e){if(e.arm){L.push(it(e.name,{H:4,V:3,L:2}[e.i],'필수',{arm:true,i:e.i,why:e.t}));return}L.push(e.x==='원암'?it(e.name,3,'필수',{why:'원암 단계'}):it(e.name,e.i==='H'?(str?5:4):hyp&&e.i==='V'?4:3,'필수',{i:e.i,why:e.i==='H'?'오늘의 주력':'빈도'}))});
  var own={A:'Squat',B:'Bench Press',C:'Deadlift',E:'Weighted Dips'}[k];if(own&&!all[own]&&okName(own))L.push(it(own,own==='Weighted Dips'?2:3,own==='Weighted Dips'?'유지':'필수',{i:'V',why:own==='Weighted Dips'?'유지':'순환에 한 번'}));if(k==='D'&&!all['Weighted Pull-up']&&!all['Weighted Chin-up']&&okName('Weighted Chin-up'))L.push(it('Weighted Chin-up',3,'유지',{i:'V',why:'유지'}));
  var na=L.filter(function(x){return x.arm}).length;if(un.length&&na<2)L.push(it(armN(un[(sh+ix)%un.length]),na?2:3,na?'유지':'필수',{arm:true,why:un[(sh+ix)%un.length]}))});
 var has=function(k,n){return plan[k].some(function(x){return nk(x.name)===nk(n)})},ok=function(n){return av.indexOf(nk(n))<0&&okName(n)&&(cnt[n]||0)<2},full=function(k){return onRt({plan:plan,notes:{},names:{}},function(){return build(k).full})},put=function(k,n,sets,tag,why){plan[k].push(it(n,sets,tag,{why:why}));cnt[n]=(cnt[n]||0)+1};
 mainsNow().forEach(function(x){var a=(P['wk:'+x]||[])[0],w=WK[x].filter(function(q){return q[0]===a})[0];if(!w)return;var k=ORDER.filter(function(q){return s[q].some(function(e){return e.x===x&&e.i==='H'})})[0]||ORDER.filter(function(q){return s[q].some(function(e){return e.x===x})})[0];if(!k)return;var n=w[2].filter(function(q){return ok(q)&&!has(k,q)})[0];if(n)put(k,n,3,'필수',SHORT[x]+' '+w[1])});
 var areas=function(k){var a={};plan[k].forEach(function(x){if(!x.arm)a[area(x)]=1});var o=[];if(a.leg)o.push('quad','ham');if(a.push)o.push('chest','upchest','delt','tri');if(a.pull)o.push('lat','upper','rear','bi');return o},cur1=function(){var o={};ORDER.forEach(function(k){tally(plan[k],o)});return o};
 for(var rd=0;rd<6;rd++)ORDER.forEach(function(k,ix){if(shut[k]||plan[k].length>=9)return;if(full(k)>=S.mins){shut[k]=1;return}var c=cur1(),al=areas(k);if(rd)['bi','tri','rear','core'].forEach(function(p){if(al.indexOf(p)<0)al.push(p)});if(S.prof&&(P.want||[]).length)Object.keys(T).forEach(function(p){if((P.want||[]).indexOf(PT[p])>=0&&rd>1&&al.indexOf(p)<0&&!/quad|ham/.test(p))al.push(p)});
  var c2=al.map(function(p){return{p:p,d:(T[p]-(c[p]||0))/T[p]*((P.want||[]).indexOf(PT[p])>=0?1.4:1)}}).filter(function(q){return T[q.p]-(c[q.p]||0)>=1}).sort(function(a,b){return b.d-a.d});
  for(var j=0;j<c2.length;j++){var L=POOL[c2[j].p],n=null;for(var g=0;g<L.length;g++){var y=L[(g+sh+(cnt[L[(g+sh)%L.length]]?1:0))%L.length];if(ok(y)&&!has(k,y)&&!cnt[y]){n=y;break}}if(!n)n=L.filter(function(y){return ok(y)&&!has(k,y)})[0];if(!n)continue;
   var nd=T[c2[j].p]-(c[c2[j].p]||0);put(k,n,nd<2.5?2:3,rd<2?'필수':'선택',PT[c2[j].p]);if(full(k)>S.mins+2){plan[k].pop();cnt[n]--;shut[k]=1}return}shut[k]=1});
 var notes={},names={},us={};ORDER.forEach(function(k,ix){var e=s[k].filter(function(x){return !x.arm}).sort(function(a,b){return IO[a.i]-IO[b.i]||(SLOT[b.x][0]===k)-(SLOT[a.x][0]===k)})[0],a=s[k].filter(function(x){return x.arm})[0],wk=plan[k].filter(function(x){return Object.keys(SHORT).some(function(q){return x.why.indexOf(SHORT[q]+' ')===0})})[0],b=NMS[e?e.x:'arm']||NMS.arm;
  for(var g=0;g<b.length;g++){var n=b[(sh+g)%b.length];if(!us[n]){names[k]=n;us[n]=1;break}}if(!names[k])names[k]=autoN()[k];
  notes[k]=(e?SHORT[e.x]+(/[가-힣]$/.test(SHORT[e.x])&&(SHORT[e.x].charCodeAt(SHORT[e.x].length-1)-44032)%28?'을 ':'를 ')+(e.x==='원암'?'단계대로 하고':INT[e.i]+' 하고'):'팔씨름에 집중하고')+(a?', '+a.t+' 훈련을 '+INT[a.i]+' 합니다.':' 보조로 마무리합니다.')+(wk?' 보강: '+wk.name+' ('+wk.why+')':'')});
 return{plan:plan,notes:notes,names:names,at:Date.now(),sh:sh}}
function diffP(a,b){var o=[];ORDER.forEach(function(k){var x=(a[k]||[]).map(function(q){return q.name}),y=(b[k]||[]).map(function(q){return q.name}),ad=y.filter(function(n){return x.indexOf(n)<0}),rm=x.filter(function(n){return y.indexOf(n)<0});if(ad.length||rm.length)o.push(k+': '+[ad.length?ad.slice(0,2).join(', ')+(ad.length>2?' 외 '+(ad.length-2)+'개':'')+' 추가':'',rm.length?rm.slice(0,2).join(', ')+(rm.length>2?' 외 '+(rm.length-2)+'개':'')+' 뺌':''].filter(Boolean).join(', '))});return o}
function compose(sh){var old={};ORDER.forEach(function(k){old[k]=items(k)});var v=mkPlan(sh||0),P=S.prof||{},w=mainsNow().filter(function(x){var a=(P['wk:'+x]||[])[0];return a&&a!==NONE});
 v.summary=((P.focus||[])[0]||'균형 있게')+' '+S.mins+'분에 맞춘 루틴입니다.'+(w.length?' '+w.map(function(x){return SHORT[x]}).join(', ')+'의 막히는 구간을 보강했습니다.':'')+((P.want||[]).length?' '+P.want.join(', ')+' 세트를 늘렸습니다.':'');v.ch=diffP(old,v.plan);S.draft=v;save()}
function setRt(v){S.rtPrev=S.rt?{rt:S.rt,use:S.useRt}:{rt:null,use:false};S.rt=v;S.useRt=true;save()}
/* 진행 중이어도 아직 한 세트도 안 했으면 새 루틴으로 다시 만든다 */
function reSess(){if(!S.sess)return 0;if(anyD(S.sess))return 1;S.sess=null;stopRest();return 0}
/* ---------- 루틴 편집 ---------- */
function items(k){if(S.useRt&&S.rt&&S.rt.plan&&S.rt.plan[k])return S.rt.plan[k];return build0(k).ex.map(function(e){return{name:e.name,sets:e.n,tag:e.hold?'유지':e.req?'필수':'선택',arm:!!e.arm,i:e.i||'',why:e.why||''}})}
function ownRt(){if(!U.esn)U.esn=JSON.stringify([S.rt,S.useRt]);if(S.useRt&&okPlan(S.rt)&&ORDER.every(function(k){return S.rt.plan[k]}))return;var p={},b=S.useRt&&S.rt||{};ORDER.forEach(function(k){p[k]=JSON.parse(JSON.stringify(items(k)))});var nm={};ORDER.forEach(function(k){nm[k]=sName(k)});S.rt={plan:p,notes:b.notes||{},names:nm,summary:'직접 고친 루틴입니다.',at:Date.now(),ch:[]};S.useRt=true}
function edDone(){S.rt.at=Date.now();reSess();save();render()}
function isLift(x){return x.arm||!!RG[par(x.name)]||isW(x.name)}
V.edit=function(){var k=U.ek,L=items(k),b=build(k),nm=b.ex.map(function(e){return e.orig||e.name}),cut=L.filter(function(x){return nm.indexOf(/^원암/.test(x.name)?oneN():cur(x.name))<0}).map(function(x){return x.name}),fx=U.fx;
 return hd(k+' 편집','약 '+b.est+'분',1)+'</div><main>'+(cut.length?'<div class="box" style="margin-bottom:12px">'+S.mins+'분에 맞추면 빠지는 운동: '+cut.map(esc).join(', ')+'</div>':'')+(L.some(function(x){return x.arm})?'':'<div class="box" style="margin-bottom:12px">이 세션에는 팔씨름이 없습니다.</div>')
 +sec('운동',L.length+'개, '+L.reduce(function(a,x){return a+x.sets},0)+'세트',L.map(function(x,i){var on=U.ei===i;return row({l:i+1,k:'ed'+x.name,cls:on?'cur':'',a:'ed',i:i,exp:on,t:x.name,s:[x.tag,x.i?INT[x.i]:'',PT[pOf(x.name)]].filter(Boolean).join(', '),v:x.sets,u:'세트',xf:fx.ed,x:on?'<div class="fl" style="margin-top:0">세트<div class="st">'+stp('edn','data-i="'+i+'"',x.sets+'세트','세트 수',fx.edn?fx.dir:0)+'</div></div><div class="rt">중요도</div>'+seg('edt',[['필수','필수'],['유지','유지'],['선택','선택']],x.tag,'중요도')+(isLift(x)&&!/^원암/.test(x.name)?'<div class="rt">강도</div>'+seg('edi',[['','자동'],['H','무겁게'],['V','보통'],['L','가볍게']],x.i,'강도'):'')+'<div class="cbs" style="margin:8px 0 0"><button class="cb" data-a="eds" data-i="'+i+'"><span>다른 운동으로</span></button><button class="cb" data-a="edx" data-i="'+i+'"><span>빼기</span></button></div>':''})}).concat([row({l:plus,k:'edadd',a:'eda',i:0,t:'운동 추가',s:'도감에서 고르기'})]))
 +'<p class="fn" style="margin-top:12px">운동 순서는 앱이 정합니다. 시간이 모자라면 선택, 유지 순으로 먼저 빠집니다.</p>'+(U.esn?'<button class="sb" data-a="edu">고치기 전으로 되돌리기</button>':'')+'</main>'+btn('back','완료')};
/* ---------- 운동 도감 ---------- */
var DXL=null;function dxAll(){if(DXL)return DXL;var s={};DXL=Object.keys(TOOL).filter(function(n){var k=nk(n);if(s[k])return false;return s[k]=1}).sort();return DXL}
function dxRows(){var D=U.dx,q=(D.q||'').trim().toLowerCase(),us=D.m==='sess'?S.sess.ex.map(function(e){return e.name}):D.m==='view'?[]:items(U.ek).map(function(x){return x.name}),L=dxAll().filter(function(n){return us.indexOf(n)<0&&(q?n.toLowerCase().indexOf(q)>=0||PT[pOf(n)].indexOf(q)>=0:pOf(n)===D.p)&&(!D.h||okName(n))});
 var act=D.m==='view'?'':'dxp',R=L.slice(0,60).map(function(n){var h=last(n),t=trackOf(n),how=t?ATL[t].filter(function(v){return v[2]===n})[0][3]:'';return row({l:PT[pOf(n)][0],k:'dx'+n,a:act||'dxo',i:n,exp:act?null:U.dxo===n,cls:!act&&U.dxo===n?'cur':'',t:n,s:[TN[toolOf(n)]||'',how||(h?'지난번 '+kg(n,h.sets[0][0])+(h.sets[0][0]?uN(n):''):'')].filter(Boolean).join(', '),v:act?'<span class="go">'+(D.m==='add'?'추가':'바꾸기')+'</span>':'',x:!act&&U.dxo===n?'<div class="rt" style="margin-top:0">비슷한 운동</div><div class="chs">'+(altAll(n).slice(0,6).map(function(a){return '<button class="chip" data-a="dxo" data-i="'+esc(a[0])+'">'+esc(a[0])+'</button>'}).join('')||'없음')+'</div>':''})});
 if(!L.length)R.push('<div class="box">맞는 운동이 없습니다.'+(D.h?' "지금 장소에서 되는 것만"을 꺼 보세요.':'')+'</div>');
 if(q.length>2&&D.m!=='view'&&D.m!=='sess'&&!dxAll().some(function(n){return nk(n)===nk(q)}))R.push(row({l:plus,k:'dxnew',a:'dxp',i:D.q.trim().replace(/[<>"`\\]/g,'').slice(0,40),t:'"'+D.q.trim().slice(0,40)+'" 직접 추가',s:'목록에 없는 운동'}));return R.join('')}
V.dex=function(){var D=U.dx;return hd('운동 도감',{view:'',add:'추가할 운동',swap:'바꿀 운동',sess:'바꿀 운동'}[D.m],1)+'</div><main><input type="text" id="dxq" maxlength="40" aria-label="운동 찾기" placeholder="이름이나 부위로 찾기" value="'+esc(D.q||'')+'"><div class="chs" style="margin-top:10px">'+Object.keys(PT).map(function(p){return '<button class="chip" data-a="dxc" data-i="'+p+'" aria-pressed="'+(!D.q&&D.p===p)+'">'+PT[p]+'</button>'}).join('')+'</div><label class="ck"><input type="checkbox" id="dxh"'+(D.h?' checked':'')+'>지금 장소에서 되는 것만</label><div id="dxl">'+dxRows()+'</div></main>'};
/* ---------- 코치 리포트: 기록과 루틴에서 규칙으로 찾아낸다 ---------- */
function addFor(p){var best1=null;ORDER.forEach(function(k){var L=items(k);if(L.length>=10)return;var n=POOL[p].filter(function(n){return okName(n)&&((S.prof||{}).avoid||[]).indexOf(n)<0&&!L.some(function(x){return nk(x.name)===nk(n)})})[0];if(!n)return;var a=area({name:n}),m=L.some(function(x){return !x.arm&&area({name:x.name})===a})?0:20,f=build(k).full;if(!best1||f+m<best1.f)best1={k:k,n:n,f:f+m}});return best1}
function report(){var R=[],T=wants(),c={},cut=[],L=S.logs.filter(function(l){return l.i!=='T'});ORDER.forEach(function(k){var b=build0(k),n=b.ex.map(function(e){return e.name});var z=S.sess&&S.sess.key===k&&anyD(S.sess)?null:build(k);if(!z)z=build(k);tally(z.ex,c);var m=z.ex.map(function(e){return e.orig||e.name}).concat(z.drop||[]);n.forEach(function(x){if(m.indexOf(x)<0)cut.push([k,x])})});
 /* 힘든 세트가 이어지는지 */
 var ds={};L.forEach(function(l){if(l.dl)return;l.sets.forEach(function(z){if(z[2])(ds[new Date(l.ts).toDateString()]=ds[new Date(l.ts).toDateString()]||[]).push(z[2])})});var dk=Object.keys(ds).slice(-3),al=[].concat.apply([],dk.map(function(d){return ds[d]}));
 if(!S.dl&&dk.length>2&&al.length>=8){var av=al.reduce(function(a,b){return a+b},0)/al.length;if(av>=9)R.push({k:'tired',t:'최근 세 번 모두 힘들었습니다',s:'평균 RPE '+av.toFixed(1),d:'한 순환만 가볍게 가면 피로가 빠지고 다시 올리기 쉽습니다.',b:'가벼운 순환으로 바꾸기',a:'dlc',i:1})}
 /* 정체된 리프트 */
 var seen={},ns=0;L.forEach(function(l){if(!l.o&&!l.dl&&l.i&&l.i!=='L'&&(RG[par(l.ex)]||isW(l.ex))&&!isArm(l.ex))seen[l.ex+'|'+l.i]=1});
 Object.keys(seen).forEach(function(q){var n=q.split('|')[0],i=q.split('|')[1],h=L.filter(function(l){return l.ex===n&&l.i===i&&!l.o&&!l.dl}).slice(-4);if(h.length<4)return;var v=h.map(function(l){return Math.max.apply(null,l.sets.map(function(z){return eX(n,z[0],z[1])}))});if(Math.max(v[2],v[3])>Math.max(v[0],v[1])+.01)return;if(ns++>2)return;var f=pmOf(n)==='fast';R.push({k:'st'+q,t:n+' 정체',s:INT[i]+' 하는 날, 네 번째 제자리',d:f?'공격적으로 올리다 멈췄을 때는 모든 세트를 채운 뒤 올리는 쪽이 꾸준합니다.':'무게를 유지하며 횟수부터 채우세요. 피로가 쌓였다면 가벼운 순환이 도움이 됩니다.',b:f?'적당히로 바꾸기':S.dl?'':'가벼운 순환으로 바꾸기',a:f?'rpm':'dlc',i:f?n:1})});
 /* 실제 시간 */
 var du=(S.dur||[]).slice(-3);if(du.length===3){var ov=du.reduce(function(a,x){return a+x[1]-x[2]},0)/3;if(ov>10){var nm=[90,75,60,45,30].filter(function(m){return m<S.mins})[0];R.push({k:'late',t:'예상보다 '+Math.round(ov)+'분 더 걸립니다',s:'최근 세 번 평균',d:'시간을 한 단계 낮추면 덜 중요한 운동부터 빠져서 원래 시간 안에 끝납니다.',b:nm?nm+'분으로 바꾸기':'',a:'mins',i:nm})}}
 /* 빠진 특화와 모자란 부위 */
 var ac=cut.filter(function(x){return isArm(x[1])||/^원암|^Weighted/.test(x[1])});if(ac.length&&S.mins<90){var up=[45,60,75,90].filter(function(m){return m>S.mins})[0];R.push({k:'cut',t:'시간 때문에 빠진 특화 '+ac.length+'개',s:ac.slice(0,3).map(function(x){return x[0]+' '+x[1]}).join(', ')+(ac.length>3?' 외':''),d:up+'분으로 늘리면 더 들어갑니다. 그대로 두려면 루틴 편집에서 덜 중요한 운동을 빼세요.',b:up+'분으로 바꾸기',a:'mins',i:up})}
 Object.keys(T).map(function(p){return[p,c[p]||0,T[p]]}).filter(function(x){return x[1]<x[2]*.5&&!(S.pid!=='gym'&&!POOL[x[0]].some(okName))}).sort(function(a,b){return a[1]/a[2]-b[1]/b[2]}).slice(0,3).forEach(function(x){var ad=addFor(x[0]);R.push({k:'lo'+x[0],t:PT[x[0]]+' 세트가 적습니다',s:'한 순환 '+Math.round(x[1])+'세트, 기준 '+x[2],d:ad?ad.k+' 세션에 '+ad.n+' 3세트를 넣습니다. 시간이 모자라면 다른 보조 운동이 빠질 수 있습니다.':'지금 장소에서 넣을 운동이 없습니다.',b:ad?ad.k+'에 넣기':'',a:'rpa',i:x[0]})});
 return{R:R,c:c,T:T}}
V.coach=function(){var h='',A=S.draft||(S.useRt&&S.rt)||null;
 if(S.draft)h+='<div class="hero"><div class="k"><span>아직 홈에 적용하지 않음</span><span>'+day(S.draft.at)+'</span></div><div class="big dp" style="font-size:26px;margin:8px 0 14px">새 루틴이 준비됐습니다</div><button class="btn" data-a="apply">홈에 덮어쓰기</button></div>';
 else h+='<div class="hero"><div class="k"><span>'+(A?'맞춤 루틴 사용 중':'기본 루틴 사용 중')+'</span><span>'+(A&&A.at?day(A.at):'')+'</span></div><div class="big dp" style="font-size:26px;margin:8px 0 14px">'+(A?'루틴 새로 만들기':'내게 맞는 루틴 만들기')+'</div><button class="btn" data-a="iv">'+(S.iv?'이어서 답하기':'질문에 답하고 만들기')+'</button></div>';
 var rl=function(k){return row({l:k,k:'cp'+k,a:'prev',i:k,t:S.draft?onDraft(function(){return sName(k)}):sName(k),s:A&&(A.notes||{})[k]||'눌러서 보기',v:''})};
 if(S.draft){h+=sec('새 루틴 미리보기','눌러서 자세히',ORDER.map(rl),'<div class="box sm"><p>'+esc(A.summary||'')+'</p>'+((A.ch||[]).length?'<h3>바뀐 점</h3><ul>'+A.ch.map(function(c){return '<li>'+esc(c)+'</li>'}).join('')+'</ul>':'')+'</div>')+'<button class="sb" data-a="mix">보조 운동 다시 섞기</button><button class="sb" data-a="iv">답 고쳐서 다시 만들기</button><button class="sb" data-a="drop">버리고 지금 루틴 유지</button>';return hd('코치','')+'</div><main>'+h+'</main>'+nav('coach')}
 var P=report();h+=sec('코치 리포트',P.R.length?P.R.length+'가지 제안':'',P.R.length?P.R.map(function(r,i){var on=U.rp===r.k;return row({l:'!',k:'rp'+r.k,cls:on?'cur':'',a:'rp',i:r.k,exp:on,t:r.t,s:r.s,xf:U.fx.rp,x:on?'<p class="fn" style="font-size:14px;margin-top:0">'+esc(r.d)+'</p>'+(r.b?'<button class="sb" data-a="'+r.a+'" data-i="'+esc(r.i)+'">'+esc(r.b)+'</button>':''):''})}):['<div class="box">지금은 고칠 점이 없습니다.</div>'])+(S.logs.length<20?'<p class="fn">기록이 쌓이면 정체, 피로, 운동 시간도 살펴봅니다.</p>':'');
 h+=sec('부위별 세트','한 순환, '+S.mins+'분',[],'<div class="vol">'+Object.keys(P.T).map(function(p){var v=P.c[p]||0,t=P.T[p];return '<div><span>'+PT[p]+'</span><i class="qb"><u style="width:'+Math.min(100,v/t*100)+'%"></u></i><b>'+Math.round(v)+' / '+t+'</b></div>'}).join('')+'<div><span>팔씨름</span><i class="qb"><u style="width:100%"></u></i><b>'+Math.round(P.c.arm||0)+'</b></div></div>');
 h+=sec('지금 루틴','눌러서 보고 고치기',ORDER.map(rl))+'<button class="sb" data-a="dxv">운동 도감 보기</button>'+(S.rt?'<button class="sb" data-a="usert">'+(S.useRt?'기본 루틴으로 돌아가기':'맞춤 루틴 쓰기')+'</button>':'')+(S.rtPrev?'<button class="sb" data-a="rtundo">바로 전 루틴으로 되돌리기</button>':'');
 return hd('코치','')+'</div><main>'+h+'</main>'+nav('coach')};
/* 새 기능의 버튼 */
function act2(d){var i=+d.i,p,L;switch(d.a){
 case'iv':if(S.iv)go('ask','inr');else startIv();break;case'ivg':S.iv.cur=i;U.fx={iv:1};save();render();break;
 case'ivo':p=S.iv.ans[S.iv.cur];var qq=S.iv.qs[S.iv.cur],ix=p.sel.indexOf(i);if(ix>=0)p.sel.splice(ix,1);else{if(!qq.m)p.sel=[];p.sel.push(i)}save();render();break;
 case'ivn':if(S.iv.cur<S.iv.qs.length-1){S.iv.cur++;U.fx={iv:1};save();render();p=app.querySelector('.it.cur');if(p)p.scrollIntoView({block:'center',behavior:quiet()?'auto':'smooth'});break}
  S.prof=S.prof&&!Array.isArray(S.prof)?S.prof:{};S.iv.qs.forEach(function(q,j){S.prof[q.id]=S.iv.ans[j].sel.map(function(z){return q.o[z]})});p=parseInt((S.prof.mins||[])[0]);if(p)S.mins=p;var fo=(S.prof.focus||[])[0];if(fo)S.specOrder.forEach(function(sp){S.pick[sp].forEach(function(t){S.md[t]=/스트렝스/.test(fo)?'heavy':'bal'})});S.iv=null;compose(0);U.st=[];go('coach','inr');toast('새 루틴이 준비됐습니다. 확인하고 덮어쓰세요');break;
 case'mix':compose((S.draft&&S.draft.sh||0)+1);render();toast('보조 운동을 다시 섞었습니다');break;
 case'apply':S.nm={};setRt(S.draft);S.draft=null;p=reSess();save();U.st=[];U.nv='home';go('home','home');toast(p?'홈에 덮어썼습니다. 진행 중인 '+S.sess.key+' 세션은 그대로 마치세요':'홈 루틴을 새 루틴으로 덮어썼습니다');break;
 case'drop':S.draft=null;save();render();toast('지금 루틴을 그대로 씁니다');break;
 case'usert':S.useRt=!S.useRt;reSess();save();render();break;case'rtundo':p=S.rtPrev;S.rt=p.rt;S.useRt=p.use;if(p.pk){S.pick=p.pk[0];S.specOrder=p.pk[1]}S.rtPrev=null;reSess();save();render();toast('바로 전 루틴으로 되돌렸습니다');break;
 case'rp':U.rp=U.rp===d.i?null:d.i;U.fx={rp:1};render();break;case'rpm':S.pm[par(d.i)]='mid';U.rp=null;reSess();save();render();toast(d.i+' 증량을 적당히로 바꿨습니다');break;
 case'rpa':p=addFor(d.i);if(!p)break;U.esn=null;ownRt();S.rt.plan[p.k].push({name:p.n,sets:3,tag:'필수',arm:false,i:'',why:PT[d.i]});U.esn=null;U.rp=null;S.rt.at=Date.now();reSess();save();render();toast(p.k+' 세션에 '+p.n+' 운동을 넣었습니다');break;
 case'edit':here();U.ek=U.prev;U.ei=null;U.esn=null;go('edit','inr');break;case'ed':U.ei=U.ei===i?null:i;U.fx={ed:1};render();break;
 case'edn':ownRt();p=S.rt.plan[U.ek][i];p.sets=Math.max(1,Math.min(10,p.sets+ +d.d));U.fx={edn:1,dir:+d.d};edDone();break;
 case'edt':ownRt();S.rt.plan[U.ek][U.ei].tag=d.i;edDone();break;case'edi':ownRt();S.rt.plan[U.ek][U.ei].i=d.i;edDone();break;
 case'edx':if(items(U.ek).length<2){toast('운동이 하나는 있어야 합니다');break}ownRt();S.rt.plan[U.ek].splice(i,1);U.ei=null;edDone();break;
 case'edu':p=JSON.parse(U.esn);S.rt=p[0];S.useRt=p[1];U.esn=null;U.ei=null;reSess();save();render();toast('고치기 전으로 되돌렸습니다');break;
 case'eda':if(items(U.ek).length>=12){toast('한 세션에 12개까지 넣을 수 있습니다');break}here();U.dx={m:'add',p:'chest',h:true};go('dex','inr');break;case'eds':here();U.dx={m:'swap',i:i,p:pOf(items(U.ek)[i].name),h:true};go('dex','inr');break;
 case'dxv':here();U.dx={m:'view',p:'chest',h:false};U.dxo=null;go('dex','inr');break;case'dxs':here();p=S.sess.ex[i];U.dx={m:'sess',i:i,p:pOf(p.orig||p.name),h:true};go('dex','inr');break;
 case'dxc':U.dx.p=d.i;U.dx.q='';render();break;case'dxo':U.dxo=U.dxo===d.i?null:d.i;if(U.dxo&&pOf(U.dxo)!==U.dx.p){U.dx.p=pOf(U.dxo);U.dx.q=''}render();p=app.querySelector('#dxl .it.cur');if(p)p.scrollIntoView({block:'center'});break;
 case'dxp':var D=U.dx,n=d.i;if(D.m==='sess'){p=S.sess.ex[D.i];var o=p.orig||p.name;goBack();if(isArm(o)&&isArm(n)&&trackOf(o)===trackOf(n))setArm(D.i,toolOf(n),U.keep);else useAlt(D.i,[n,toolOf(n),'도감에서 고름',0]);break}
  ownRt();L=S.rt.plan[U.ek];if(L.some(function(x){return nk(x.name)===nk(n)})){toast('이미 들어 있는 운동입니다');break}p={name:n,sets:3,tag:'필수',arm:isArm(n),i:'',why:''};if(isLift(p))p.i='V';if(D.m==='swap')L[D.i]=Object.assign(p,{sets:L[D.i].sets,tag:L[D.i].tag});else L.push(p);U.ei=D.m==='swap'?D.i:L.length-1;S.rt.at=Date.now();reSess();save();goBack();toast(n+(D.m==='swap'?' 운동으로 바꿨습니다':' 운동을 넣었습니다'));break;
 case'bk':backup();break;case'impno':U.imp=null;deco();break;
 case'impok':try{localStorage.setItem(KEY+'-undo',JSON.stringify(S))}catch(e){}S=U.imp.o;U.imp=null;upDl();S.bk=Date.now();stopRest();save();$('dg').close();U.st=[];go('home','home');toast('백업을 불러왔습니다');break;
 case'impun':try{p=JSON.parse(localStorage.getItem(KEY+'-undo'));if(p){S=Object.assign(JSON.parse(JSON.stringify(DEF)),p);localStorage.removeItem(KEY+'-undo');save();$('dg').close();go('home','home');toast('불러오기 전으로 되돌렸습니다')}}catch(e){}break;
 case'ins':if(INS){INS.prompt();INS=null;$('dg').close()}break;
 }}
document.addEventListener('input',function(e){if(e.target.id==='dxq'){U.dx.q=e.target.value;$('dxl').innerHTML=dxRows()}});
document.addEventListener('change',function(e){if(e.target.id==='dxh'){U.dx.h=e.target.checked;$('dxl').innerHTML=dxRows()}if(e.target.id==='imp')takeBk(e.target.files[0])});
document.addEventListener('keydown',function(e){if(e.target.id==='impl'&&(e.key==='Enter'||e.key===' ')){e.preventDefault();$('imp').click()}});
/* 시작 루틴: 처음 열 때 한 번 적용한다. 운동 이름,세트 수+강도(H·V·L)+중요도(~유지 ?선택),이유. 무게는 넣지 않는다 */
var PRE={"plan":{"A":"Squat,3H,바닥 탈출|원암,4,원암 1단계|Cable Top Roll,4H,톱롤 주력|Front Squat,3,바닥 힘 보강|Leg Extension,3,대퇴사두 보강|Lat Pulldown,3,등 상부","B":"Bench Press,1S,경기 자세 확인|Feet-up Bench Press,3H,벤치 주력|Weighted Chin-up,3V,친업 볼륨|Wrist Curl + Finger Curl,4H,손목·손가락|Incline Dumbbell Press,2,상부 가슴|Seated Cable Row,3,등 두께|EZ-Bar Curl,2,팔 외형|Cable Side Pressure,2~,사이드 유지|Rope Pushdown,3?,삼두 볼륨","C":"Weighted Dips,4V,딥스 볼륨|Feet-up Bench Press,5V,견갑 자세 반복|Cable Top Roll,4V,톱롤 볼륨|Cable Back Pressure,4H,백 프레셔|Barbell Row,3,등 상부|Overhead Cable Extension,2,삼두 장두|Pronation / Supination,2~,회내·회외|Face Pull,2?,후면 어깨","D":"Weighted Chin-up,4H,바닥 시작|원암,3,원암 1단계|Pause Squat,3V,바닥 정지력|Wrist Curl + Finger Curl,4V,손목·손가락|Seated Cable Row,3,등 상부","E":"Weighted Dips,4H,딥스 주력|Bench Press (Pause),3V,가슴 위 구간|Cable Top Roll,4L,톱롤 가볍게|Cable Back Pressure,4V,백 프레셔|Seated DB Shoulder Press,3,어깨 보강|Reverse Pec Deck,3,등 상부|Static Hold (초),2~,지구력 유지|Deadlift,3V,순환에 한 번 데드"},"names":{"A":"바닥 탈출 작전","B":"가슴 위 한 뼘","C":"락아웃 압박전","D":"친업 바닥 뽑기","E":"포즈 딥스 승부"},"notes":{"A":"스쿼트 바닥 구간과 톱롤을 무겁게 다지는 날.","B":"벤치 직후 구간을 인클라인과 손목 힘으로 보강하는 날.","C":"딥스와 스포토로 락아웃을 다지고 백 프레셔를 무겁게 누르는 날.","D":"친업 시작 구간과 원암 단계를 당기는 힘으로 밀어붙이는 날.","E":"딥스와 포즈 벤치를 정확하게 끝내는 날."},"summary":"팔씨름 힘을 매일 쌓고 딥스와 친업으로 밀고 당깁니다. 스쿼트와 벤치는 기술 운동까지 붙여 주 2회씩 다집니다.","pick":{"arm":["톱롤","리스트·핑거","백 프레셔"],"sbd":["스쿼트 우선","벤치 우선"],"street":["Weighted Dips","원암 풀·친업 단계","Weighted Chin-up"]},"ord":["arm","street","sbd"]};
function preRt(){var p={};ORDER.forEach(function(k){p[k]=PRE.plan[k].split('|').map(function(t){var a=t.split(','),m=a[1].match(/^(\d+)([HVLS]?)([~?]?)$/),n=a[0]==='원암'?oneN():a[0];return{name:n,sets:+m[1],tag:m[3]==='~'?'유지':m[3]==='?'?'선택':'필수',arm:isArm(n),i:m[2],why:a[2]}})});return{plan:p,names:Object.assign({},PRE.names),notes:Object.assign({},PRE.notes),summary:PRE.summary,at:Date.now(),ch:[]}}
function usePre(){var v=preRt(),same=S.useRt&&S.rt&&JSON.stringify(S.rt.plan)===JSON.stringify(v.plan);S.ps=1;if(same){save();return false}var old=S.rt||S.logs.length||S.upd,pk=JSON.parse(JSON.stringify([S.pick,S.specOrder]));setRt(v);S.rtPrev.pk=pk;if(!old)S.rtPrev=null;S.pick=JSON.parse(JSON.stringify(PRE.pick));S.specOrder=PRE.ord.slice();S.draft=null;S.iv=null;S.nm={};reSess();save();return !!old}
/* 시작만 해 둔 세션은 새로 열 때 다시 계산한다 */
/* 예전 루틴에 유지 2세트로만 있던 Deadlift를 메인 3세트로 올린다. 한 번만 한다 */
/* C날 Spoto Press를 Feet-up Bench Press로 한 번만 바꾼다 */
function upFu(){if(S.fum)return;S.fum=1;if(S.rt&&S.rt.plan&&S.rt.plan.C&&!planHas('Feet-up Bench Press').length)S.rt.plan.C.forEach(function(q){if(q.name==='Spoto Press'){q.name='Feet-up Bench Press';q.sets=5;q.i='V';q.why='견갑 자세 반복';U.fuN=1}});save()}
/* 핏업을 벤치 주력으로: B는 싱글 + Feet-up, Incline 2세트. 한 번만 바꾼다 */
function upB2(){if(S.b2m)return;S.b2m=1;var B=S.rt&&S.rt.plan&&S.rt.plan.B,i,q;if(B&&!B.some(function(x){return x.name==='Feet-up Bench Press'})){i=B.findIndex(function(x){return x.name==='Bench Press'});q=B[i];if(q&&q.i==='H'&&B.length<12){q.sets=1;q.i='S';q.why='경기 자세 확인';B.splice(i+1,0,{name:'Feet-up Bench Press',sets:3,tag:'필수',arm:false,i:'H',why:'벤치 주력'});B.forEach(function(x){if(/^(Incline (Dumbbell|DB) Press|EZ-Bar Curl)/i.test(x.name)&&x.sets>2)x.sets=2});U.fuN=2}}save()}
/* 무거운 팔씨름 세 세션 연속과 D의 당기기 몰림을 줄인다. 한 번만, 손대지 않은 값만 바꾼다 */
function upC3(){if(S.c3m)return;S.c3m=1;var P=S.rt&&S.rt.plan,c=0;if(!P)return save();function sv(k,n,a,b){(P[k]||[]).forEach(function(x){if(n.test(x.name)&&x.sets===a){x.sets=b;c=1}})}
 sv('A',/^Cable Top Roll/,5,4);sv('B',/^Wrist Curl/,5,4);sv('C',/^Overhead Cable Ext/,3,2);
 if((P.D||[]).some(function(x){return x.name==='Pause Squat'})&&P.D.some(function(x){return x.name==='Lat Pulldown'})){sv('D',/Archer/,4,3);P.D=P.D.filter(function(x){return x.name!=='Lat Pulldown'&&!(/^(Weighted Pull-up|Hammer Curl)$/.test(x.name)&&x.tag!=='필수')});c=1}
 if(c&&P.A)P.A=P.A.filter(function(x){return !(/^(Cable Hook Pull|RDL)$/.test(x.name)&&x.tag==='유지')});
 if(c)U.fuN=3;save()}
function upDl(){upFu();upB2();upC3();if(S.dlm)return 0;S.dlm=1;var c=0;if(S.rt&&S.rt.plan)ORDER.forEach(function(k){(S.rt.plan[k]||[]).forEach(function(q){if(q.name==='Deadlift'&&q.tag==='유지'){q.tag='필수';q.sets=Math.max(3,q.sets||0);if(!q.i)q.i='V';q.why='순환에 한 번 데드';c=1}})});save();return c}
if(S.sess&&!anyD(S.sess))S.sess=null;var PS=S.ps?false:usePre(),PD=upDl();render('home');if(PS)setTimeout(function(){toast('루틴을 바닥 탈출 작전부터 다섯 세션으로 바꿨습니다')},500);else if(U.fuN)setTimeout(function(){toast(U.fuN===3?'루틴을 92세트로 정리하고 증량 규칙을 고쳤습니다':U.fuN===2?'Feet-up Bench Press를 벤치 주력으로 바꿨습니다':'C에 Feet-up Bench Press를 넣었습니다')},500);else if(PD)setTimeout(function(){toast('Deadlift를 메인 운동 3세트로 올렸습니다')},500);
