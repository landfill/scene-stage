// 홀덤 복기 테이블. 거리와 Web Audio를 공유하고 퇴장할 때 snapshot()으로 판을 저장한다.
export function createHoldem(root, opts) {
let gone = false;
const offs = [];
const listen = (t, ty, fn, c) => { t.addEventListener(ty, fn, c); offs.push([t, ty, fn, c]); };
//<engine>
const RANK_CH='23456789TJQKA', SUIT_CH=['♠','♥','♦','♣'];
const RANK_KO=['2','3','4','5','6','7','8','9','10','J','Q','K','A'];
const CAT_KO=['하이카드','원페어','투페어','트리플','스트레이트','플러시','풀하우스','포카드','스트레이트 플러시'];
const STREET_KO=['프리플랍','플랍','턴','리버'];
const LEVELS=[[10,20],[15,30],[25,50],[40,80],[60,120],[100,200],[150,300],[200,400],[300,600],[500,1000],[800,1600],[1000,2000]];
const BASE=14**5;

function score(cat,ks){let s=cat;for(let i=0;i<5;i++)s=s*14+((ks[i]??-1)+1);return s}
function straightHigh(m){for(let hi=12;hi>=4;hi--)if(((m>>(hi-4))&31)===31)return hi;return (m&0x100F)===0x100F?3:-1}
// 2~7장에서 최고 5장 족보를 숫자로. 클수록 강함.
function evalHand(cs){
  const rc=[0,0,0,0,0,0,0,0,0,0,0,0,0],sc=[0,0,0,0];
  for(const c of cs){rc[c>>2]++;sc[c&3]++}
  let fs=-1;for(let s=0;s<4;s++)if(sc[s]>=5)fs=s;
  if(fs>=0){let m=0;for(const c of cs)if((c&3)===fs)m|=1<<(c>>2);const sh=straightHigh(m);if(sh>=0)return score(8,[sh])}
  let quads=-1;const trips=[],pairs=[],singles=[];
  for(let r=12;r>=0;r--){const n=rc[r];if(n===4)quads=r;else if(n===3)trips.push(r);else if(n===2)pairs.push(r);else if(n===1)singles.push(r)}
  if(quads>=0){let k=-1;for(let r=12;r>=0;r--)if(r!==quads&&rc[r]){k=r;break}return score(7,[quads,k])}
  if(trips.length&&(trips.length>1||pairs.length)){
    const p=trips.length>1?Math.max(trips[1],pairs.length?pairs[0]:-1):pairs[0];return score(6,[trips[0],p])}
  if(fs>=0){const rs=[];for(const c of cs)if((c&3)===fs)rs.push(c>>2);rs.sort((a,b)=>b-a);return score(5,rs.slice(0,5))}
  let m=0;for(let r=0;r<13;r++)if(rc[r])m|=1<<r;
  const sh=straightHigh(m);if(sh>=0)return score(4,[sh]);
  if(trips.length)return score(3,[trips[0],singles[0],singles[1]]);
  if(pairs.length>=2)return score(2,[pairs[0],pairs[1],Math.max(pairs[2]??-1,singles[0]??-1)]);
  if(pairs.length===1)return score(1,[pairs[0],singles[0],singles[1],singles[2]]);
  return score(0,singles.slice(0,5));
}
const catOf=s=>Math.floor(s/BASE);
function handName(cs){
  const s=evalHand(cs),c=catOf(s),top=Math.floor(s/14**4)%14-1;
  if(c===8&&top===12)return '로열 플러시';
  return CAT_KO[c]+(top>=0?' · '+RANK_KO[top]:'');
}
function unseen(known){const u=new Uint8Array(52);known.forEach(c=>u[c]=1);const d=[];for(let c=0;c<52;c++)if(!u[c])d.push(c);return d}
// 보이는 카드(내 패+보드)만 고정하고, 나머지는 전부 무작위로 돌려서 승률을 추정
function equity(hole,board,nOpp,iters){
  const deck=unseen([...hole,...board]),n=deck.length,need=5-board.length,draw=need+2*nOpp;
  let win=0,tie=0,share=0;const b=board.slice();
  for(let it=0;it<iters;it++){
    for(let i=0;i<draw;i++){const j=i+Math.floor(Math.random()*(n-i)),t=deck[i];deck[i]=deck[j];deck[j]=t}
    b.length=board.length;for(let i=0;i<need;i++)b.push(deck[i]);
    const my=evalHand([hole[0],hole[1],...b]);let best=-1,cnt=0;
    for(let o=0;o<nOpp;o++){const s=evalHand([deck[need+2*o],deck[need+2*o+1],...b]);if(s>best){best=s;cnt=1}else if(s===best)cnt++}
    if(my>best){win++;share++}else if(my===best){tie++;share+=1/(cnt+1)}
  }
  return {win:win/iters,tie:tie/iters,eq:share/iters};
}
// 스트레이트 이상을 완성해 주는 남은 카드 수
function drawOuts(hole,board){
  if(board.length<3||board.length>4)return 0;
  if(catOf(evalHand([...hole,...board]))>=4)return 0;
  let n=0;for(const c of unseen([...hole,...board])){
    const nc=catOf(evalHand([...hole,...board,c]));
    if(nc>=4&&nc>catOf(evalHand([...board,c])))n++}
  return n;
}

const BOT_NAMES=['태호','수아','민재','하린','도윤','지우','서준','예린'];
const G={players:[],dealer:0,board:[],deck:[],street:0,currentBet:0,minRaise:20,lastActor:0,toAct:-1,handOver:true,handNo:0,
  sb:10,bb:20,level:0,PER:8,START:2000,analysis:null,feedback:null,log:[],stats:{n:0,best:0,ok:0,bad:0},result:null,raises:0,waiting:false,sbI:0,bbI:0,over:null,place:0};
const me=()=>G.players[0];
const live=()=>G.players.filter(p=>!p.folded);
const alive=()=>G.players.filter(p=>!p.out);
const potTotal=()=>G.players.reduce((s,p)=>s+p.total,0);

function newGame(n,saved){
  if(saved&&!(saved.stacks?.length===n&&saved.stacks[0]>0&&saved.stacks.filter(s=>s>0).length>1))saved=null;
  G.players=[{name:'나',human:true}];
  for(let i=1;i<n;i++)G.players.push({name:BOT_NAMES[i-1],human:false,tight:-0.02+0.012*i});
  G.players.forEach((p,i)=>{p.stack=saved?saved.stacks[i]:G.START;p.out=p.stack<=0;p.cards=[];p.bet=0;p.total=0;p.folded=true;p.last='';p.won=0});
  G.dealer=saved?saved.dealer:Math.floor(Math.random()*n);G.handNo=saved?saved.handNo-1:0;
  if(saved?.stats)G.stats=saved.stats;if(saved?.log)G.log=saved.log;
  G.feedback=null;G.over=null;G.place=0;startHand();
}
function post(p,amt){const a=Math.min(amt,p.stack);p.stack-=a;p.bet+=a;p.total+=a;if(p.stack===0)p.allin=true}
function startHand(){
  const n=G.players.length,next=i=>{do{i=(i+1)%n}while(G.players[i].out);return i};
  G.handNo++;G.level=Math.min(Math.floor((G.handNo-1)/G.PER),LEVELS.length-1);[G.sb,G.bb]=LEVELS[G.level];
  G.players.forEach(p=>{p.bet=0;p.total=0;p.folded=p.out;p.allin=false;p.acted=false;p.vpip=false;p.last='';p.won=0;p.cards=[]});
  G.dealer=next(G.dealer);
  const d=[];for(let c=0;c<52;c++)d.push(c);
  for(let i=51;i>0;i--){const j=Math.floor(Math.random()*(i+1));[d[i],d[j]]=[d[j],d[i]]}
  G.deck=d;alive().forEach(p=>p.cards=[d.pop(),d.pop()]);
  G.sbI=alive().length===2?G.dealer:next(G.dealer);G.bbI=next(G.sbI);
  post(G.players[G.sbI],G.sb);post(G.players[G.bbI],G.bb);
  G.currentBet=G.bb;G.minRaise=G.bb;G.lastActor=G.bbI;G.street=0;G.board=[];
  G.handOver=false;G.result=null;G.raises=0;G.waiting=false;G.toAct=-1;
  UI.render();UI.later(step,UI.pause('deal'));
}
function canRaise(p){return p.stack>G.currentBet-p.bet&&G.players.some(q=>q!==p&&!q.folded&&!q.allin)}
function act(p,type,to){
  const toCall=Math.min(G.currentBet-p.bet,p.stack);
  if(type==='fold'){p.folded=true;p.last='폴드'}
  else if(type==='call'){post(p,toCall);if(toCall>0)p.vpip=true;p.last=toCall>0?(p.allin?'올인 콜':'콜 '+toCall):'체크'}
  else{
    const max=p.bet+p.stack,minTo=Math.min(G.currentBet+G.minRaise,max);
    to=Math.max(minTo,Math.min(to,max));
    const was=G.currentBet;post(p,to-p.bet);
    if(to-was>=G.minRaise)G.minRaise=to-was;
    G.currentBet=to;G.raises++;p.vpip=true;
    p.last=p.allin?'올인 '+to:(was===0?'벳 ':'레이즈 ')+to;
    G.players.forEach(q=>{if(q!==p)q.acted=false});
  }
  p.acted=true;
  UI.sfx?.(type==='fold'?'fold':type==='call'&&toCall===0?'check':'chip');
}
function nextToAct(){
  const n=G.players.length,can=G.players.filter(p=>!p.folded&&!p.allin);
  if(!can.length||(can.length===1&&can[0].bet>=G.currentBet))return -1;
  for(let k=1;k<=n;k++){const i=(G.lastActor+k)%n,p=G.players[i];
    if(!p.folded&&!p.allin&&(!p.acted||p.bet<G.currentBet))return i}
  return -1;
}
function step(){
  if(G.handOver)return;
  if(live().length===1)return finishHand();
  const i=nextToAct();
  if(i<0)return nextStreet();
  G.toAct=i;const p=G.players[i];
  if(p.human){G.analysis=analyze();G.waiting=true;UI.render();UI.sfx?.('turn')}
  else{UI.render();UI.later(()=>{botAct(p);G.lastActor=i;G.toAct=-1;UI.render();step()},me().folded?125:380)}
}
function nextStreet(){
  if(G.street===3)return finishHand();
  G.players.forEach(p=>{p.bet=0;p.acted=false;if(!p.folded&&!p.allin)p.last=''});
  G.currentBet=0;G.minRaise=G.bb;G.raises=0;G.street++;G.toAct=-1;
  const k=G.street===1?3:1;for(let i=0;i<k;i++)G.board.push(G.deck.pop());
  G.lastActor=G.dealer;UI.render();UI.later(step,UI.pause('street'));
}
function finishHand(){
  const L=live(),won=new Map(G.players.map(p=>[p,0]));
  const sc=new Map();if(L.length>1)L.forEach(p=>sc.set(p,evalHand([...p.cards,...G.board])));
  const levels=[...new Set(L.map(p=>p.total))].sort((a,b)=>a-b);let prev=0;
  for(const lv of levels){
    let amt=0;G.players.forEach(p=>amt+=Math.min(p.total,lv)-Math.min(p.total,prev));
    const el=L.filter(p=>p.total>=lv);let ws=el;
    if(el.length>1){const best=Math.max(...el.map(p=>sc.get(p)));ws=el.filter(p=>sc.get(p)===best)}
    const each=Math.floor(amt/ws.length);ws.forEach(p=>won.set(p,won.get(p)+each));
    won.set(ws[0],won.get(ws[0])+amt-each*ws.length);prev=lv;
  }
  let rest=0;G.players.forEach(p=>rest+=Math.max(0,p.total-prev));
  if(rest){const top=L.reduce((a,b)=>b.total>a.total?b:a);won.set(top,won.get(top)+rest)}
  G.players.forEach(p=>{p.won=won.get(p)-p.total;p.stack+=won.get(p)});
  let winners=G.players.filter(p=>p.won>0);const split=!winners.length;
  if(split)winners=L; // 모두 같은 족보라 낸 만큼 돌려받은 경우
  G.result={split,showdown:L.length>1,winners:winners.map(p=>({name:p.name,net:p.won,hand:L.length>1?handName([...p.cards,...G.board]):''})),myNet:me().won,
    busted:G.players.filter(p=>!p.out&&p.stack<=0&&!p.human).map(p=>p.name)};
  // 칩을 다 잃으면 탈락. 리바이 없음.
  G.players.forEach(p=>{if(!p.out&&p.stack<=0)p.out=true});
  const left=alive().length;
  if(me().out){G.over='lost';G.place=left+1}else if(left===1){G.over='won';G.place=1}
  G.handOver=true;G.waiting=false;G.toAct=-1;UI.render();
  UI.sfx?.(G.over==='won'?'champ':G.over==='lost'?'bust':me().won>0?'win':'pot');
}
// 승률 계산에 넣을 상대 수. 플랍 이후는 남은 사람 전부.
// 프리플랍은 아직 차례가 안 온 사람 대부분이 접으므로, 이미 돈을 넣은 사람 + 남은 사람 4명당 1명.
function effOpp(p){
  const others=G.players.filter(q=>q!==p&&!q.folded);
  if(G.street>0)return others.length;
  const inn=others.filter(q=>q.vpip||q.allin).length;
  return Math.max(1,Math.min(others.length,inn+Math.round((others.length-inn)*0.25)));
}
const r10=x=>Math.max(10,Math.round(x/10)*10);
function botAct(p){
  const opp=effOpp(p),pot=potTotal(),toCall=Math.min(G.currentBet-p.bet,p.stack);
  const eq=equity(p.cards,G.board,opp,250).eq+(Math.random()-0.5)*0.1;
  const avg=1/(opp+1),raiseTh=avg+0.13+p.tight,cr=canRaise(p)&&G.raises<3,rnd=Math.random();
  if(toCall>0){
    const need=toCall/(pot+toCall)+0.04+(G.street?0.05:0)+p.tight;
    if(eq<need)return cr&&rnd<0.03?act(p,'raise',G.currentBet+r10(pot*0.7)):act(p,'fold');
    if(cr&&eq>raiseTh+0.08&&rnd<0.6)return act(p,'raise',G.currentBet+r10((pot+toCall)*(0.6+Math.random()*0.4)));
    return act(p,'call');
  }
  if(cr&&((eq>raiseTh&&rnd<0.7)||rnd<0.06))return act(p,'raise',G.currentBet+r10(pot*(0.5+Math.random()*0.3)));
  act(p,'call');
}
function analyze(){
  const p=me(),opp=effOpp(p),pot=potTotal(),toCall=Math.min(G.currentBet-p.bet,p.stack);
  const e=equity(p.cards,G.board,opp,6000),eq=e.eq,avg=1/(opp+1);
  return {eq,win:e.win,tie:e.tie,opp,field:live().length-1,pot,toCall,avg,raiseTh:avg+0.13,odds:toCall>0?toCall/(pot+toCall):0,
    evCall:eq*pot-(1-eq)*toCall,canRaise:canRaise(p),outs:drawOuts(p.cards,G.board),street:G.street,
    cards:p.cards.slice(),board:G.board.slice()};
}
const pct=x=>Math.round(x*100)+'%';
// 169가지 시작 패의 프리플랍 승률(‰). 상대 1~8명이 무작위 패일 때, 패당 12,000회 시뮬레이션. 행·열은 A→2, 대각선 위가 수티드.
const PRE=["853671668656647633628615594598592581573655828623621617597587580571562551537533646616793594600571559543534526521510497638604578770576556539523505499494488475630605578553748544519506495468462454449601571549534525718512493475456446434423599562541512494471689490457440420403401593550524498476460452660451436420393386581536511474456447424423630433412390378582539501465443431425402396606417402374564532485468435411395384386380571378372558514486452424396373372360369351536363547504469444417389373347342342330325500", "734508498489467449438429406412402394384484686466457449423401391390371368364355464446654439427412380363361350343331331449433411612420398376352339321320315304437421396390579389363350324308301303291414394371358354537353336323304290275266400368353345328324503341319304287261258388360333319315307300465315305285268245386346311298290283282285434301285273251383340309296263270265266273407288270254375328316280261244241244243263371265249361323292278257240223218233231221333246356309286269243227219206213216210202308", "645415399383368353335325312325306302288387583376366361336308299290279278271260370349534357346316296273267262261254248360330329496339313291274256246246230224338323309306449311285270250227224219220318301282282276404278268245233213211203295274261248254245375267250230209193194291259239234230231238347245235217197186277254233211213211210215313241220200190280246226215193187201197200288225210199263232209201186161168175176190259208191266221207192184164163160166169163245184256226198184179163160140145156147135218", "568357334318309284278260253259253245248329502324312301262249240238234225220214298293451298290260239222217217208194203284286263406287260237219201197193188185279265258257361259245221204182180174175242241232226223329234225199178174170162240210211202202200290212205193175158153223197182186185188182269212190179166148215190181167166165166165247193178169161220190177160140145144155156226183180162223183164155143126138141146154212169154205170165145136128121118125143129190145198169147140130122112106116121117105177", "490308296274263236238220215223217215210287427279265265226213203202192185180180261251378261256224212194189178181165168239247224339252232204190178166168156154228224216211300227200182180161154154146198188188185194265204187175157148144146194174166169170162236189174163151139131187168148146150153156223175172154141128173156143133141133137143205170158145133176154138133118122121128130182167152142177146127126111102105113121126172150142170144130117108099094097105113108160132158134128116104099091089093101091085155", "432278254250235205204197190193199185188245377251242224204186184177163170166160225220336227222194182173162162148148150206204195280221195181169144145142138139195193186183248197182164153139134132132169165158159161228173168155136131123117160147140142145140204164157146130119115150141123126127125135185158148135122115144130118114110120123120177155140129116150123116104101098110111117161149137124144119111109095085092094106114153133120139122105100094082075082089100095147113139112103100087084070073077087087077145", "391250237223207192177171170169168171160214323224215200182166160156148150148136198191284206199182165152143146135134136180177174247200178155145137129131126124163168162165220179166148135125121118114145138139142140195156150141120116108106137122124119129122178156143128121109112131120106107107112115166139128118111101126113105087098105100107156136135120107128111098089086083090095104146132126117126102098087077075081084092098138120117124101094083078069063073076090081136109118093084079078068067061071076076069130", "346221213199185168161157152162157155148196297206190179163144149141137133135131178171244185179164146128125128131121117152155149211183162144133124117114116113150153146145195155146133121111110107104130125117116124173148135121113101099094119106109108110111160138128122112096095116100094091095099102145134127115101096109094088081087087088097140132120115102123091080079067077081087095133125119103114094083072067061069073084089132118107106088078073070062059066068081077125093101088074071067060057054059068064059123"];
const cellCode=(i,j)=>RANK_CH[12-Math.min(i,j)]+RANK_CH[12-Math.max(i,j)]+(i===j?'':i<j?'s':'o');
function cellOf(cs){const a=12-(cs[0]>>2),b=12-(cs[1]>>2),hi=Math.min(a,b),lo=Math.max(a,b);return a===b?[a,a]:(cs[0]&3)===(cs[1]&3)?[hi,lo]:[lo,hi]}
function cellCombos(i,j,dead){
  const r1=12-i,r2=12-j,out=[];
  for(let s1=0;s1<4;s1++)for(let s2=0;s2<4;s2++){
    if(i===j?s1>=s2:i<j?s1!==s2:s1===s2)continue;
    const a=r1*4+s1,b=r2*4+s2;if(!dead[a]&&!dead[b])out.push([a,b])}
  return out;
}
// 한 칸(패 종류)의 승률. 프리플랍은 표에서, 보드가 깔리면 그 보드에서 가능한 조합을 돌려서 계산.
function cellEquity(i,j,a,iters){
  if(!a.board.length)return {eq:+PRE[a.opp-1].substr((i*13+j)*3,3)/1000,w:i===j?6:i<j?4:12};
  const dead=new Uint8Array(52);a.board.forEach(c=>dead[c]=1);
  const cs=cellCombos(i,j,dead);if(!cs.length)return null;
  const per=Math.ceil(iters/cs.length);let e=0;
  for(const c of cs)e+=equity(c,a.board,a.opp,per).eq;
  return {eq:e/cs.length,w:cs.length};
}
// 채점과 같은 기준으로 그 승률이면 무엇이 최선인지
function bestOf(eq,a){
  const M=0.03;
  if(a.toCall>0){
    if(eq<a.odds-M)return 'fold';
    if(eq>=a.raiseTh&&a.canRaise)return 'raise';
    if(eq<a.odds+M)return eq>=a.odds?'call':'fold';
    return 'call';
  }
  return eq>=a.raiseTh&&a.canRaise?'raise':'call';
}
// 채점: 승률 vs 필요 승률(팟 오즈) vs 레이즈 기준
function grade(a,choice){
  const M=0.03;let best,ok=[],why;
  const lead=a.toCall>0
    ?`${a.toCall}을 콜하면 ${a.pot+a.toCall}짜리 {팟}을 두고 겨룹니다. {팟 오즈}로 따진 필요 승률은 ${pct(a.odds)}, 보이는 카드로 계산한 내 {승률}은 ${pct(a.eq)}입니다.`
    :`앞에 베팅이 없어 공짜로 다음 카드를 볼 수 있습니다. 내 {승률}은 ${pct(a.eq)}, 상대 ${a.opp}명일 때 평균은 ${pct(a.avg)}입니다.`;
  const value=`상대 ${a.opp}명 기준 평균 ${pct(a.avg)}를 크게 넘는 패입니다. 유리할 때 판을 키우는 {밸류 벳} 자리라 ${a.toCall>0?'{레이즈}':'{벳}'}가 최선입니다.`;
  if(a.toCall>0){
    if(a.eq<a.odds-M){best='fold';why='승률이 필요 승률에 못 미칩니다. 이런 콜을 반복하면 길게 봐서 칩이 줄어드니 {폴드}가 맞습니다.'}
    else if(a.eq>=a.raiseTh&&a.canRaise){best='raise';ok=['call'];why=value}
    else if(a.eq<a.odds+M){best=a.eq>=a.odds?'call':'fold';ok=[best==='call'?'fold':'call'];why='필요 승률과 거의 같은 경계선입니다. {콜}과 {폴드}의 기대값 차이가 아주 작습니다.'}
    else{best='call';if(a.canRaise&&a.eq>=a.avg+0.05)ok=['raise'];why='필요 승률은 넘지만 판을 키울 만큼 앞서지는 않습니다. {콜}이 맞습니다.'}
  }else{
    if(a.eq>=a.raiseTh&&a.canRaise){best='raise';ok=['call'];why=value}
    else{best='call';if(a.canRaise&&a.eq>=a.avg+0.05)ok=['raise'];why='확실히 앞선다고 보기 어렵습니다. {체크}로 팟을 작게 두고 다음 카드를 보는 쪽이 맞습니다.'}
  }
  const g=choice===best?'best':ok.includes(choice)?'ok':'bad';
  let note='';
  if(g!=='best'){
    if(choice==='fold'&&a.toCall===0)note='공짜로 볼 수 있을 때의 폴드는 얻는 것 없이 팟 지분만 버립니다.';
    else if(choice==='fold')note='이길 확률에 비해 콜 값이 싼 자리였습니다. 접으면 그 차익을 포기하게 됩니다.';
    else if(choice==='call'&&best==='raise')note='틀린 선택은 아니지만, 유리한 패로 받을 수 있는 칩을 덜 받았습니다.';
    else if(choice==='call'&&best==='fold')note=g==='ok'?'':'콜 한 번의 {EV}가 음수입니다. 드로우가 있어도 값이 맞을 때만 따라가야 합니다.';
    else if(choice==='raise'&&g==='ok')note='평균보다는 좋은 패라 공격적으로 가도 크게 나쁘지 않습니다. 다만 확률상 최선은 아닙니다.';
    else if(choice==='raise')note='승률 근거 없이 판을 키웠습니다. {블러프}는 상대를 읽어야 성립하는데, 이 채점은 확률만 봅니다.';
  }
  const outs=a.outs?`{아웃츠} ${a.outs}장: 스트레이트 이상을 완성하는 카드입니다. {4·2 법칙}으로 어림하면 약 ${Math.min(99,a.outs*(a.street===1?4:2))}%.`:'';
  return {g,choice,best,lead,why,note,outs,a};
}
function humanAct(type,to){
  if(!G.waiting)return;const a=G.analysis;
  if(type==='raise'&&!a.canRaise)return;
  const fb=grade(a,type);fb.handNo=G.handNo;G.feedback=fb;G.stats.n++;G.stats[fb.g]++;
  G.log.unshift({g:fb.g,street:a.street,cards:a.cards,choice:type,best:fb.best,bet:a.toCall>0});if(G.log.length>40)G.log.pop();
  G.waiting=false;act(me(),type,to);G.lastActor=0;G.toAct=-1;UI.render();UI.later(step,450);
}
//</engine>

/* ---------- 화면 ---------- */
const GLOSS=[
  ['홀 카드','나만 보는 손패 2장. 이 2장과 바닥의 5장 중 가장 좋은 5장으로 족보를 만듭니다.'],
  ['커뮤니티 카드','테이블 가운데 깔려 모두가 함께 쓰는 카드 5장. 보드라고도 합니다.'],
  ['포켓 페어','손패 2장이 같은 숫자인 것. 표기는 QQ, 77처럼 숫자를 두 번 씁니다.'],
  ['수티드','손패 2장의 무늬가 같은 것. 표기는 AKs처럼 끝에 s(suited)를 붙입니다. 플러시 가능성이 생겨 같은 숫자의 오프수트보다 승률이 2~4%p쯤 높습니다. 표기에서 T는 10입니다.'],
  ['오프수트','손패 2장의 무늬가 다른 것. 표기는 AKo처럼 끝에 o(offsuit)를 붙입니다.'],
  ['수티드 커넥터','무늬가 같고 숫자가 이어진 손패. 예: 9♠8♠ (98s). 플러시와 스트레이트를 둘 다 노릴 수 있습니다.'],
  ['칩 색','자리 앞 칩 더미는 액면가별로 색이 다릅니다. 빨강 5 · 초록 25 · 검정 100 · 보라 500 · 노랑 1,000 · 주황 5,000.'],
  ['레인지','한 사람이 그 상황에서 들고 있을 수 있는 패 전체의 묶음. 한 가지 패를 맞히려 하지 않고 범위로 생각하는 것이 핵심입니다.'],
  ['레인지 표','169가지 시작 패를 13×13 칸에 펼친 표. 대각선은 포켓 페어, 오른쪽 위는 수티드, 왼쪽 아래는 오프수트입니다. 색으로 그 패의 권장 행동을 보여줍니다. 이 게임의 표는 솔버가 만든 GTO 차트가 아니고, 지금 자리의 승률 채점 기준으로 칠한 것입니다.'],
  ['GTO','게임 이론 최적(Game Theory Optimal). 상대가 어떻게 대응해도 손해 보지 않는 균형 전략. 솔버로 계산하며, 포지션·스택·베팅 크기가 정해진 한 상황에만 맞는 답입니다.'],
  ['풀 링','9~10명이 앉는 정원 테이블. 사람이 많을수록 누군가 강한 패를 들었을 확률이 높아 더 좋은 패로만 참여합니다. 6명 테이블은 6맥스라고 부릅니다.'],
  ['블라인드','카드를 보기 전에 의무로 내는 돈. 딜러 버튼 왼쪽이 스몰 블라인드(SB), 그 왼쪽이 두 배인 빅 블라인드(BB)를 냅니다.'],
  ['블라인드 레벨','토너먼트에서 블라인드가 오르는 단계. 이 게임은 8판마다 한 단계씩 오릅니다. 블라인드가 커질수록 기다리기만 하면 칩이 말라 갑니다.'],
  ['딜러 버튼','D 표시. 매 판 왼쪽으로 한 칸씩 돕니다. 플랍 이후에는 버튼이 가장 마지막에 행동해 정보가 가장 많습니다.'],
  ['포지션','행동 순서상의 자리. 늦게 행동할수록 남의 선택을 보고 결정할 수 있어 유리합니다.'],
  ['프리플랍','손패 2장만 받고 바닥 카드가 깔리기 전의 첫 베팅 라운드.'],
  ['플랍','바닥에 처음 3장이 한꺼번에 깔리는 단계.'],
  ['턴','네 번째 바닥 카드.'],
  ['리버','다섯 번째이자 마지막 바닥 카드.'],
  ['쇼다운','마지막 베팅이 끝나고 남은 사람끼리 패를 공개해 승자를 가리는 것.'],
  ['팟','이번 판에 모인 칩 전체.'],
  ['체크','앞에 베팅이 없을 때 돈을 내지 않고 차례를 넘기는 것.'],
  ['벳','그 라운드에서 처음으로 돈을 거는 것.'],
  ['콜','앞사람이 건 금액만큼 맞춰 내고 판에 남는 것.'],
  ['레이즈','앞사람의 베팅보다 더 올려 거는 것.'],
  ['폴드','패를 버리고 이번 판을 포기하는 것. 이미 낸 칩은 돌려받지 못합니다.'],
  ['올인','가진 칩을 전부 거는 것.'],
  ['림프','프리플랍에서 레이즈 없이 빅 블라인드 금액만 콜하고 들어가는 것.'],
  ['승률','에퀴티(equity)라고도 합니다. 지금 패를 끝까지 깠을 때 팟을 가져갈 확률. 이 게임은 상대 패를 전부 무작위로 놓고 수천 번 돌려 추정합니다.'],
  ['팟 오즈','콜에 드는 값과 얻을 팟의 비율. 필요 승률 = 콜 금액 ÷ (현재 팟 + 콜 금액). 내 승률이 이보다 높으면 콜이 이득입니다. 예: 팟 300에 100을 콜하면 100÷400 = 25%.'],
  ['EV','기대값(Expected Value). 같은 선택을 무한히 반복했을 때 한 번당 평균 손익. 콜 EV = 승률 × 팟 − (1 − 승률) × 콜 금액. 양수면 이득인 선택입니다.'],
  ['아웃츠','내 패를 완성해 주는 남은 카드 수. 예: 같은 무늬 4장이면 플러시 아웃츠는 9장.'],
  ['4·2 법칙','아웃츠로 승률을 빨리 어림하는 법. 플랍에서는 아웃츠 × 4, 턴에서는 아웃츠 × 2가 대략 완성 확률(%)입니다.'],
  ['드로우','아직 완성되지 않았지만 한 장만 더 오면 강해지는 패. 플러시 드로우, 스트레이트 드로우 등.'],
  ['밸류 벳','내 패가 앞서 있을 때, 더 약한 패에게 콜을 받아 돈을 벌려고 거는 베팅.'],
  ['블러프','약한 패로 베팅해 상대가 더 좋은 패를 접게 만드는 것.'],
  ['세미 블러프','지금은 약하지만 드로우가 있어 완성되면 이길 수 있는 패로 하는 블러프.'],
  ['키커','족보가 같을 때 승부를 가르는 나머지 높은 카드. A-K와 A-9가 둘 다 A 원페어면 K 키커가 이깁니다.'],
  ['넛','현재 보드에서 나올 수 있는 가장 강한 패.'],
  ['사이드 팟','누군가 올인해 더 못 따라올 때, 남은 사람들끼리 따로 겨루는 팟.']
];
const TERMS=new Set(GLOSS.map(g=>g[0]));
const RANK_EX=[['로열 플러시','As Ks Qs Js Ts'],['스트레이트 플러시','9h 8h 7h 6h 5h'],['포카드','Qs Qh Qd Qc 4s'],['풀하우스','Jh Jd Jc 8s 8h'],['플러시','Ad Jd 8d 6d 3d'],['스트레이트','Ts 9d 8h 7c 6s'],['트리플','7s 7h 7d Kc 2s'],['투페어','Ks Kd 5h 5c 9s'],['원페어','Ah Ac Jd 8s 3c'],['하이카드','Ad Js 8h 5c 2d']];
const $=id=>root.querySelector('#'+id);
const fmt=n=>n.toLocaleString('ko-KR');
const T=s=>s.replace(/\{([^}]+)\}/g,(m,t)=>TERMS.has(t)?`<button type="button" class="term" data-term="${t}">${t}</button>`:t);
const termBtn=(t,label=t)=>`<button type="button" class="term" data-term="${t}">${label}</button>`;
const parse=s=>s.split(' ').map(x=>RANK_CH.indexOf(x[0])*4+'shdc'.indexOf(x[1]));
const actName=(t,bet)=>t==='call'?(bet?'콜':'체크'):t==='raise'?(bet?'레이즈':'벳'):'폴드';
const ui={frac:0.75,timer:null,handNo:-1,boardShown:0,feedback:undefined};
const calm=()=>opts.reducedMotion||matchMedia('(prefers-reduced-motion:reduce)').matches;
const compact=matchMedia('(max-width:960px)');

/* 실제 카드처럼: 모서리 인덱스 + 숫자만큼의 무늬 배치, J·Q·K는 액자 */
const PL=21,PR=39,PT=20,PB=64,PM=42,Q1=34.7,Q2=49.3;
const SIDES=[[PL,PT],[PR,PT],[PL,PB],[PR,PB]],SIDE8=[...SIDES,[PL,Q1],[PR,Q1],[PL,Q2],[PR,Q2]];
const PIPS={2:[[30,PT],[30,PB]],3:[[30,PT],[30,PM],[30,PB]],4:SIDES,5:[...SIDES,[30,PM]],6:[...SIDES,[PL,PM],[PR,PM]],
  7:[...SIDES,[PL,PM],[PR,PM],[30,31]],8:[...SIDES,[PL,PM],[PR,PM],[30,31],[30,53]],9:[...SIDE8,[30,PM]],10:[...SIDE8,[30,27.3],[30,56.7]]};
function cardSVG(c){
  const r=c>>2,s=c&3,red=s===1||s===2,col=red?'#c8102e':'#14181c',lab=RANK_KO[r];
  const pip=(x,y,k,flip)=>`<use href="#s${s}" transform="translate(${x} ${y}) scale(${k})${flip?' rotate(180)':''}"/>`;
  let body;
  if(r<=8)body=PIPS[r+2].map(([x,y])=>pip(x,y,.46,y>PM)).join('');
  else if(r===12)body=pip(30,42,1.35);
  else body=`<rect x="15.5" y="13" width="29" height="58" rx="2" fill="${red?'#fdeeea':'#eceff2'}" stroke="${col}" stroke-width=".8"/>${pip(22,21.5,.34)}${pip(38,62.5,.34,true)}<text x="30" y="51.5" text-anchor="middle" font-size="27">${lab}</text>`;
  const idx=`<text x="8.3" y="14.5" text-anchor="middle" font-size="${lab==='10'?10.5:13}"${lab==='10'?' letter-spacing="-1.3"':''}>${lab}</text>${pip(8.3,22.5,.3)}`;
  return `<svg viewBox="0 0 60 84" fill="${col}" role="img" aria-label="${SUIT_CH[s]}${lab}"><g font-family="Georgia,'Times New Roman',serif" font-weight="700">${idx}<g transform="rotate(180 30 42)">${idx}</g>${body}</g></svg>`;
}
const cardHTML=(c,cls='')=>`<span class="card ${cls}">${cardSVG(c)}</span>`;
const BACK='<span class="card back"></span>';
// 손패 표기: AKs(수티드) / AKo(오프수트) / QQ(포켓 페어)
function holeName(cs){
  const [a,b]=cs.slice().sort((x,y)=>(y>>2)-(x>>2)),ra=a>>2,rb=b>>2,code=RANK_CH[ra]+RANK_CH[rb];
  if(ra===rb)return {code,term:'포켓 페어'};
  const s=(a&3)===(b&3),conn=ra-rb===1||(ra===12&&rb===0);
  return {code:code+(s?'s':'o'),term:s?(conn?'수티드 커넥터':'수티드'):'오프수트'};
}
// 금액을 액면가별 칩 개수로. 작은 칩을 조금 남겨 실제 스택처럼 보이게 함.
function chipBreak(v){
  const out=[];let q;
  out.push([5,(v%25)/5]);v-=v%25;
  q=v/25;let n=q%4+(q>=8?4:0);out.push([25,n]);v-=n*25;
  q=v/100;n=q%5+(q>=10?5:0);out.push([100,n]);v-=n*100;
  q=v/500;n=q%2+(q>=4?2:0);out.push([500,n]);v-=n*500;
  q=v/1000;const big=q>=10?Math.floor(q/5)-1:0;out.push([1000,q-big*5],[5000,big]);
  return out.filter(x=>x[1]>0).reverse();
}
const chipViz=v=>v>0?`<span class="chips" aria-hidden="true">${chipBreak(v).map(([d,n])=>`<i class="c${d}">${'<b></b>'.repeat(Math.min(n,14))}</i>`).join('')}</span>`:'';

/* 효과음: 파일 없이 Web Audio로 합성. 브라우저 정책상 첫 클릭·키 입력 뒤부터 재생됨 */
const snd={ctx:null,on:true,noise:null,out:null};
try{snd.on=localStorage.getItem('holdem-sound')!=='off'}catch{}
function unlock(){
  if(!snd.on)return;
  try{
    // 아이폰 무음 스위치가 켜져 있어도 게임 소리가 나도록 (Safari 17+)
    try{if(navigator.audioSession)navigator.audioSession.type='playback'}catch{}
    if(snd.ctx&&snd.ctx.state==='running')return;
    snd.unlockAt=performance.now();
    if(!snd.ctx){snd.ctx=opts.audio;
      const n=snd.ctx.sampleRate*0.3,buf=snd.ctx.createBuffer(1,n,snd.ctx.sampleRate),d=buf.getChannelData(0);
      for(let i=0;i<n;i++)d[i]=Math.random()*2-1;snd.noise=buf;
      // 전체 음량: 압축기로 작은 소리를 키우고 찢어짐은 막음
      const comp=snd.ctx.createDynamicsCompressor(),g=snd.ctx.createGain();
      comp.threshold.value=-20;comp.knee.value=12;comp.ratio.value=4;g.gain.value=2.2;
      comp.connect(g).connect(opts.output);snd.out=comp;snd.master=g;
      listen(snd.ctx,'statechange',paintSnd)}
    const greet=()=>{paintSnd();if(!snd.greeted&&snd.ctx.state==='running'){snd.greeted=true;setTimeout(()=>sfx('chip'),30)}};
    if(snd.ctx.state==='running')greet();
    else{
      snd.ctx.resume().then(greet,()=>{});
      // 구형 Safari용: 사용자 입력 안에서 빈 소리를 한 번 재생해야 잠금이 풀림
      const b=snd.ctx.createBufferSource();b.buffer=snd.ctx.createBuffer(1,1,22050);b.connect(opts.output);b.start(0);
    }
  }catch{}
}
function tone(f,t0,dur,vol,type='sine',f2){
  const c=snd.ctx,o=c.createOscillator(),g=c.createGain(),t=c.currentTime+t0;
  o.type=type;o.frequency.setValueAtTime(f,t);if(f2)o.frequency.exponentialRampToValueAtTime(f2,t+dur);
  g.gain.setValueAtTime(0.0001,t);g.gain.exponentialRampToValueAtTime(vol,t+0.006);g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
  o.connect(g).connect(snd.out);o.start(t);o.stop(t+dur+0.02);
}
function hiss(t0,dur,vol,f1,f2,q=1.2){
  const c=snd.ctx,src=c.createBufferSource(),bp=c.createBiquadFilter(),g=c.createGain(),t=c.currentTime+t0;
  src.buffer=snd.noise;bp.type='bandpass';bp.Q.value=q;bp.frequency.setValueAtTime(f1,t);bp.frequency.exponentialRampToValueAtTime(f2,t+dur);
  g.gain.setValueAtTime(0.0001,t);g.gain.exponentialRampToValueAtTime(vol,t+0.008);g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
  src.connect(bp).connect(g).connect(snd.out);src.start(t);src.stop(t+dur+0.02);
}
function sfx(name){
  if(gone||!snd.on||!snd.ctx||snd.ctx.state!=='running')return;
  try{
    const r=()=>0.94+Math.random()*0.12;
    if(name==='card'){hiss(0,0.09,0.22,5200*r(),1700,0.9);tone(190*r(),0.07,0.04,0.05,'triangle')}
    else if(name==='flip')hiss(0,0.06,0.16,2400,4200,1.5);
    else if(name==='chip'){for(let i=0;i<3;i++)tone((2500+i*640)*r(),i*0.045,0.05,0.085,'triangle')}
    else if(name==='check'){tone(165,0,0.06,0.3,'sine',110);tone(165,0.11,0.06,0.26,'sine',110)}
    else if(name==='fold')hiss(0,0.17,0.13,1500,480,0.8);
    else if(name==='turn'){tone(784,0,0.14,0.09);tone(1047,0.1,0.2,0.09)}
    else if(name==='pot'){for(let i=0;i<6;i++)tone((2300+Math.random()*1500),i*0.04,0.05,0.06,'triangle')}
    else if(name==='win'){for(let i=0;i<6;i++)tone((2300+Math.random()*1500),i*0.04,0.05,0.06,'triangle');[523,659,784].forEach((f,i)=>tone(f,0.12+i*0.1,0.28,0.1))}
    else if(name==='champ')[523,659,784,1047,1319].forEach((f,i)=>tone(f,i*0.12,0.4,0.11));
    else if(name==='bust'){tone(330,0,0.3,0.1,'sine',247);tone(247,0.26,0.5,0.1,'sine',165)}
  }catch{}
}
function raiseTo(){
  const p=me(),a=G.analysis,max=p.bet+p.stack,minTo=Math.min(G.currentBet+G.minRaise,max);
  if(ui.frac===Infinity)return max;
  return Math.max(minTo,Math.min(max,G.currentBet+r10((a.pot+a.toCall)*ui.frac)));
}
const UI={
  sfx,
  later(fn,ms){clearTimeout(ui.timer);ui.timer=setTimeout(fn,ms)},
  pause(kind){
    if(calm())return 450;
    return kind==='deal'?alive().length*2*60+330+340:me().folded?750:1050;
  },
  render(){
    if(ui.handNo!==G.handNo||G.handOver)renderHud();
    renderRing();renderCenter();renderActions();
    // 봇 차례마다 169칸 표와 설명을 다시 그리면 읽고 있는 칸의 초점이 사라진다.
    if(ui.feedback!==G.feedback){ui.feedback=G.feedback;renderCoach()}
    animate();
  }
};
function seatPos(i){
  const theta=(90+i*360/G.players.length)*Math.PI/180;
  return `--seat-x:${Math.cos(theta).toFixed(4)};--seat-y:${Math.sin(theta).toFixed(4)}`;
}
function renderHud(){
  const left=G.PER-((G.handNo-1)%G.PER),max=G.level===LEVELS.length-1;
  $('hud').innerHTML=`<span class="hand-no"><b>${G.handNo}</b>판</span>
    <span>${termBtn('블라인드 레벨','레벨')} <b>${G.level+1}</b></span>
    <span>${termBtn('블라인드')} <b>${fmt(G.sb)}/${fmt(G.bb)}</b></span>
    <span class="level-up">${max?'최고 레벨':`인상까지 <b>${left}</b>판`}</span>
    <span>생존 <b>${alive().length}/${G.players.length}</b></span>
    <span class="initial">시작 칩 <b>${fmt(G.START)}</b></span>`;
}
function renderRing(){
  const dealing=ui.handNo!==G.handNo&&!calm();let h='';
  G.players.forEach((p,i)=>{
    const show=G.handOver&&G.result?.showdown&&!p.folded;
    let hole='';
    if(!p.folded||(p.human&&!p.out)){
      if(p.human)hole=p.cards.map(c=>cardHTML(c,dealing?'down':'')).join('');
      else hole=show?p.cards.map(c=>cardHTML(c,'reveal')).join(''):BACK+BACK;
    }
    const win=G.handOver&&p.won>0;
    const last=p.out?'탈락':win?`+${fmt(p.won)}`:p.last;
    const commitment=p.bet>0&&!G.handOver?(p.folded?'':`이번 라운드 ${fmt(p.bet)}칩`):'';
    const tag=i===G.sbI?'SB':i===G.bbI?'BB':'';
    const dealer=i===G.dealer?'<span class="dbtn" title="딜러 버튼">D</span>':'';
    const bet=p.bet>0&&!G.handOver?`<span class="bet">${fmt(p.bet)}</span>`:'';

    h+=`<div class="seat ${p.human?'me':''} ${p.out?'out':p.folded?'folded':''} ${G.toAct===i?'turn':''} ${win?'win':''}" data-i="${i}" style="${seatPos(i)}">
      <div class="hole">${hole}${chipViz(p.stack)}</div>
      <div class="plate" title="${commitment}">${dealer}<div class="name">${p.name}${tag&&!p.out?`<span class="tag">${tag}</span>`:''}</div><div class="stack num">${fmt(p.stack)}</div>${last||bet?`<div class="last">${last||bet}</div>`:''}</div></div>`;
  });
  $('ring').innerHTML=h;
}
function renderCenter(){
  let b='';const fresh=!calm();
  for(let i=0;i<5;i++)b+=i<G.board.length?cardHTML(G.board[i],fresh&&i>=ui.boardShown?'down new':''):'<span class="card slot"></span>';
  $('center').innerHTML=`<div class="street">${STREET_KO.map((s,i)=>`<button type="button" class="term ${i===G.street?'on':''}" data-term="${s}">${s}</button>`).join('')}</div>
    <div class="boardrow"><span class="card back deck" id="deck"></span><div class="cards">${b}</div></div>
    <div class="pot">${chipViz(potTotal())}${termBtn('팟')}<strong>${fmt(potTotal())}</strong></div>`;
}
/* 덱에서 카드가 날아가는 효과 */
function fly(el,k,flip){
  const d=$('deck').getBoundingClientRect(),r=el.getBoundingClientRect();
  const dx=d.left+d.width/2-(r.left+r.width/2),dy=d.top+d.height/2-(r.top+r.height/2),sc=d.width/r.width;
  const a=el.animate([{transform:`translate(${dx}px,${dy}px) rotate(${-150-Math.random()*140}deg) scale(${sc})`},{transform:'translate(0,0) rotate(0) scale(1)'}],
    {duration:330,delay:k*60,easing:'cubic-bezier(.2,.75,.3,1)',fill:'backwards'});
  setTimeout(()=>sfx('card'),k*60);
  if(flip)a.onfinish=()=>{sfx('flip');el.animate([{transform:'scaleX(1)'},{transform:'scaleX(0)'}],{duration:110}).onfinish=()=>{
    el.classList.remove('down');el.animate([{transform:'scaleX(0)'},{transform:'scaleX(1)'}],{duration:140})}};
}
function animate(){
  if(ui.handNo!==G.handNo){
    ui.handNo=G.handNo;ui.boardShown=0;
    if(!calm()){
      const n=G.players.length,order=[];
      for(let k=1;k<=n;k++){const i=(G.dealer+k)%n;if(!G.players[i].out)order.push(i)}
      let c=0;
      for(let round=0;round<2;round++)for(const i of order){
        const el=root.querySelector(`.seat[data-i="${i}"] .hole`)?.children[round];
        if(el)fly(el,c++,i===0);
      }
    }
  }
  root.querySelectorAll('.card.new').forEach((el,k)=>fly(el,k*1.5,true));
  ui.boardShown=G.board.length;
}
function renderActions(){
  const el=$('actions'),p=me();
  if(G.handOver&&G.result){
    const r=G.result,w=r.winners.map(x=>`${x.name}${x.hand?` (${x.hand})`:''}`).join(', ');
    const mine=r.myNet>0?`+${fmt(r.myNet)} 획득`:r.myNet<0?`${fmt(r.myNet)} 손실`:'변동 없음';
    let extra=r.busted.length?` · ${r.busted.join(', ')} 탈락`:'',btn='다음 판',big=r.split?'무승부, 팟을 나눕니다':w+' 승리';
    if(G.over==='lost'){big=`칩을 모두 잃었습니다. ${G.players.length}명 중 ${G.place}위`;btn='새 토너먼트'}
    if(G.over==='won'){big=`우승! ${G.players.length}명 중 1위`;btn='새 토너먼트'}
    el.innerHTML=`<div class="result"><p class="big">${big}</p><p class="ask">${G.over?w+' 승리 · ':''}이번 판 내 결과 <strong class="num">${mine}</strong>${extra}</p>
      <button class="next" id="next" type="button">${btn}<small>Enter</small></button></div>`;
    $('announce').textContent=big+' · '+mine;
    $('next').onclick=nextHand;return;
  }
  const hh=p.cards.length?holeName(p.cards):null;
  const hand=hh?`<strong class="num">${hh.code}</strong> ${G.board.length?handName([...p.cards,...G.board]):termBtn(hh.term)}`:'';
  if(!G.waiting){
    const t=G.toAct>0?`${G.players[G.toAct].name} 차례`:G.street===0&&!G.players.some(q=>q.acted)?'카드를 돌리는 중':'진행 중';
    const status=p.folded?'폴드':p.allin?'올인':'';
    el.innerHTML=`<div class="waiting"><span class="wait-dot"></span>${t}</div>
      <p class="ask">${hand}${status?' · '+status:''} · 상대 ${live().filter(q=>!q.human).length}명</p>`;
    return;
  }
  const a=G.analysis,to=a.canRaise?raiseTo():0;
  const sizes=[[0.5,'½ 팟'],[0.75,'¾ 팟'],[1,'팟'],[Infinity,'올인']];
  const checking=a.toCall===0,call=checking?'체크':a.toCall===p.stack?'올인 콜':'콜';
  const raise=G.currentBet>0?'레이즈':'벳';
  const amount=a.canRaise?(to===p.bet+p.stack?'올인 ': '')+fmt(to):'불가';
  $('announce').textContent=`내 차례. ${call} ${a.toCall}. 팟 ${fmt(a.pot)}.`;
  el.innerHTML=`<p class="ask"><span class="my-turn">내 차례</span><span>${hand}</span>
      <span>${checking?'체크 가능':`${termBtn('팟 오즈','필요 승률')} <strong class="num">${pct(a.odds)}</strong>`}</span>
      <span class="field">상대 ${a.field}명</span></p>
    <div class="btns">
      <button class="act fold" data-a="fold" type="button">폴드<kbd>F</kbd><small>패 버리기</small></button>
      <button class="act" data-a="call" type="button">${call}<kbd>C</kbd><small>${checking?'추가 칩 없음':fmt(a.toCall)+' 추가'}</small></button>
      <button class="act raise" data-a="raise" type="button" ${a.canRaise?'':'disabled'}>${raise}<kbd>R</kbd><small>${a.canRaise?'총 ':''}${amount}</small></button>
    </div>
    <div class="sizes"><span>${raise} 크기</span>${sizes.map(([f,l])=>`<button type="button" data-f="${f}" ${a.canRaise?'':'disabled'} aria-pressed="${ui.frac===f}">${l}</button>`).join('')}
      ${a.canRaise?`<span class="raise-cost">${fmt(to-p.bet)} 추가</span>`:''}</div>`;
}
/* 레인지 표: 지금 자리에서 169가지 패 각각의 확률상 최선 */
function buildChart(f){
  const a=f.a,[mi,mj]=cellOf(a.cards),ch={cells:new Array(169).fill(undefined),done:false,mi,mj,sel:null};
  f.chart=ch;
  const fill=(from,to)=>{for(let n=from;n<to;n++){const i=Math.floor(n/13),j=n%13,c=cellEquity(i,j,a,360);
    ch.cells[n]=c&&{eq:c.eq,w:c.w,act:bestOf(c.eq,a)}}};
  const mine=()=>{ch.cells[mi*13+mj]={eq:a.eq,w:ch.cells[mi*13+mj]?.w||1,act:f.best}};
  if(!a.board.length){fill(0,169);mine();ch.done=true;return}
  let n=0;const tick=()=>{                       // 보드가 깔린 뒤에는 계산이 무거워 조금씩 나눠서
    if(gone||G.feedback!==f)return;
    fill(n,Math.min(169,n+13));n+=13;
    if(n>=169){mine();ch.done=true}
    paintRange(f);if(n<169)setTimeout(tick,0);
  };setTimeout(tick,30);
}
function rangeBody(f){
  const ch=f.chart,a=f.a,bet=a.toCall>0;let g='';const sum={raise:0,call:0,fold:0};let tot=0;
  const name=k=>actName(k,bet),selected=ch.sel??ch.mi*13+ch.mj;
  for(let n=0;n<169;n++){
    const i=Math.floor(n/13),j=n%13,c=ch.cells[n],me_=i===ch.mi&&j===ch.mj;
    const cls=c===undefined?'wait':c===null?'none':c.act;
    if(c){sum[c.act]+=c.w;tot+=c.w}
    const result=c?`${name(c.act)} · ${pct(c.eq)}`:c===null?'나올 수 없는 패':'계산 중';
    g+=`<button type="button" class="${cls}${me_?' mine':''}${ch.sel===n?' sel':''}" data-cell="${n}" tabindex="${selected===n?0:-1}"
      aria-label="${me_?'내 패 ':''}${cellCode(i,j)} · ${result}" aria-pressed="${ch.sel===n}">${cellCode(i,j)}</button>`;
  }
  const sh=k=>tot?Math.round(sum[k]/tot*100)+'%':'–';
  const n=selected,c=ch.cells[n],code=cellCode(Math.floor(n/13),n%13);
  const info=c===undefined?'계산 중…':c===null?`<b>${code}</b> · 이 보드에서는 나올 수 없는 패`:`${n===ch.mi*13+ch.mj?'내 패 ':''}<b>${code}</b> · 승률 <b>${pct(c.eq)}</b> · 확률상 최선 <b>${name(c.act)}</b>`;
  return `<p class="rinfo">${info}</p>
    <div class="grid">${g}</div>
    <div class="rlegend"><span><i style="background:var(--brass)"></i>${name('raise')} ${sh('raise')}</span><span><i style="background:#236e69"></i>${name('call')} ${sh('call')}</span>${bet?`<span><i style="background:#17302f;outline:1px solid #2b4d52"></i>폴드 ${sh('fold')}</span>`:''}<span><i style="outline:2px solid #fff;outline-offset:-2px"></i>내 패</span></div>`;
}
function rangeHTML(f){
  if(!f.chart)buildChart(f);
  const a=f.a,where=a.board.length?`이 보드(${STREET_KO[a.street]})에서`:'프리플랍에서';
  const cond=a.toCall>0?`필요 승률 ${pct(a.odds)}`:'베팅 없음';
  return `<div class="range"><h3>${termBtn('레인지 표')}</h3>
    <p class="cap">${where} 상대 ${a.opp}명, ${cond}일 때 169가지 패 각각의 확률상 최선입니다. 칸을 누르면 그 패의 승률이 나옵니다.</p>
    <div id="rangeBody">${rangeBody(f)}</div></div>`;
}
function paintRange(f,focusCell=document.activeElement?.dataset.cell){
  const el=$('rangeBody');
  if(!el||G.feedback!==f)return;
  el.innerHTML=rangeBody(f);
  if(focusCell!=null)el.querySelector(`[data-cell="${focusCell}"]`)?.focus({preventScroll:true});
}
function renderCoach(){
  const f=G.feedback,s=G.stats;let v;
  if(f){
    const a=f.a,head={best:'확률상 최선의 선택',ok:'나쁘지 않은 선택',bad:'확률상 손해인 선택'}[f.g],lab={best:'정답',ok:'무난',bad:'실수'}[f.g];
    const bet=a.toCall>0,ev=Math.round(a.evCall);
    const field=a.field===a.opp
      ? `남은 상대 ${a.field}명 모두를 무작위 패로 가정합니다.`
      : `남은 상대 ${a.field}명 중 ${a.opp}명이 끝까지 참여한다고 봅니다. 자발적으로 칩을 냈거나 올인한 상대는 모두, 나머지는 4명당 1명꼴로 계산합니다.`;
    $('reviewHint').textContent=`${f.handNo}판 · ${STREET_KO[a.street]} · ${lab}`;
    $('reviewHint').className=f.g;
    v=`<h2>${f.handNo}판 · ${STREET_KO[a.street]} 복기 <span class="pill ${f.g}">${lab}</span></h2>
      <div class="verdict ${f.g}"><div class="head">${head}</div>
        <div class="cmp">내 선택 <b>${actName(f.choice,bet)}</b> · 확률상 최선 <b>${actName(f.best,bet)}</b></div>
        <p class="assumption">${field}</p></div>
      <div class="meter" role="img" aria-label="내 승률 ${pct(a.eq)}">
        <div class="fill" style="width:${a.eq*100}%"></div>
        ${bet?`<div class="mark need" style="left:${a.odds*100}%"><span>필요 ${pct(a.odds)}</span></div>`:''}
        <div class="mark val" style="left:${a.raiseTh*100}%"><span>레이즈 기준 ${pct(a.raiseTh)}</span></div>
      </div>
      <div class="figs">
        <div class="fig"><div class="k">내 승률</div><div class="v">${pct(a.eq)}</div></div>
        <div class="fig"><div class="k">필요 승률</div><div class="v">${bet?pct(a.odds):'없음'}</div></div>
        <div class="fig"><div class="k">콜 EV</div><div class="v">${bet?(ev>0?'+':'')+fmt(ev):'0'}</div></div>
      </div>
      <p class="why">${T(f.why)}</p>
      ${f.note?`<p class="why">${T(f.note)}</p>`:''}${f.outs?`<p class="why sub">${T(f.outs)}</p>`:''}
      <details><summary>계산 근거</summary><p class="why">${T(f.lead)}</p></details>
      ${rangeHTML(f)}`;
  }else{
    $('reviewHint').textContent='족보와 선택 기준';
    $('reviewHint').className='';
    v=`<h2>첫 선택 가이드</h2>
      <p class="why">${T('내 {홀 카드} 2장과 {커뮤니티 카드} 5장 중 가장 강한 5장으로 승부합니다.')}</p>
      <button type="button" class="ranks-link" data-term="족보 순위">족보 순위 보기 <span>↗</span></button>
      <dl class="options">
        <div><dt>${termBtn('폴드')}</dt><dd>지금 패를 버리고 이번 판을 마칩니다.</dd></div>
        <div><dt>${termBtn('체크')} · ${termBtn('콜')}</dt><dd>추가 비용이 없으면 체크하고, 베팅이 있으면 그만큼 맞춥니다.</dd></div>
        <div><dt>${termBtn('벳')} · ${termBtn('레이즈')}</dt><dd>직접 베팅하거나 남이 건 금액보다 더 높입니다.</dd></div>
      </dl>
      <p class="why">${T('선택하면 내 {승률}과 {팟 오즈}를 비교해 이곳에 복기를 남깁니다.')}</p>`;
  }
  v+=`<details><summary>채점 방식과 한계</summary><p class="why sub">내 패와 공용 카드만 고정하고 상대 패를 무작위로 뽑아 6,000번 돌린 추정치입니다. 자리에 따른 차이와 상대의 베팅 성향은 반영하지 않습니다. 레인지 표는 같은 기준으로 계산한 참고 자료입니다.</p></details>`;
  const rate=s.n?Math.round(s.best/s.n*100)+'%':'–';
  const cardTxt=c=>`<span class="${(c&3)===1||(c&3)===2?'red':''}">${RANK_KO[c>>2]}${SUIT_CH[c&3]}︎</span>`;
  const log=G.log.length?`<ul class="log">${G.log.map(l=>`<li><span class="dot ${l.g}"></span><span><span class="num">${l.cards.map(cardTxt).join(' ')}</span> <span class="what num">${holeName(l.cards).code}</span> <span class="what">${STREET_KO[l.street]}</span></span><span class="what">${actName(l.choice,l.bet)}${l.g==='best'?'':' → '+actName(l.best,l.bet)}</span></li>`).join('')}</ul>`:'<p class="empty">아직 기록이 없습니다.</p>';
  $('review').scrollTop=0;
  $('coach').innerHTML=`<section class="note">${v}</section>
    <section class="note"><h2>성적</h2><div class="score"><span class="rate">${rate}</span><span>정답 ${s.best} · 무난 ${s.ok} · 실수 ${s.bad} · 총 ${s.n}번</span></div></section>
    <section class="note"><h2>복기 기록</h2>${log}</section>`;
}
function nextHand(){if(!G.handOver)return;if(G.over)fresh(G.players.length);else startHand()}
function fresh(n){clearTimeout(ui.timer);ui.handNo=-1;ui.frac=.75;newGame(n)}

/* 용어집 */
function renderGloss(q=''){
  const hit=GLOSS.filter(g=>!q||g[0].includes(q)||g[1].includes(q));
  $('glossBody').innerHTML=`<dl>${hit.map(g=>`<div class="entry" data-key="${g[0]}"><dt>${g[0]}</dt><dd>${g[1]}</dd></div>`).join('')||'<p class="empty">찾는 용어가 없습니다.</p>'}</dl>
    ${q?'':`<h3>칩 액면가</h3><div class="legend">${[5,25,100,500,1000,5000].map(d=>`<span><span class="chips"><i class="c${d}"><b></b><b></b><b></b></i></span>${fmt(d)}</span>`).join('')}</div><h3 class="entry" data-key="족보 순위">족보 순위 (강한 순)</h3><ol class="ranks">${RANK_EX.map(r=>`<li><span>${r[0]}</span><span class="cards">${parse(r[1]).map(c=>cardHTML(c)).join('')}</span></li>`).join('')}</ol>`}`;
}
let glossTrigger=null;
const reviewOpen=()=>compact.matches&&$('review').classList.contains('open');
const glossOpen=()=>$('drawer').classList.contains('open');
function toggleReview(open){
  $('review').classList.toggle('open',open);
  $('reviewBtn').setAttribute('aria-expanded',String(open));
  root.querySelector('.play').inert=open;
  root.querySelector('header').inert=open;
  if(compact.matches)$(open?'reviewClose':'reviewBtn').focus({preventScroll:true});
}
listen(compact,'change',()=>toggleReview(false));
$('reviewBtn').onclick=()=>toggleReview(true);
$('reviewClose').onclick=()=>toggleReview(false);
function openGloss(term){
  glossTrigger=document.activeElement;
  root.querySelector('.app').inert=true;
  $('glossQ').value='';renderGloss();$('drawer').classList.add('open');
  $('glossBody').scrollTop=0;
  if(term){
    $('glossClose').focus({preventScroll:true});
    const e=[...root.querySelectorAll('.entry')].find(x=>x.dataset.key===term);
    if(e){e.classList.add('hit');e.scrollIntoView({block:term==='족보 순위'?'start':'center'})}
  }else $('glossQ').focus({preventScroll:true});
}
function closeGloss(){
  if(!glossOpen())return;
  $('drawer').classList.remove('open');
  root.querySelector('.app').inert=false;
  const fallback=reviewOpen()?$('reviewClose'):$('glossBtn');
  (glossTrigger?.isConnected&&root.contains(glossTrigger)?glossTrigger:fallback).focus({preventScroll:true});
}
listen(root,'click',e=>{
  const t=e.target.closest('[data-term]');if(t)return openGloss(t.dataset.term);
  const a=e.target.closest('[data-a]');if(a&&!a.disabled)return humanAct(a.dataset.a,a.dataset.a==='raise'?raiseTo():0);
  const f=e.target.closest('[data-f]');
  if(f&&!f.disabled){
    ui.frac=Number(f.dataset.f);renderActions();
    root.querySelector(`[data-f="${ui.frac}"]`)?.focus({preventScroll:true});
  }
  const c=e.target.closest('[data-cell]');
  if(c&&G.feedback?.chart){
    const n=Number(c.dataset.cell),ch=G.feedback.chart;
    ch.sel=ch.sel===n?null:n;
    paintRange(G.feedback,ch.sel??ch.mi*13+ch.mj);
  }
});
listen(document,'keydown',e=>{
  if(e.key==='Escape'){
    if(glossOpen())closeGloss();
    else if(reviewOpen())toggleReview(false);
    return;
  }
  if(glossOpen()||e.target.matches('input,select,textarea')||e.metaKey||e.ctrlKey||e.altKey)return;
  const cell=e.target.closest('[data-cell]');
  if(cell&&G.feedback?.chart){
    const n=Number(cell.dataset.cell);
    const move={ArrowLeft:n%13?-1:0,ArrowRight:n%13<12?1:0,ArrowUp:n>=13?-13:0,ArrowDown:n<156?13:0}[e.key];
    if(move!==undefined){
      e.preventDefault();
      G.feedback.chart.sel=n+move;
      paintRange(G.feedback,n+move);
      document.activeElement.scrollIntoView({block:'nearest'});
    }
    return;
  }
  if(reviewOpen()||e.repeat)return;
  if(e.key==='Enter'&&e.target.closest('button,summary,a'))return;
  const k=e.key.toLowerCase();
  if(G.handOver&&k==='enter'){e.preventDefault();return nextHand()}
  if(!G.waiting)return;
  if(k==='f')humanAct('fold');else if(k==='c')humanAct('call');else if(k==='r'&&G.analysis.canRaise)humanAct('raise',raiseTo());
});
['pointerdown','pointerup','touchend','click','keydown'].forEach(t=>listen(root,t,unlock,true));
function paintSnd(){
  const live=snd.ctx&&snd.ctx.state==='running';
  const label=!snd.on?'소리 켜기':live?'소리 끄기':'소리 켜기';
  $('sndBtn').setAttribute('aria-label',label);
  $('sndBtn').title=label;
  $('sndBtn').innerHTML=`<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9h4l5-4v14l-5-4H3z"/><path d="${snd.on&&live?'M16 9q3 3 0 6m3-9q6 6 0 12':'M16 9l6 6m0-6-6 6'}"/></svg>`;
  $('sndBtn').setAttribute('aria-pressed',snd.on);
}
$('sndBtn').onclick=()=>{if(snd.on&&performance.now()-(snd.unlockAt||-1e9)<1500)return;snd.on=!snd.on;try{localStorage.setItem('holdem-sound',snd.on?'on':'off')}catch{}paintSnd();if(snd.on){unlock();setTimeout(()=>sfx('chip'),60)}};
paintSnd();
$('glossBtn').onclick=()=>openGloss();
$('glossClose').onclick=closeGloss;
$('glossQ').oninput=e=>renderGloss(e.target.value.trim());
$('opp').onchange=e=>fresh(Number(e.target.value));
$('reset').onclick=()=>fresh(G.players.length);


function start(data){
  const n=data?.n===6?6:9;$('opp').value=String(n);
  newGame(n,data&&data.stacks?data:null);
}
start(opts.saved??{});
return {
  snapshot:()=>({n:G.players.length,stacks:G.players.map(p=>G.handOver?p.stack:p.stack+p.total),dealer:G.dealer,handNo:G.handNo,stats:G.stats,log:G.log}),
  glossOpen:()=>glossOpen()||reviewOpen(),
  dispose(){gone=true;clearTimeout(ui.timer);for(const [t,ty,fn,c] of offs)t.removeEventListener(ty,fn,c);try{snd.out?.disconnect();snd.master?.disconnect()}catch{}}
};
}
