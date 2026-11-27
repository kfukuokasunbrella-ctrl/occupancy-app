/* ver1.17b: ver1.16b operation preserved; browser-side password UI added. */
window.App=(()=>{
const STATUS=['入居中','退居予定','空室','見学','申込','インテーク','契約日','入居日'];
const RESTORE=['入居可','最終確認待ち','作業中','手配中','未点検'];
const VISIT_OUTCOMES=['予定','実施','中止','延期'];
const CLOSURE=['進行中','入居成立','顧客都合で終了','当社都合で終了','その他終了','旧終了（区分未設定）'];
const STAGES=['問い合わせ','見学予定','見学済','申込済','インテーク調整中','インテーク実施','入居審査中','契約済','入居予定','入居済','失注'];
let state=emptyData(),loaded=false,loadedAt=null,loadedCSVCount=0,importGeneration=0,importBusy=false,loadMode='edit',frozenMeeting=null,importErrorText='',dirty=new Set(),currentView='dashboard',role='admin',viewFacility='all',leadMode='active',filters={rooms:{},exits:{},leads:{},visits:{},admissions:{}},sorting={exits:{key:'exitDate',dir:-1},visits:{key:'scheduledDate',dir:1},admissions:{key:'moveInDate',dir:-1}},activeModal=null,dataQualityWarn='';
const $=id=>document.getElementById(id);
function emptyData(){return {facilities:structuredClone(APP_SEED.facilities),rooms:[],admissions:[],exits:[],leads:[],visits:[],staff:[],salesEvents:[],targets:[],snapshots:[],meetingNotes:[],salesOwnerRegister:[],confirmationAudit:[],salesVisits:[]}}
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const todayISO=()=>{let d=new Date(),p=n=>String(n).padStart(2,'0');return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`};
function days(date,delta){let d=new Date(date+'T12:00:00');d.setDate(d.getDate()+delta);let p=n=>String(n).padStart(2,'0');return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`}
function weekTue(date=todayISO()){let d=new Date(date+'T12:00:00'),n=d.getDay();return days(date,-((n+5)%7))}
function validTue(v){return v&&new Date(v+'T12:00:00').getDay()===2}
function jpdate(s){return s?s.replace(/-/g,'/'): '—'}
function monthLabel(s){return s?`${s.slice(0,4)}年${Number(s.slice(5,7))}月`:''}
function fidName(fid){return state.facilities.find(x=>x.facilityId===fid)?.name||fid}
function setBanner(text,level=''){let el=$('workspaceBanner');el.textContent=text;el.className='workspace-banner '+level}
let toastTimer;function toast(text){let e=$('toast');e.textContent=text;e.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>e.classList.remove('show'),4600)}
function markDirty(type,scope=''){
 if(!loaded)throw Error('ZIPを読み込むまで編集できません。');
 if(loadMode==='all'&&!['weekly_snapshot','confirmation_audit'].includes(type))throw Error('全社閲覧モードではマスタを編集できません。');
 const group=['room','exit','admission'].includes(type)?'facility:'+scope:['lead','visit','sales_event','staff','sales_visit'].includes(type)?'sales:'+scope:'central';
 if(!AppStorage.hasGroup(group))throw Error('未読込の担当区分は更新できません：'+group);
 dirty.add(type+(scope?':'+scope:''));updateStatus()
}
function updateStatus(){
 const mode=AppStorage.sourceMode();
 $('modePill').textContent=loaded?(loadMode==='all'?'全社閲覧・会議':'担当編集')+' ／ '+mode+(dirty.size?` • 未配置 ${dirty.size}種類`:''):'データ未読込';
 $('saveBtn').textContent=dirty.size?`↓ 編集内容をZIP出力 (${dirty.size})`:'↓ 編集内容を保存用ZIPに出力';
 $('saveBtn').disabled=!loaded||!dirty.size;
 $('dataSave').disabled=!loaded||!dirty.size;
 $('clearBtn').disabled=!loaded||importBusy;
 $('dataClear').disabled=!loaded||importBusy;
 $('editorScope').disabled=!(loaded&&loadMode==='edit'&&$('editorScope').options.length>1); $('loadModeSelect').disabled=loaded||importBusy; $('gateModeSelect').disabled=loaded||importBusy;
 const info=$('loadedSource');
 if(!loaded){info.className='loaded-source unloaded';info.innerHTML='<strong>読込状態：未読込</strong><span>最新版の事業所ZIP・営業ZIP・本部ZIPを読み込んでください。</span>';return;}
 const names=AppStorage.loadedZipNames;
 const ts=loadedAt?loadedAt.toLocaleString('ja-JP',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'}):'—';
 const namesHTML=names.length?`<details><summary>読み込んだZIP名を確認（${names.length}件）</summary><ol class="zip-items">${names.map(n=>`<li>${esc(n)}</li>`).join('')}</ol></details>`:'<span>ZIP名：フォルダ一括読込（読取専用）</span>';
 info.className='loaded-source';
 info.innerHTML=`<strong>${loadMode==='all'?'全社閲覧・会議':'担当編集'} ／ 読込済み：${names.length?`ZIP ${names.length}件`:'フォルダ読込'}</strong><span>読込日時：${esc(ts)}</span><span>CSV：${loadedCSVCount}ファイル</span><span>居室：${state.rooms.length}件</span>${dirty.size?`<strong class="text-danger">未配置の編集あり（${dirty.size}種類）</strong>`:'<span>未配置の編集：なし</span>'}${namesHTML}`;
}
function countRooms(selected=viewFacility){return state.rooms.filter(r=>selected==='all'||r.facilityId===selected)}
const isOccupied=r=>['入居中','退居予定'].includes(r.status);
function currStats(fid='all'){let rooms=countRooms(fid),occupied=rooms.filter(isOccupied).length,capacity=rooms.length,unknown=rooms.filter(r=>!r.status).length;return{occupied,capacity,unknown,vacant:capacity-occupied-unknown,pct:capacity?occupied/capacity:null}}
function statsFromSnap(date,fid='all'){let rows=state.snapshots.filter(s=>s.meetingDate===date&&(fid==='all'||s.facilityId===fid));let expected=fid==='all'?state.facilities.length:1;if(rows.length!==expected)return null;let capacity=rows.reduce((n,r)=>n+(+r.capacity||0),0),occupied=rows.reduce((n,r)=>n+(+r.occupied||0),0);let vacant=rows.reduce((n,r)=>n+(+r.vacant||0),0);return{capacity,occupied,vacant,unknown:capacity-occupied-vacant,pct:capacity?occupied/capacity:null}}
function effectiveStats(date,fid='all'){if(loaded&&(fid==='all'?new Set(state.rooms.map(r=>r.facilityId)).size!==14:!state.rooms.some(r=>r.facilityId===fid)))return null;if(date>todayISO())return null;if(date!==weekTue(todayISO())&&date<todayISO())return statsFromSnap(date,fid);return currStats(fid)}
function currentFacilityChoice(id,includeAll=true){let existing=$(id).value,options=includeAll?'<option value="all">全事業所</option>':'';options+=state.facilities.map(f=>`<option value="${f.facilityId}">${esc(f.name)}</option>`).join('');$(id).innerHTML=options;$(id).value=existing&&[...$(id).options].some(o=>o.value===existing)?existing:includeAll?'all':state.facilities[0].facilityId}
function staffName(id){return state.staff.find(s=>s.ownerId===id)?.ownerName||state.leads.find(l=>l.ownerId===id&&l.ownerName)?.ownerName||id||'TEAM'}
function displayOwner(id){return `${staffName(id)}${staffName(id)!==id?'（'+id+'）':''}`}
function setupEditorScope(){
 let e=$('editorScope'),groups=AppStorage.validation?.groups||[];
 if(loadMode==='all'){role='admin';e.innerHTML='<option value="admin">全社（閲覧のみ）</option>';e.disabled=true;return;}
 if(role.startsWith('sales:')&&AppStorage.hasGroup(role)&&!groups.includes(role)){e.innerHTML=`<option value="${esc(role)}">${esc('新営業担当：'+displayOwner(role.slice(6)))}</option>`;e.value=role;e.disabled=true;return;}
 if(groups.length>1&&groups.every(x=>x.startsWith('sales:'))){
  if(!groups.includes(role))role=groups.includes('sales:TEAM')?'sales:TEAM':groups[0];
  e.innerHTML=groups.map(g=>`<option value="${esc(g)}">${esc('営業：'+displayOwner(g.slice(6)))}</option>`).join('');
  e.value=role;e.disabled=false;return;
 }
 if(groups.length===1){let group=groups[0];role=group==='central'?'admin':group;
  let label=group==='central'?'本部':group.startsWith('facility:')?fidName(group.slice(9))+'（事業所）':'営業（'+group.slice(6)+'）';e.innerHTML=`<option value="${esc(role)}">${esc(label)}</option>`;
 }else{role='admin';e.innerHTML='<option value="admin">未選択</option>';}
 e.value=role;e.disabled=true;
}
function canEdit(kind,facilityId,ownerId){
 if(!loaded||loadMode!=='edit')return false;
 if(role.startsWith('facility:'))return ['rooms','exits','admissions'].includes(kind)&&role.slice(9)===facilityId&&AppStorage.hasGroup(role);
 if(role.startsWith('sales:'))return ['leads','visits','salesVisits'].includes(kind)&&role.slice(6)===(ownerId||'TEAM')&&AppStorage.hasGroup(role);
 return false;
}
function assertEdit(kind,facilityId,ownerId){if(!canEdit(kind,facilityId,ownerId))throw Error('担当データ編集モードで、読み込んだ担当範囲だけを変更できます。※これは本人認証ではありません。')}
function canEditCentral(){return loaded&&loadMode==='edit'&&role==='admin'&&AppStorage.hasGroup('central')}

function populateRoles(){setupEditorScope();['dashboardFacility','roomsFacility','exitsFacility'].forEach(id=>currentFacilityChoice(id,true));
 if(loaded&&loadMode==='edit'&&role.startsWith('facility:')){const id=role.slice(9),name=fidName(id);for(let key of ['roomsFacility','exitsFacility']){$(key).innerHTML=`<option value="${esc(id)}">${esc(name)}</option>`;$(key).value=id;$(key).disabled=true;}if(['MZ','MK'].includes(id)){$('admissionsFacility').value=id;$('admissionsFacility').disabled=true;}}
 else {for(let key of ['roomsFacility','exitsFacility','admissionsFacility'])$(key).disabled=false;}
}

function dashboard(){const date=$('meetingDate').value,prev=days(date,-7),m=date.slice(0,7),fac=$('dashboardFacility').value||'all';viewFacility=fac;
let stats=effectiveStats(date,fac),prior=statsFromSnap(prev,fac);$('periodLabel').textContent=`対象期間：${jpdate(prev)}（火）～${jpdate(days(date,-1))}（月）`;
let show=stats!==null;$('kpiOccupancy').textContent=show?`${(stats.pct*100).toFixed(1)}%`:'—';$('kpiOccupied').textContent=show?`${stats.occupied} / ${stats.capacity}`:'— / —';$('kpiPrevVacant').textContent=prior?prior.vacant+' 室':'—';$('kpiPrevNote').textContent=prior?`${jpdate(prev)} の確定記録`:'先週火曜の確定記録がありません';
$('occupancyRing').style.setProperty('--pct',show?`${stats.pct*100}%`:'0%');let arrow=$('kpiArrow');arrow.className='kpi-change';arrow.textContent=!show||!prior?'—':stats.occupied>prior.occupied?'↑':stats.occupied<prior.occupied?'↓':'→';if(show&&prior&&stats.occupied<prior.occupied)arrow.classList.add('down');$('kpiOccupancyNote').textContent=date>todayISO()?'未来日の確定実績はまだありません':date<weekTue(todayISO())?show?'この日の確定済み集計（現在のマスタではありません）':'過去日付の確定記録がないため表示不可':'読込済みの最新居室状態／矢印は前回火曜の稼働室数との比較';
let sites=state.facilities.filter(f=>fac==='all'||f.facilityId===fac);let vals=sites.map(f=>({f,s:effectiveStats(date,f.facilityId)})),max=Math.max(1,...vals.map(x=>x.s?.capacity||0));$('facilityBars').innerHTML=vals.map(({f,s})=>{if(!s)return `<div class="bar-row"><span class="bar-name">${esc(f.name)}</span><span class="small-muted">基準日の確定記録なし</span><span>—</span></div>`;let occ=s.occupied/max*100,vac=s.vacant/max*100;return `<div class="bar-row"><span class="bar-name" title="${esc(f.name)}">${esc(f.name)}</span><div class="bar-track" title="稼働 ${s.occupied}室 / 空室 ${s.vacant}室 / 状態未設定 ${s.unknown||0}室"><div class="bar-occupied" style="width:${occ}%"></div><div class="bar-vacant" style="width:${vac}%"></div></div><span class="bar-value">${s.occupied} / ${s.vacant}</span></div>`}).join('');
// The visit.csv records are the live aggregation source. Saved snapshots are used
// only when all requested facilities have a complete confirmed set of visit metrics.
const activeVisits=AppDomain.visibleVisits(state.visits,state.leads);
const visitsAvailable=state.visits.length>0 || AppStorage.hasVisitSource();
const periodEnd=days(date,-1);
$('visitWindow').textContent=`${jpdate(prev)}～${jpdate(periodEnd)}`;
const visitSites=state.facilities.filter(f=>fac==='all'||f.facilityId===fac);
const savedTotal=AppDomain.visitFromSnapshots(state.snapshots,date,fac,state.facilities);
const useSaved=!!savedTotal&&date!==weekTue(todayISO());
const countFor=(facilityId)=>useSaved?AppDomain.visitFromSnapshots(state.snapshots,date,facilityId,state.facilities):AppDomain.visitStats(activeVisits,prev,periodEnd,facilityId);
const totals=useSaved?savedTotal:AppDomain.visitStats(activeVisits,prev,periodEnd,fac);
$('visitSummary').textContent=!visitsAvailable&&!useSaved?'見学CSV未読込：集計できません':`予定 ${totals.planned}件 ｜ 実施 ${totals.done}件 ｜ 未対応 ${totals.pending}件 ｜ 延期 ${totals.postponed}件 ｜ 中止 ${totals.cancelled}件 ｜ 実施率 ${totals.rate===null?'—':(totals.rate*100).toFixed(1)+'%'}`;
$('visitSourceNote').textContent=useSaved?'確定済みの週次記録を表示中。以後の見学編集では書き換わりません。変更する場合は「会議目標・実績確定」で再確定してください。':visitsAvailable?'読込済みの見学履歴から自動再集計。日付訂正・延期・中止により、未確定の過去週の数値も変化する場合があります。':'営業担当者の見学CSVを読み込んでください（未読込を0件として扱いません）。';
const siteCounts=visitSites.map(f=>({f,stat:countFor(f.facilityId)}));
const maxVisit=Math.max(1,...siteCounts.map(x=>x.stat.planned));
$('visitBars').innerHTML=siteCounts.map(({f,stat})=>{
 if(!visitsAvailable&&!useSaved)return `<div class="bar-row"><span class="bar-name">${esc(f.name)}</span><span class="small-muted">未読込</span><span>—</span></div>`;
 const segments=[['done','実施'],['pending','未対応'],['postponed','延期'],['cancelled','中止']];
 const bar=segments.map(([key,label])=>`<div class="bar-${key}" style="width:${stat[key]/maxVisit*100}%" title="${esc(label)} ${stat[key]}件"></div>`).join('');
 return `<div class="bar-row"><span class="bar-name" title="${esc(f.name)}">${esc(f.name)}</span><div class="bar-track" role="img" aria-label="${esc(f.name)}：予定${stat.planned}件、実施${stat.done}件、未対応${stat.pending}件、延期${stat.postponed}件、中止${stat.cancelled}件" title="予定 ${stat.planned} / 実施 ${stat.done} / 未対応 ${stat.pending} / 延期 ${stat.postponed} / 中止 ${stat.cancelled}">${bar}</div><span class="bar-value" title="予定 ${stat.planned}件、実施 ${stat.done}件、未対応 ${stat.pending}件、延期 ${stat.postponed}件、中止 ${stat.cancelled}件">${stat.done} / ${stat.planned}</span></div>`;
}).join('');
let deletedLeadIds=new Set(state.leads.filter(AppDomain.isDeletedLead).map(l=>l.leadId));let events=state.salesEvents.filter(e=>!deletedLeadIds.has(e.leadId)&&e.eventDate>=prev&&e.eventDate<=days(date,-1)&&(fac==='all'||e.facilityId===fac)).sort((a,b)=>b.eventDate.localeCompare(a.eventDate));$('eventsWindow').textContent=`${jpdate(prev)}～${jpdate(days(date,-1))}`;$('eventCount').textContent=events.length+' 件';$('weeklyEvents').innerHTML=events.length?events.map(e=>`<div class="event-item"><div class="event-date">${esc(jpdate(e.eventDate))}</div><div class="event-main">${esc(e.customerName||'氏名未入力')}<div class="event-detail">${esc(fidName(e.facilityId))} ｜ ${esc(e.detail||'進捗更新')} ｜ 担当 ${esc(displayOwner(e.ownerId||'TEAM'))}</div></div><span class="status">${esc(e.stage)}</span></div>`).join(''):'<div class="empty-state">この期間の営業進捗イベントは未登録です。<br>既存Excelには進捗の変更日がないため、過去の動きを推測していません。</div>';
monthlyHighlights(date,fac);renderMonthly(date,fac,stats);let note=state.meetingNotes.find(x=>x.meetingDate===date);if(document.activeElement!==$('meetingComment'))$('meetingComment').value=note?.note||'';
}
function findTarget(month){return state.targets.find(t=>t.month===month)}
function snapEndOfMonth(month,fac){let xs=[...new Set(state.snapshots.map(x=>x.meetingDate).filter(d=>d.slice(0,7)===month))].sort();return xs.length?statsFromSnap(xs.at(-1),fac):null}
function renderMonthly(date,fac,stats){let month=date.slice(0,7),target=findTarget(month),first=month+'-01';$('monthlyTitle').innerHTML=esc(monthLabel(date))+'｜目標と実績 <span class="under-review">※管理内容検討中</span>';let lastMonth=days(first,-1).slice(0,7),prev=snapEndOfMonth(lastMonth,fac);
let leads=state.leads.filter(l=>!AppDomain.isDeletedLead(l)&&(fac==='all'||l.facilityId===fac)),hasSource=state.leads.length>0;let inq=hasSource?leads.filter(l=>l.inquiryDate>=first&&l.inquiryDate<=date).length:null;let prevInq=hasSource?leads.filter(l=>l.inquiryDate.slice(0,7)===lastMonth).length:null;let targetInq=target?.inquiriesTarget!==''&&target?.inquiriesTarget!=null?+target.inquiriesTarget:null;let targetVac=target?.vacantTarget!==''&&target?.vacantTarget!=null?+target.vacantTarget:null;
function fmt(n){return n===null||n===undefined||Number.isNaN(n)?'—':n.toLocaleString('ja-JP')}
function achievement(actual,goal,isVacant){if(goal===null||actual===null)return'—';if(isVacant){if(actual<=goal)return'100%';return actual===0?'100%':`${Math.round(goal/actual*100)}%`}return goal===0?actual===0?'100%':'—':`${Math.round(actual/goal*100)}%`}
function delta(actual,previous){if(actual==null||previous==null)return'—';let v=actual-previous;return(v>0?'+':'')+v}
const thisMonth=(v)=>v&&v.startsWith(month)&&v<=date;
 const admits=new Set();for(let a of state.admissions)if((fac==='all'||a.facilityId===fac)&&thisMonth(a.moveInDate))admits.add(a.roomId+'|'+a.moveInDate);
 for(let r of state.rooms)if((fac==='all'||r.facilityId===fac)&&thisMonth(r.moveInDate)&&isOccupied(r))admits.add(r.roomId+'|'+r.moveInDate);
 const exits=state.exits.filter(x=>(fac==='all'||x.facilityId===fac)&&thisMonth(x.exitDate)).length;
 const prevMonthCount=(arr,field)=>arr.filter(x=>(fac==='all'||x.facilityId===fac)&&(x[field]||'').startsWith(lastMonth)).length;
 const ready=state.rooms.some(x=>fac==='all'||x.facilityId===fac);
 const metricRows=[['当月の新規入居者の累計数',null,ready?admits.size:null,null,null,false],['当月の退居者の累計数',null,ready?exits:null,null,prevMonthCount(state.exits,'exitDate'),false],['総空室数',targetVac,stats?.vacant??null,prev?.vacant??null,prev?.vacant??null,true],['当月の問い合わせ数',targetInq,inq,prevInq,prevInq,false]];
 $('monthlyMetrics').innerHTML=metricRows.map(([label,goal,actual,_previous,currentPrev,isVacant])=>`<tr><td>${esc(label)}</td><td>${fmt(goal)}</td><td class="em">${fmt(actual)}</td><td>${achievement(actual,goal,isVacant)}</td><td>${fmt(currentPrev)}</td><td>${delta(actual,currentPrev)}</td></tr>`).join('');
}
function colsFor(type){
 if(type==='rooms')return [['siteName','事業所名'],['roomNumber','部屋番号'],['residentName','入居者氏名'],['status','ステータス'],['moveInDate','入居年月日'],['plannedDate','退居・入居予定日'],['careLevel','介護度'],['branchId','拠点ID']];
 if(type==='exits')return [['exitId','履歴ID'],['siteName','事業所名'],['roomNumber','部屋番号'],['residentName','入居者氏名'],['exitDate','退居年月日'],['restorationStatus','原状回復状況'],['readyDate','入居可能見込日'],['workNote','残作業・特記事項']];
 if(type==='admissions')return [['admissionId','入居履歴ID'],['facilityId','事業所'],['roomId','居室ID'],['moveInDate','実際の入居日'],['source','登録区分'],['note','備考']];
 if(type==='visits')return [['scheduledDate','見学予定日'],['customerName','顧客名'],['ownerName','担当者'],['facilityId','事業所'],['leadId','案件ID'],['note','メモ'],['createdAt','登録日時']];
 return [['leadId','案件ID'],['ownerName','担当者名'],['customerName','顧客名'],['referralCompanyName','紹介会社名'],['externalFolderUrl','外部フォルダ'],['facilityId','事業所'],['stage','進捗'],['inquiryDate','問合日'],['visitDate','見学予定日'],['applicationSubmitted','申込書'],['intakeDate','インテーク日'],['intakeResult','可／不可'],['internalApplicationDate','社内申請日'],['approvalResult','承認／否認'],['contractDate','契約日'],['plannedMoveInDate','入居予定日'],['closureStatus','案件状態'],['closedStage','終了時進捗'],['closedDate','終了日'],['note','特記事項'],['deletedAt','削除日時']];
}
function selectedList(type){let list=state[type];if(['rooms','exits','admissions'].includes(type)){let fac=$(type+'Facility').value;return fac==='all'?list:list.filter(x=>x.facilityId===fac)}let owner=$('leadOwnerFilter').value.trim().toLocaleLowerCase('ja');if(type==='leads')return list.filter(x=>(leadMode==='deleted'?AppDomain.isDeletedLead(x):!AppDomain.isDeletedLead(x)&&(leadMode==='closed'?x.closureStatus!=='進行中':x.closureStatus==='進行中'))&&(!owner||((x.ownerId||'TEAM')+' '+staffName(x.ownerId)).toLocaleLowerCase('ja').includes(owner)));
 return list.filter(x=>{
  // This is a *read-only pending queue*, not an audit log of all visits.
  const lead=state.leads.find(l=>l.leadId===x.leadId);
  return x.outcome==='予定'&&lead&&!AppDomain.isDeletedLead(lead)&&lead.closureStatus==='進行中'&&(!owner||((x.ownerId||'TEAM')+' '+staffName(x.ownerId)).toLocaleLowerCase('ja').includes(owner));
 })}
// Recreate the table header only on a view/sort change. Never replace an IME's active input.
function tableValue(type,row,key){
 if(type==='visits'){
  const lead=state.leads.find(l=>l.leadId===row.leadId);
  if(key==='customerName')return lead?.customerName||'';
  if(key==='ownerName')return staffName(lead?.ownerId||row.ownerId);
  if(key==='facilityId')return fidName(lead?.facilityId||row.facilityId);
 }
 return row[key]??'';
}
function tableData(type){
 const fil=filters[type],sort=sorting[type];let data=[...selectedList(type)];
 for(const [key,value] of Object.entries(fil))if(value)data=data.filter(row=>String(tableValue(type,row,key)).toLocaleLowerCase('ja').includes(value.toLocaleLowerCase('ja')));
 if(sort)data.sort((a,b)=>{
  const va=String(tableValue(type,a,sort.key)),vb=String(tableValue(type,b,sort.key));
  if((type==='exits'&&sort.key==='exitDate')||(type==='visits'&&['createdAt','scheduledDate'].includes(sort.key))||(type==='admissions'&&sort.key==='moveInDate')){
   // Empty dates are always last; same-date records are ordered by history ID ascending.
   if(!va||!vb){if(!va&&!vb)return String(a[type==='exits'?'exitId':type==='admissions'?'admissionId':'visitId']??'').localeCompare(String(b[type==='exits'?'exitId':type==='admissions'?'admissionId':'visitId']??''),'ja',{numeric:true});return va? -1:1}
   const n=va.replaceAll('/','-').localeCompare(vb.replaceAll('/','-'),'ja',{numeric:true})*sort.dir;
   return n||String(a[type==='exits'?'exitId':type==='admissions'?'admissionId':'visitId']??'').localeCompare(String(b[type==='exits'?'exitId':type==='admissions'?'admissionId':'visitId']??''),'ja',{numeric:true});
  }
  return va.localeCompare(vb,'ja',{numeric:true})*sort.dir;
 });
 return data;
}
function updateTableRows(type){
 const table=$(type+'Table'),cols=colsFor(type),data=tableData(type),tbody=table.tBodies[0];
 if(!tbody)return;
 $(type+'Count').textContent=data.length+'件';
 tbody.innerHTML=data.map(r=>{
  const idx=state[type].indexOf(r),permit=canEdit(type,r.facilityId,r.ownerId)&&!(type==='visits'&&AppDomain.isDeletedLead(state.leads.find(l=>l.leadId===r.leadId))),due=type==='rooms'&&AppDomain.dueRooms(state,todayISO()).includes(r);
  const operations=type==='visits'?'':permit?(type==='leads'?(AppDomain.isDeletedLead(r)?`<button class="small-btn restore-lead" data-idx="${idx}">復元</button>`:`<button class="small-btn edit-row" data-idx="${idx}">編集</button> <button class="small-btn danger-btn delete-lead" data-idx="${idx}">削除</button>`):`<button class="small-btn edit-row" data-idx="${idx}">編集</button>${due?` <button class="small-btn departure-row" data-idx="${idx}">退居確認</button>`:''}`):'<span class="small-muted">閲覧のみ</span>';
  const linkAction=type==='leads'&&String(r.externalFolderUrl||'').trim() ? AppLinks.actionHTML(r.externalFolderUrl,idx,esc) : '';
  return `<tr>${type==='visits'?'':`<td>${operations}${linkAction?' '+linkAction:''}</td>`}`+cols.map(([key])=>{
   let val=tableValue(type,r,key);if(key==='ownerName'&&type==='leads')val=staffName(r.ownerId);if(key==='facilityId')val=fidName(val);if(key==='source'&&type==='admissions')val=val==='auto'?'自動記録':val==='manual'?'補記':'旧データ';
   if(key==='applicationSubmitted')val=val==='1'?'✓':'—';
   if(key==='externalFolderUrl')val=val?'設定済み':'未設定';if(key==='restorationStatus'&&val==='入居可')return `<td><span class="status ready">入居可</span></td>`;
   return `<td title="${esc(val)}" class="${key==='workNote'||key==='note'?'text-long':''}">${esc(val)||'—'}</td>`
  }).join('')+'</tr>'
 }).join('');
 tbody.querySelectorAll('.external-link-btn').forEach(button=>button.onclick=()=>AppLinks.openOrCopy(state.leads[+button.dataset.idx].externalFolderUrl,toast));
 tbody.querySelectorAll('.edit-row').forEach(button=>button.onclick=()=>openModal(type,+button.dataset.idx));
 tbody.querySelectorAll('.departure-row').forEach(button=>button.onclick=()=>confirmDeparture(state.rooms[+button.dataset.idx].roomId));
 tbody.querySelectorAll('.delete-lead').forEach(button=>button.onclick=()=>deleteLead(+button.dataset.idx));
 tbody.querySelectorAll('.restore-lead').forEach(button=>button.onclick=()=>restoreLead(+button.dataset.idx));
}
function deleteLead(index){
 const lead=state.leads[index];if(!lead||AppDomain.isDeletedLead(lead))return;
 try{assertEdit('leads',lead.facilityId,lead.ownerId);
  const linkedVisits=state.visits.filter(v=>v.leadId===lead.leadId).length;
  const linkedEvents=state.salesEvents.filter(e=>e.leadId===lead.leadId).length;
  if(!confirm(`営業案件を削除済みに移動しますか？\n案件：${lead.leadId}\n顧客名：${lead.customerName}\n関連見学：${linkedVisits}件／進捗履歴：${linkedEvents}件\n\n元データ・関連履歴は保持され、削除済み一覧から復元できます。現在の問い合わせ・見学・営業動向集計からは除外されます。週次確定記録は変更しません。`))return;
  lead.isDeleted='1';lead.deletedAt=new Date().toISOString();lead.updatedAt=lead.deletedAt;
  markDirty('lead',lead.ownerId||'TEAM');renderAll();
  setBanner('案件を削除済みに移動しました。CSVにはまだ保存されていません。担当ZIPを出力し共有フォルダへ配置してください。','warning');
  toast('案件を削除済みに移動しました。ZIP出力が必要です。');
 }catch(e){toast('削除処理に失敗：'+e.message)}
}
function restoreLead(index){
 const lead=state.leads[index];if(!lead||!AppDomain.isDeletedLead(lead))return;
 try{assertEdit('leads',lead.facilityId,lead.ownerId);
  if(!confirm(`削除済み案件「${lead.customerName}」（${lead.leadId}）を復元しますか？\n元の進行中／終了状態に戻ります。`))return;
  lead.isDeleted='';lead.deletedAt='';lead.updatedAt=new Date().toISOString();
  markDirty('lead',lead.ownerId||'TEAM');renderAll();
  setBanner('案件の復元をアプリ内に反映しました。保存用ZIPを出力してください。','warning');toast('案件を復元しました。ZIP出力が必要です。');
 }catch(e){toast('復元処理に失敗：'+e.message)}
}
function renderTable(type){
 const table=$(type+'Table'),cols=colsFor(type),fil=filters[type],sort=sorting[type];
 table.innerHTML='<thead><tr>'+(type==='visits'?'':'<th>操作</th>')+cols.map(([key,label])=>`<th class="sortable" data-key="${key}">${esc(label)} ${sort?.key===key?(sort.dir===1?'↑':'↓'):''}</th>`).join('')+'</tr><tr class="filters">'+(type==='visits'?'':'<th></th>')+cols.map(([key])=>`<th><input class="col-filter" data-key="${key}" value="${esc(fil[key]||'')}" placeholder="絞り込み" aria-label="${key}の絞り込み"></th>`).join('')+'</tr></thead><tbody></tbody>';
 table.querySelectorAll('.sortable').forEach(th=>th.onclick=()=>{let key=th.dataset.key;sorting[type]={key,dir:sort?.key===key?-sort.dir:1};renderTable(type)});
 table.querySelectorAll('.col-filter').forEach(input=>{
  let composing=false;
  input.addEventListener('compositionstart',()=>{composing=true});
  input.addEventListener('compositionend',()=>{composing=false;fil[input.dataset.key]=input.value;updateTableRows(type)});
  input.addEventListener('input',event=>{
   if(composing||event.isComposing||event.inputType==='insertCompositionText')return;
   fil[input.dataset.key]=input.value;
   updateTableRows(type);
  });
 });
 updateTableRows(type);
}
function renderDueList(){const due=AppDomain.dueRooms(state,todayISO()),el=$('dueDepartures');if(!el)return;el.innerHTML=due.length?`<strong>退居予定日が到来：${due.length}件</strong><div class="due-items">`+due.map(r=>`<div class="due-item"><span>${esc(r.siteName)} / ${esc(r.roomNumber)} / ${esc(r.residentName||'氏名未入力')} / 予定日 ${esc(jpdate(r.plannedDate))}</span>${canEdit('rooms',r.facilityId)?`<button class="small-btn departure-confirm" data-room="${esc(r.roomId)}">実績を確認して確定</button>`:'<span class="small-muted">担当事業所が確定</span>'}</div>`).join('')+'</div>':'<span class="small-muted">退居確認待ちはありません。</span>';el.querySelectorAll('.departure-confirm').forEach(b=>b.onclick=()=>confirmDeparture(b.dataset.room));}
function confirmDeparture(roomId){let r=state.rooms.find(x=>x.roomId===roomId);if(!r)return;try{assertEdit('rooms',r.facilityId);let actual=prompt(`退居を確認した場合のみ確定してください。\n${r.siteName} ${r.roomNumber} / ${r.residentName}\n実際の退居日をYYYY-MM-DDで入力してください。`,r.plannedDate);if(actual===null)return;actual=actual.trim().replaceAll('/','-');const preview=AppDomain.makeDeparture(state,roomId,actual,todayISO());if(!confirm(`次の処理を一括実行します。\n履歴ID：${preview.exit.exitId}\n退居日：${actual}\n居室マスタ：空室へ変更・入居者情報を消去\n退居履歴：未点検で新規登録\n※まだCSV保存ではありません。実際の退居を確認しましたか？`))return;
 AppDomain.commitDeparture(state,roomId,actual,todayISO());markDirty('room',r.facilityId);markDirty('exit',r.facilityId);renderAll();setBanner('退居をアプリ内で確定しました。居室マスタと退居履歴を含む同じ担当ZIPを出力し、共有フォルダへ配置してください。','warning');toast('退居確定を反映しました。ZIP出力と再読込確認が必要です。')
 }catch(e){toast('退居確定に失敗：'+e.message)}}
function renderSnapshotTable(){
 const dates=[...new Set(state.snapshots.map(x=>x.meetingDate))].sort().reverse();
 $('snapshotCount').textContent=dates.length+'回';
 $('snapshotsTable').innerHTML='<thead><tr><th>会議日</th><th>記録事業所</th><th>稼働室数</th><th>空室数</th><th>全体稼働率</th><th>見学予定</th><th>実施</th><th>未対応</th><th>延期</th><th>中止</th></tr></thead><tbody>'+
  dates.map(d=>{const rows=state.snapshots.filter(x=>x.meetingDate===d),s=statsFromSnap(d),v=AppDomain.visitFromSnapshots(state.snapshots,d,'all',state.facilities);
   const count=k=>v?v[k]:'—';
   return `<tr><td>${esc(d)}</td><td>${rows.length} / 14</td><td>${s?.occupied??'—'}</td><td>${s?.vacant??'—'}</td><td>${s?`${(s.pct*100).toFixed(1)}%`:'—'}</td><td>${count('planned')}</td><td>${count('done')}</td><td>${count('pending')}</td><td>${count('postponed')}</td><td>${count('cancelled')}</td></tr>`
  }).join('')+'</tbody>';
}
function fieldDescriptors(type,row){let sites=[...new Set(state.rooms.filter(x=>x.facilityId===(row.facilityId||state.facilities[0].facilityId)).map(x=>x.siteName))];
 if(type==='rooms')return[{k:'siteName',label:'事業所・館',opts:sites,locked:!!row.roomId},{k:'roomNumber',label:'部屋番号',required:true,locked:!!row.roomId},{k:'residentName',label:'入居者氏名'},{k:'status',label:'ステータス（8段階）',opts:['',...STATUS]},{k:'moveInDate',label:'入居年月日',type:'date'},{k:'plannedDate',label:'退居・入居予定日',type:'date'},{k:'careLevel',label:'介護度',opts:['','1','2','3','4','5']}];
 if(type==='exits')return[{k:'exitId',label:'履歴ID',locked:!!row.exitId},{k:'siteName',label:'事業所・館',opts:sites},{k:'roomNumber',label:'部屋番号'},{k:'residentName',label:'入居者氏名'},{k:'exitDate',label:'退居年月日',type:'date'},{k:'restorationStatus',label:'原状回復状況',opts:['',...RESTORE]},{k:'readyDate',label:'入居可能見込日',type:'date'},{k:'workNote',label:'残作業・特記事項',type:'textarea'}];
 if(type==='admissions')return[{k:'admissionId',label:'履歴ID',locked:!!row.admissionId},{k:'roomId',label:'対象居室',opts:state.rooms.filter(r=>['MZ','MK'].includes(r.facilityId)&&(role==='admin'||canEdit('admissions',r.facilityId))).map(r=>[r.roomId,`${fidName(r.facilityId)} ${r.roomNumber}`]),locked:!!row.admissionId,required:true},{k:'moveInDate',label:'実際の入居日',type:'date',required:true},{k:'note',label:'備考（過去記録の出典等）',type:'textarea'}];
 if(type==='visits')return[{k:'visitId',label:'見学ID',locked:!!row.visitId},{k:'leadId',label:'営業案件ID',opts:[['','案件を選択'],...state.leads.filter(l=>!AppDomain.isDeletedLead(l)&&(role==='admin'||canEdit('leads',l.facilityId,l.ownerId))).map(l=>[l.leadId,`${l.customerName}（${l.leadId}）`])],required:true},{k:'scheduledDate',label:'見学予定日',type:'date',required:true},{k:'outcome',label:'結果',opts:VISIT_OUTCOMES},{k:'performedDate',label:'見学実施日（結果が実施なら必須）',type:'date'},{k:'note',label:'見学メモ',type:'textarea'},{k:'rescheduledDate',label:'延期後の新しい見学予定日（延期時のみ）',type:'date'}];
 return[{k:'leadId',label:'案件ID',locked:!!row.leadId},{k:'ownerId',label:'担当者（既存／新規）',opts:[[ '__NEW__','＋ 新しい担当者を登録'],...state.staff.filter(x=>x.active!=='0'&&(role.startsWith('sales:')?x.ownerId===role.slice(6):true)).map(x=>[x.ownerId,displayOwner(x.ownerId)])],locked:!!row.leadId},{k:'ownerName',label:'担当者名（日本語可）',required:true},{k:'facilityId',label:'事業所',opts:state.facilities.map(f=>[f.facilityId,f.name])},{k:'roomId',label:'候補居室ID（任意）'},{k:'customerName',label:'顧客名',required:true},{k:'referralCompanyName',label:'紹介会社名',suggestions:true},{k:'inquiryDate',label:'問い合わせ日',type:'date'},{k:'stage',label:'営業進捗',opts:STAGES},{k:'visitDate',label:'見学予定日（見学履歴へ自動反映）',type:'date'},{k:'currentVisitOutcome',label:'今回の見学対応状況',opts:VISIT_OUTCOMES},{k:'currentVisitPerformedDate',label:'見学実施日（実施の場合）',type:'date'},{k:'currentVisitNote',label:'見学対応メモ',type:'textarea'},{k:'visitDateChangeMode',label:'日付変更時の扱い',opts:[['','日付を変更する場合は選択'],['correct','入力ミスの訂正（同じ見学ID）'],['postpone','延期（元予定を残して新規登録）'],['new','別の見学を追加（実施済・中止済など）']]},{k:'applicationSubmitted',label:'申込書提出済み',type:'checkbox'},{k:'intakeDate',label:'インテーク日',type:'date'},{k:'intakeResult',label:'インテーク結果（可／不可）',opts:['','可','不可']},{k:'internalApplicationDate',label:'社内申請日',type:'date'},{k:'approvalResult',label:'社内承認結果（承認／否認）',opts:['','承認','否認']},{k:'contractDate',label:'契約日',type:'date'},{k:'plannedMoveInDate',label:'入居予定日',type:'date'},{k:'closureStatus',label:'案件状態・終了区分',opts:CLOSURE},{k:'closedStage',label:'終了時の進捗（終了確定時に自動記録）',locked:true},{k:'closedDate',label:'終了日',type:'date'},{k:'note',label:'特記事項',type:'textarea'},{k:'externalFolderUrl',label:'外部フォルダURL（https://～ / 共有フォルダ\\～）',type:'text'},{k:'eventDate',label:'今回の進捗更新日',type:'date'},{k:'eventDetail',label:'今回の変更メモ'}];
}
function openModal(type,index=null){if(!loaded){toast('先に最新版ZIPを読み込んでください。');return;}let row=index===null?{}:state[type][index];if(!row)return;if(type==='leads'&&AppDomain.isDeletedLead(row)){toast('削除済み案件は復元後に編集してください。');return;}if(type==='visits'&&AppDomain.isDeletedLead(state.leads.find(l=>l.leadId===row.leadId))){toast('削除済み案件に紐づく見学は、案件復元後に編集してください。');return;}let edit=index!==null;let fac=edit?row.facilityId:role.startsWith('facility:')?role.slice(9):($(type+'Facility')?.value||state.facilities[0].facilityId);if(fac==='all')fac=type==='admissions'?'MZ':state.facilities[0].facilityId;if(type==='admissions'&&index===null){fac=role.startsWith('facility:')?role.slice(9):$('admissionsFacility').value;if(!['MZ','MK'].includes(fac))fac='MZ';}let owner=edit?row.ownerId:role.startsWith('sales:')?role.slice(6):type==='leads'?'__NEW__':'TEAM';if(type==='visits'&&!edit){let lead=state.leads.find(l=>l.ownerId===owner)||state.leads[0];fac=lead?.facilityId||fac;owner=lead?.ownerId||owner}
 try{assertEdit(type,fac,owner)}catch(e){toast(e.message);return}let linked=type==='leads'?AppDomain.currentVisit(state,row):null;
 let base={...row,facilityId:fac,ownerId:owner,ownerName:(owner==='__NEW__'?'':staffName(owner)),eventDate:todayISO(),eventDetail:'',visitDateChangeMode:'',rescheduledDate:'',currentVisitOutcome:linked?.outcome||'予定',currentVisitPerformedDate:linked?.performedDate||'',currentVisitNote:linked?.note||''};let desc=fieldDescriptors(type,base);activeModal={type,index,row:base,desc};$('modalTitle').textContent=(edit?'編集':'新規登録')+'｜'+({rooms:'居室マスタ',exits:'退居履歴',leads:'見学対応案件',visits:'見学予定・実績',admissions:'入居実績'}[type]);$('formFields').innerHTML=desc.map(d=>{let value=base[d.k]??'',cls=d.type==='textarea'?' full':'';let html='';if(d.opts){let options=d.opts.map(x=>{let [v,t]=Array.isArray(x)?x:[x,x];return `<option value="${esc(v)}" ${String(value)===String(v)?'selected':''}>${esc(t||'未設定')}</option>`}).join('');html=`<select name="${d.k}" ${d.locked?'disabled':''} ${d.required?'required':''}>${options}</select>`}else if(d.type==='checkbox')html=`<input name="${d.k}" type="checkbox" value="1" ${String(value)==='1'?'checked':''}>`;else if(d.type==='textarea')html=`<textarea name="${d.k}" rows="2" ${d.locked?'readonly':''}>${esc(value)}</textarea>`;else html=`<input name="${d.k}" type="${d.type||'text'}" value="${esc(value)}" ${d.suggestions?'list="referral-company-candidates"':''} ${d.locked?'readonly':''} ${d.required?'required':''}>${d.suggestions?`<datalist id="referral-company-candidates">${[...new Set(state.leads.map(l=>l.referralCompanyName||'').filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ja')).map(company=>`<option value="${esc(company)}"></option>`).join('')}</datalist>`:''}`;return `<label class="form-field${cls}${d.locked?' readonly':''}">${esc(d.label)}${html}</label>`}).join('');$('modalOverlay').hidden=false;
 if(type==='leads'){
  const selector=$('editForm').elements.namedItem('ownerId'),name=$('editForm').elements.namedItem('ownerName');
  if(selector&&name)selector.addEventListener('change',()=>{if(selector.value!=='__NEW__')name.value=staffName(selector.value);else name.value='';});
 }
}
function closeModal(){$('modalOverlay').hidden=true;activeModal=null}
function uid(prefix){return prefix+'-'+new Date().toISOString().replace(/[-:.TZ]/g,'').slice(0,14)+'-'+Math.random().toString(36).slice(2,6).toUpperCase()}
function commitModal(){if(!activeModal)return;let {type,index,row,desc}=activeModal,form=$('editForm');let next={...row};for(let d of desc){let elem=form.elements.namedItem(d.k);if(elem&&!d.locked)next[d.k]=d.type==='checkbox'?(elem.checked?'1':''):String(elem.value||'').trim()}
 if(type==='rooms'){next.facilityId=row.facilityId;next.branchId=AppDomain.BRANCH[next.siteName];if(!next.branchId)throw Error('事業所・館の指定が不正です。');next.roomId=row.roomId||`${next.branchId}:${next.roomNumber}`;if(state.rooms.some((x,i)=>i!==index&&x.roomId===next.roomId))throw Error('居室IDが既に存在します。');if(!STATUS.includes(next.status)&&next.status!=='')throw Error('ステータスが不正です。');next.updatedAt=new Date().toISOString();assertEdit(type,next.facilityId)}
 if(type==='admissions'){
  const room=state.rooms.find(r=>r.roomId===next.roomId);
  if(!room||!['MZ','MK'].includes(room.facilityId))throw Error('水江・三門の登録済み居室を選択してください。');
  next.facilityId=room.facilityId;next.admissionId=row.admissionId||uid('ADM');next.source=row.source||'manual';
  if(!AppDomain.canDate(next.moveInDate)||next.moveInDate>todayISO())throw Error('実際の入居日を当日以前で指定してください。');
  if(state.admissions.some((a,i)=>i!==index&&a.roomId===next.roomId&&a.moveInDate===next.moveInDate))throw Error('同じ居室・同じ入居日の履歴が既にあります。');
  next.updatedAt=new Date().toISOString();assertEdit(type,next.facilityId);
 }
 if(type==='exits'){next.facilityId=row.facilityId;next.branchId=AppDomain.BRANCH[next.siteName]||'';if(!row.exitId){if(!next.siteName||!next.roomNumber||!next.exitDate||!next.residentName)throw Error('新規退居履歴には事業所・部屋番号・氏名・退居日が必要です。');next.exitId=AppDomain.exitIdFor(next,next.exitDate);if(state.exits.some(x=>x.exitId===next.exitId))throw Error('退居履歴IDが既に存在します：'+next.exitId);next.roomId=state.rooms.find(x=>x.siteName===next.siteName&&x.roomNumber===next.roomNumber)?.roomId||'';}if(!RESTORE.includes(next.restorationStatus)&&next.restorationStatus!=='')throw Error('原状回復の選択肢が不正です。');next.updatedAt=new Date().toISOString();assertEdit(type,next.facilityId)}
 let newStaff=null,visitAction=null,extraVisits=[],leadToSync=null,pendingSalesEvent=null;
 if(type==='leads'){
  next.ownerName=String(next.ownerName||'').trim();if(!next.ownerName)throw Error('担当者名を入力してください。');
  if(index===null&&next.ownerId==='__NEW__'){
   do{next.ownerId='STAFF-'+uid('ID').split('-').at(-1)+'-'+Math.random().toString(36).slice(2,6).toUpperCase();}while(state.staff.some(p=>p.ownerId===next.ownerId));
   newStaff={ownerId:next.ownerId,ownerName:next.ownerName,active:'1'};
  }else{
   next.ownerId=next.ownerId||row.ownerId||'TEAM';
   if(!/^[A-Za-z0-9_-]+$/.test(next.ownerId))throw Error('内部担当IDが不正です。');
   if(!state.staff.some(p=>p.ownerId===next.ownerId))newStaff={ownerId:next.ownerId,ownerName:next.ownerName,active:'1'};
  }
  if(index!==null&&next.ownerId!==(row.ownerId||'TEAM'))throw Error('登録済み案件の担当者IDは変更できません。移管が必要な場合は履歴を保持する専用手順が必要です。');
  if(!['','可','不可'].includes(next.intakeResult||''))throw Error('インテーク結果が不正です。');
  if(!['','承認','否認'].includes(next.approvalResult||''))throw Error('社内承認結果が不正です。');
  if(next.externalFolderUrl&&!AppLinks.isSupported(next.externalFolderUrl))throw Error('外部フォルダのリンクは https:// / http:// または \\\\ で始まる共有パスを指定してください。');
  if(!STAGES.includes(next.stage))throw Error('営業進捗を選択してください。');
  if(!(newStaff&&index===null&&loadMode==='edit'&&role.startsWith('sales:')))assertEdit(type,next.facilityId,next.ownerId);
  next.leadId=row.leadId||uid('LEAD');next.updatedAt=new Date().toISOString();
  if(!CLOSURE.includes(next.closureStatus||'進行中'))throw Error('案件状態・終了区分を選び直してください。');
  const wasClosed=(row.closureStatus||'進行中')!=='進行中';
  if(next.closureStatus==='進行中'){next.closedDate='';next.closedStage='';}
  else if(!wasClosed){next.closedDate=next.closedDate||todayISO();next.closedStage=next.stage;}
  else {next.closedDate=next.closedDate||row.closedDate||todayISO();next.closedStage=row.closedStage||'';}
  if(next.closedDate&&!AppDomain.canDate(next.closedDate))throw Error('終了日が不正です。');
  next.isDeleted=row.isDeleted||'';next.deletedAt=row.deletedAt||'';
  const old=AppDomain.currentVisit(state,{...row,leadId:next.leadId});
  const dateChanged=!!(index!==null&&row.visitDate!==next.visitDate);
  if(dateChanged&&!next.visitDate&&old&&old.outcome==='予定')throw Error('見学予定を空欄にする場合は、先に見学履歴で中止にしてください。');
  if(old&&index!==null&&row.visitDate===next.visitDate&&old.scheduledDate!==next.visitDate)next.visitDate=old.scheduledDate;
  if(next.visitDate){
   let mode=next.visitDateChangeMode||'';
   if(!old&&index!==null&&row.visitDate&&row.visitDate!==next.visitDate){
    // Legacy lead dates had no corresponding visit row. Preserve the original plan first.
    if(!['correct','postpone','new'].includes(mode))throw Error('旧データの見学日を変更する際は訂正・延期・別見学から選択してください。');
    if(mode==='postpone'&&AppDomain.canDate(row.visitDate)){
     const id=uid('VISIT'),time=new Date().toISOString();
     extraVisits.push({visitId:id,leadId:next.leadId,ownerId:next.ownerId,facilityId:next.facilityId,scheduledDate:row.visitDate,performedDate:'',outcome:'延期',note:'旧案件に保存されていた見学予定日',updatedAt:time,createdAt:time,rescheduledFromVisitId:''});
    }
   }
   const staging={...state,visits:state.visits.concat(extraVisits),leads:state.leads};
   visitAction=AppDomain.planVisit(staging,next,next.visitDate,dateChanged?mode:'',()=>uid('VISIT'),new Date().toISOString());
   if(mode==='postpone'&&extraVisits.length&&visitAction.additions.length)visitAction.additions[0].rescheduledFromVisitId=extraVisits[0].visitId;
   next.currentVisitId=visitAction.primaryId;
   const requestedOutcome=next.currentVisitOutcome||'予定';
   if(!VISIT_OUTCOMES.includes(requestedOutcome))throw Error('見学対応状況を選択してください。');
   if(requestedOutcome==='延期')throw Error('延期の場合は「日付変更時の扱い」で延期を選び、新しい見学予定日を入力してください。');
   const visitId=visitAction.primaryId;
   const latest=visitAction.additions.find(v=>v.visitId===visitId)||visitAction.updates.find(v=>v.visitId===visitId)||state.visits.find(v=>v.visitId===visitId);
   if(latest){
    // Do not quietly overwrite completed visits while creating a new appointment.
    const isNewPlan=visitAction.additions.some(v=>v.visitId===visitId);
    const visitOutcome=isNewPlan&&dateChanged?'予定':requestedOutcome;
    const dateDone=isNewPlan&&dateChanged?'':(next.currentVisitPerformedDate||'');
    if(visitOutcome==='実施'&&!AppDomain.canDate(dateDone))throw Error('見学を実施した場合は実施日を指定してください。');
    if(dateDone&&!AppDomain.canDate(dateDone))throw Error('見学実施日の形式が不正です。');
    if(visitOutcome==='実施'&&dateDone<latest.scheduledDate)throw Error('実施日は見学予定日より前にできません。');
    const revised={...latest,outcome:visitOutcome,performedDate:visitOutcome==='実施'?dateDone:'',note:isNewPlan&&dateChanged?'':(next.currentVisitNote||''),facilityId:next.facilityId,updatedAt:new Date().toISOString()};
    const inserted=visitAction.additions.findIndex(v=>v.visitId===visitId),edited=visitAction.updates.findIndex(v=>v.visitId===visitId);
    if(inserted>=0)visitAction.additions[inserted]=revised;
    else if(edited>=0)visitAction.updates[edited]=revised;
    else if(revised.outcome!==latest.outcome||revised.performedDate!==latest.performedDate||revised.note!==latest.note||revised.facilityId!==latest.facilityId)visitAction.updates.push(revised);
   }
  }else if(next.currentVisitOutcome==='実施')throw Error('見学実施の登録には見学予定日が必要です。');
  let changed=index===null||['stage','note','referralCompanyName','visitDate','intakeDate','intakeResult','internalApplicationDate','approvalResult','applicationSubmitted','contractDate','plannedMoveInDate','closureStatus','closedDate','currentVisitOutcome','currentVisitPerformedDate','currentVisitNote','externalFolderUrl'].some(k=>next[k]!==row[k]);
  if(changed){const evt={eventId:uid('EVT'),leadId:next.leadId,ownerId:next.ownerId,facilityId:next.facilityId,customerName:next.customerName,stage:next.stage,eventDate:next.eventDate||todayISO(),detail:next.eventDetail||(index===null?'新規案件登録':'案件情報更新')};pendingSalesEvent=evt}
  delete next.eventDate;delete next.eventDetail;delete next.visitDateChangeMode;delete next.currentVisitOutcome;delete next.currentVisitPerformedDate;delete next.currentVisitNote;
 }
 if(type==='visits'){
  const lead=state.leads.find(l=>l.leadId===next.leadId);
  if(!lead)throw Error('紐づける営業案件がありません。');
  if(AppDomain.isDeletedLead(lead))throw Error('削除済みの案件に見学は登録できません。復元してください。');
  next.facilityId=lead.facilityId;next.ownerId=lead.ownerId||'TEAM';next.visitId=row.visitId||uid('VISIT');next.outcome ||= '予定';
  AppDomain.validateVisit(next,state);assertEdit(type,next.facilityId,next.ownerId);
  next.createdAt=row.createdAt||new Date().toISOString();next.updatedAt=new Date().toISOString();
  const newDate=next.rescheduledDate;delete next.rescheduledDate;
  if(next.outcome==='延期'&&row.outcome!=='延期'){if(row.outcome&&row.outcome!=='予定')throw Error('実施済・中止済みの見学を延期へ変更できません。');
   if(!newDate||!AppDomain.canDate(newDate)||newDate===next.scheduledDate)throw Error('延期する場合は異なる新しい見学予定日を指定してください。');
   if(row.scheduledDate&&next.scheduledDate!==row.scheduledDate)throw Error('延期する際は元の日付を変更しないでください。');
   if(state.visits.some(v=>v.leadId===lead.leadId&&v.scheduledDate===newDate&&v.outcome==='予定'))throw Error('同じ日の見学予定が既にあります。');
   const v={visitId:uid('VISIT'),leadId:lead.leadId,ownerId:lead.ownerId,facilityId:lead.facilityId,scheduledDate:newDate,performedDate:'',outcome:'予定',note:'',updatedAt:next.updatedAt,createdAt:next.updatedAt,rescheduledFromVisitId:next.visitId};
   extraVisits.push(v);leadToSync={lead,visit:v};
  }else if(newDate)throw Error('延期後の新しい予定日は「結果＝延期」のときだけ指定してください。');
  else if(row.scheduledDate&&next.scheduledDate!==row.scheduledDate&&row.outcome==='延期')throw Error('延期済みの旧日付は変更できません。');
  else if(!row.visitId||lead.currentVisitId===row.visitId){leadToSync={lead,visit:next};}
  if(index===null&&state.visits.some(v=>v.leadId===lead.leadId&&v.scheduledDate===next.scheduledDate&&v.outcome==='予定'))throw Error('同じ案件・日付の見学予定が既にあります。');
 }
 if(type==='rooms'&&['MZ','MK'].includes(next.facilityId)&&AppDomain.canDate(next.moveInDate)&&next.moveInDate<=todayISO()){
  const wasActive=index!==null&&['入居中','退居予定'].includes(row.status);
  const nowActive=['入居中','退居予定'].includes(next.status);
  if(nowActive&&!wasActive){
   if(!state.admissions.some(a=>a.roomId===next.roomId&&a.moveInDate===next.moveInDate)){
    state.admissions.push({admissionId:uid('ADM'),facilityId:next.facilityId,roomId:next.roomId,moveInDate:next.moveInDate,source:'auto',note:'居室マスタの新規入居を記録',updatedAt:new Date().toISOString()});
    markDirty('admission',next.facilityId);
   }
  }else if(nowActive&&wasActive&&row.moveInDate!==next.moveInDate){
   const old=state.admissions.find(a=>a.roomId===next.roomId&&a.moveInDate===row.moveInDate&&a.source==='auto');
   if(old){old.moveInDate=next.moveInDate;old.updatedAt=new Date().toISOString();markDirty('admission',next.facilityId);}
  }
 }
 if(type==='leads'&&newStaff&&index===null&&loadMode==='edit'&&role.startsWith('sales:')&&next.ownerId!==role.slice(6)){
   if(dirty.size)throw Error('新しい営業担当者を作成する前に、現在の担当ZIPの未保存変更を出力してください。保存後に改めて新規案件を登録してください。');
   if(!confirm(`新しい営業担当区分「${next.ownerName}（${next.ownerId}）」のZIPを発行します。\nこの案件は元の営業ZIPには保存されません。新しい担当ZIPを出力し、本部へ必要営業担当IDの追加を依頼してください。\n続行しますか？`))return;
   AppStorage.createSalesGroup(next.ownerId);role='sales:'+next.ownerId;
 }
 if(index===null)state[type].push(next);else state[type][index]=next;
 if(type==='leads'){
  if(pendingSalesEvent){state.salesEvents.push(pendingSalesEvent);markDirty('sales_event',next.ownerId);}
  const staff=state.staff.find(p=>p.ownerId===next.ownerId);
  if(newStaff)state.staff.push(newStaff);
  else if(staff&&staff.ownerName!==next.ownerName)staff.ownerName=next.ownerName;
  if(newStaff||(staff&&staff.ownerName===next.ownerName))markDirty('staff',next.ownerId);
  if(index!==null&&row.facilityId!==next.facilityId){
   for(const v of state.visits.filter(v=>v.leadId===next.leadId)){v.facilityId=next.facilityId;v.updatedAt=new Date().toISOString();}
   if(state.visits.some(v=>v.leadId===next.leadId))markDirty('visit',next.ownerId);
  }
  if(visitAction){for(let u of visitAction.updates){let i=state.visits.findIndex(v=>v.visitId===u.visitId);if(i>=0)state.visits[i]=u;}
   state.visits.push(...visitAction.additions,...extraVisits);
   if(visitAction.updates.length||visitAction.additions.length||extraVisits.length)markDirty('visit',next.ownerId);}
 }
 if(type==='visits'){
  state.visits.push(...extraVisits);
  if(leadToSync){leadToSync.lead.visitDate=leadToSync.visit.outcome==='中止'?'':leadToSync.visit.scheduledDate;
   leadToSync.lead.currentVisitId=leadToSync.visit.outcome==='中止'?'':leadToSync.visit.visitId;
   leadToSync.lead.updatedAt=new Date().toISOString();markDirty('lead',leadToSync.lead.ownerId||'TEAM');}
 }
 markDirty({rooms:'room',exits:'exit',leads:'lead',visits:'visit',admissions:'admission'}[type],['leads','visits'].includes(type)?next.ownerId:next.facilityId);
 closeModal();if(type==='leads')setupEditorScope();renderAll();
 if(type==='leads'&&newStaff&&role==='sales:'+newStaff.ownerId){setBanner(`新しい営業担当ID ${newStaff.ownerId} のZIPを作成中です。保存用ZIPを出力し「最新データ」に配置し、本部に必要営業担当IDの登録を依頼してください。元の営業ZIPは変更されません。`,'warning');}
 toast('変更をアプリ内に反映しました。ZIP出力後に共有フォルダへ配置してください。');
}
function saveNote(){if(!loaded)throw Error('データ未読込です。');if(!canEditCentral())throw Error('会議コメントは本部ZIPを担当編集モードで読み込んだときのみ変更できます。');let date=$('meetingDate').value,note=$('meetingComment').value;let r=state.meetingNotes.find(x=>x.meetingDate===date);if(!r){r={meetingDate:date,note:'',updatedAt:''};state.meetingNotes.push(r)}r.note=note;r.updatedAt=new Date().toISOString();markDirty('meeting_note');toast('コメントを一時保持しました。保存用ZIPを出力して共有フォルダへ配置してください。')}
function renderSettings(){let m=$('targetMonth').value||$('meetingDate').value.slice(0,7);$('targetMonth').value=m;let r=findTarget(m);$('targetInquiry').value=r?.inquiriesTarget??'';$('targetVacant').value=r?.vacantTarget??'';let date=$('snapshotDate').value||$('meetingDate').value;$('snapshotDate').value=loadMode==='all'?(frozenMeeting?.date||$('meetingDate').value):date;$('snapshotDate').disabled=loadMode==='all';let s=currStats('all');$('snapshotOverview').textContent=loadMode==='all'?`会議で確認したダッシュボードの数値を固定して確定します。現在のマスタ：${s.capacity}室 / 稼働 ${s.occupied}室 / 空室 ${s.vacant}室 / 稼働率 ${s.pct===null?'—':(s.pct*100).toFixed(1)+'%'}。${frozenMeeting?'承認済み（固定中）':'未承認'}。`:'担当編集モードです。全社の週次実績はこのモードで確定できません。';renderSnapshotTable()}
function saveTarget(){if(!loaded)throw Error('データ未読込です。');if(!canEditCentral())throw Error('月間目標は本部ZIPを担当編集モードで読み込んだときのみ変更できます。');let m=$('targetMonth').value;if(!/^\d{4}-\d{2}$/.test(m))throw Error('対象月を指定してください。');let i=$('targetInquiry').value,v=$('targetVacant').value;if([i,v].some(x=>x!==''&&(!Number.isInteger(+x)||+x<0)))throw Error('月目標は0以上の整数で指定してください。');let row=state.targets.find(x=>x.month===m);if(!row){row={month:m,inquiriesTarget:'',vacantTarget:''};state.targets.push(row)}row.inquiriesTarget=i;row.vacantTarget=v;markDirty('target');toast('月間目標をアプリ内に記録しました。保存用ZIPに出力してください。');renderAll()}
function meetingTotals(rows){return rows.reduce((sum,r)=>{for(let k of ['capacity','occupied','vacant','visitPlanned','visitDone','visitPending','visitPostponed','visitCancelled'])sum[k]=(sum[k]||0)+(+r[k]||0);return sum;},{});}
function meetingFingerprint(){let inputs=[state.rooms,state.visits,state.leads,AppStorage.loadedZipNames].map(x=>JSON.stringify(x)).join('|');let hash=2166136261;for(let i=0;i<inputs.length;i++){hash^=inputs.charCodeAt(i);hash=Math.imul(hash,16777619)}return (hash>>>0).toString(16).padStart(8,'0')}
function meetingRows(date){
 const activeVisits=AppDomain.visibleVisits(state.visits,state.leads),start=days(date,-7),end=days(date,-1),stamp=new Date().toISOString();
 return state.facilities.map(f=>{const occ=currStats(f.facilityId),v=AppDomain.visitStats(activeVisits,start,end,f.facilityId);return{meetingDate:date,facilityId:f.facilityId,capacity:occ.capacity,occupied:occ.occupied,vacant:occ.vacant,occupancyPct:occ.pct===null?'':occ.pct.toFixed(8),inquiryCountMonth:'',visitPlanned:v.planned,visitDone:v.done,visitPending:v.pending,visitPostponed:v.postponed,visitCancelled:v.cancelled,createdAt:stamp}});
}
function freezeMeeting(){
 if(!loaded||loadMode!=='all')throw Error('全社閲覧・会議モードで全ZIPを読み込んでください。');
 const check=AppStorage.validateCurrent(state,'all');if(check.errors.length)throw Error(check.errors.join('、'));
 if(dirty.size)throw Error('未保存の確定記録があります。本部ZIPを出力してから次の確認を開始してください。');
 const date=$('meetingDate').value;
 if(date!==weekTue(todayISO()))throw Error('現在週の火曜日を表示してください。過去週の現在マスタからの再確定は誤記録の原因となるため、この通常画面からは実行できません。');
 if($('dashboardFacility').value!=='all')throw Error('ダッシュボードの対象事業所を「全事業所」に変更してください。');
 if(!AppStorage.hasVisitSource())throw Error('見学履歴CSVが不足しています。');
 if(date<todayISO()&&!confirm('会議基準日の火曜日から日数が経過しています。現在のマスタには火曜日以降の変更も含まれる可能性があります。会議で確認した数値を今週の記録として承認する場合のみ続行してください。'))return;
 const rows=meetingRows(date),tot=meetingTotals(rows),signature=meetingFingerprint();
 const info=`${date} ／ 登録 ${tot.capacity}室・稼働 ${tot.occupied}室・空室 ${tot.vacant}室・入居率 ${tot.capacity?(tot.occupied/tot.capacity*100).toFixed(1):'—'}% ／ 見学予定 ${tot.visitPlanned}件・実施 ${tot.visitDone}件・未対応 ${tot.visitPending}件・延期 ${tot.visitPostponed}件・中止 ${tot.visitCancelled}件`;
 if(!confirm('営業会議で全員が確認したデータを固定しますか？\n\n'+info+'\n\n固定後に再読込すると承認は解除されます。'))return;
 frozenMeeting={date,rows,tot,signature,info,sourceNames:AppStorage.loadedZipNames.slice(),approvedAt:new Date().toISOString(),generation:importGeneration};
 renderMeetingDock();toast('会議確認データを固定しました。確認した同一数値を週次実績として確定できます。');
}
function unfreezeMeeting(){if(frozenMeeting&&!confirm('会議で承認した固定データを解除しますか？'))return;frozenMeeting=null;renderMeetingDock()}
function renderMeetingDock(){const dock=$('meetingDock');if(!dock)return;dock.hidden=!loaded||loadMode!=='all';if(dock.hidden)return;
 const approved=!!frozenMeeting,allowed=$('meetingDate').value===weekTue(todayISO())&&$('dashboardFacility').value==='all'&&!dirty.size;
 $('meetingLockStatus').textContent=approved?'承認済み（固定中）':'未承認';
 $('meetingLockDetails').textContent=approved?frozenMeeting.info+'\n承認日時：'+new Date(frozenMeeting.approvedAt).toLocaleString('ja-JP')+'／入力ZIP：'+frozenMeeting.sourceNames.length+'件':`対象：今週の火曜日（${weekTue(todayISO())}）。全事業所表示で承認してください。変更があれば再読込・再承認が必要です。`;
 $('meetingFreezeBtn').disabled=!allowed||approved;
 $('dashboardConfirmBtn').disabled=!approved||!!dirty.size;
 $('meetingUnfreezeBtn').disabled=!approved;
}
function saveSnapshot(){
 if(!loaded||loadMode!=='all')throw Error('全社閲覧・会議モードでのみ週次実績を確定できます。');
 if(!frozenMeeting)throw Error('先に全社ダッシュボードで「会議で承認したデータを固定」を実行してください。');
 if(frozenMeeting.generation!==importGeneration||frozenMeeting.signature!==meetingFingerprint())throw Error('承認後に読込内容が変わりました。もう一度会議データを確認・固定してください。');
 const check=AppStorage.validateCurrent(state,'all');if(check.errors.length)throw Error('全社データの再検証に失敗：'+check.errors.join('、'));
 if(dirty.size)throw Error('未保存の確定データがあります。本部ZIPを出力してください。');
 const date=frozenMeeting.date;if(date!==weekTue(todayISO()))throw Error('現在週以外の火曜日は通常確定できません。');
 const prev=state.snapshots.filter(x=>x.meetingDate===date),prior=prev.length?meetingTotals(prev):null;let reason='';
 if(prev.length){reason=prompt(`この火曜日は確定済みです。\n既存：稼働 ${prior.occupied}室 / 空室 ${prior.vacant}室 / 見学実施 ${prior.visitDone}件\n今回：稼働 ${frozenMeeting.tot.occupied}室 / 空室 ${frozenMeeting.tot.vacant}室 / 見学実施 ${frozenMeeting.tot.visitDone}件\n\n再確定の理由を必ず入力してください。`,'');if(reason===null)return;if(!reason.trim())throw Error('再確定には理由が必要です。');}
 if(!confirm(`以下の固定データを週次実績として確定しますか？\n\n${frozenMeeting.info}\n\n${prev.length?'既存の同日記録14件を更新します。':'同日記録を新規作成します。'}\n事業所・営業ZIPは変更しません。確定後は本部ZIP出力・手動配置が必要です。`))return;
 state.snapshots=state.snapshots.filter(s=>s.meetingDate!==date).concat(structuredClone(frozenMeeting.rows));
 state.confirmationAudit.push({meetingDate:date,confirmedAt:new Date().toISOString(),event:prev.length?'reconfirm':'confirm',reason:reason.trim()||'初回確定',previousSummary:prior?JSON.stringify(prior):'',newSummary:JSON.stringify(frozenMeeting.tot),sourceSignature:frozenMeeting.signature+' | '+frozenMeeting.sourceNames.join(' / ')});
 markDirty('weekly_snapshot');markDirty('confirmation_audit');frozenMeeting=null;renderAll();
 setBanner('営業会議で承認した数値を本部の週次記録に反映しました。まだ共有サーバーに保存されていません。本部ZIPを出力し「最新データ」へ配置してください。','warning');toast('会議実績を確定しました。本部ZIPの出力が必要です。');
}

function renderLoadCheck(){
 const e=$('readCheckSummary');if(!loaded){e.hidden=!importErrorText;if(importErrorText){e.className='read-check-summary warning';e.innerHTML='<strong>⚠ データZIPを読み込めませんでした</strong><p>'+esc(importErrorText).replaceAll('\n','<br>')+'</p><p>元のZIPを確認し、必要なファイルを選び直してください。未読込は実績0件を意味しません。</p>';}return}
 const chk=AppStorage.validation||{},files=AppStorage.loadedFiles||[],isAll=loadMode==='all';e.hidden=false;e.className='read-check-summary'+(chk.warnings?.length?' warning':'');
 const fac=chk.facilities?.filter(x=>x.loaded).length||0,owners=chk.expectedSales||['TEAM'];
 const salesLoaded=(chk.groups||[]).filter(x=>x.startsWith('sales:')).length;const head=isAll?`全社読込検証：正常（事業所 ${fac}/14、営業 ${salesLoaded}/${owners.length}、本部 1/1 ／ 全${chk.groups?.length||0}管理区分）`:`担当ZIP読込：正常（${(chk.groups||[]).length}管理区分）`; 
 const warnings=(chk.warnings||[]).map(x=>`<li>${esc(x)}</li>`).join('');
 const groups=(chk.facilities||[]).map(x=>`<li>${esc(x.name)}（${x.id}）：${x.loaded?'読込済み':'未読込'}</li>`).join('');
 const fileRows=files.map(f=>`<li>${esc(f.name)} ／ ${esc(f.groups.join(','))} ／ CSV ${f.count}件 ／ ZIP生成 ${esc(f.createdAt||'未記録')} ／ ファイル日時 ${f.modified?new Date(f.modified).toLocaleString('ja-JP'):'不明'}</li>`).join('');
 e.innerHTML=`${importErrorText?'<div class="import-error"><strong>⚠ 直前の読込に失敗しました（現在のデータは保持されています）</strong><p>'+esc(importErrorText).replaceAll('\n','<br>')+'</p></div>':''}<div class="check-head"><span>✓ ${head}</span><span>${isAll?'全社ダッシュボード使用可能':'担当範囲の編集・保存可能'}</span></div><div class="read-grid">${isAll?`<div class="read-cell">事業所：${fac}/14</div><div class="read-cell">営業必須：${owners.map(esc).join('、')}</div><div class="read-cell">本部：${chk.groups?.includes('central')?'読込済み':'未読込'}</div>`:`<div class="read-cell">対象：${esc((chk.groups||[]).join('、')||'—')}</div><div class="read-cell">読込ZIP：${files.length}件</div><div class="read-cell">営業まとめZIPは担当者を切替えて編集</div>`}</div>${warnings?'<strong>要確認（読込は許可）</strong><ul>'+warnings+'</ul>':''}<details><summary>事業所の読込状況・ZIP情報を確認</summary><ul>${groups}</ul><hr><ul>${fileRows||'<li>フォルダ一括読込</li>'}</ul></details><div class="footnote">「検証正常」は選択されたZIPの構造・必要区分の確認結果です。共有サーバー上の真の最新版や入力内容の正確性まで保証するものではありません。</div>`;
}
function renderData(){let groups={salesVisits:state.salesVisits.length,staff:state.staff.length,admissions:state.admissions.length,rooms:state.rooms.length,exits:state.exits.length,leads:state.leads.length,visits:state.visits.length,salesEvents:state.salesEvents.length,targets:state.targets.length,snapshots:state.snapshots.length,meetingNotes:state.meetingNotes.length};let missing=state.exits.filter(e=>!e.roomNumber).length,wrong=state.rooms.filter(r=>r.status&&!STATUS.includes(r.status)).length,empty=state.rooms.filter(r=>!r.status).length;let duplicates=state.rooms.length-new Set(state.rooms.map(r=>r.roomId)).size;let missingInquiry=state.leads.filter(r=>!r.inquiryDate).length;let inconsistentExit=state.exits.filter(r=>{let m=r.exitId?.match(/^[A-Z]{2}-([0-9]+)-/);return m&&r.roomNumber&&m[1]!==r.roomNumber}).length;
 $('dataInventory').innerHTML='<strong>現在の読込件数</strong><br>'+Object.entries(groups).map(([k,v])=>`${esc(k)}：${v}件`).join('　｜　')+`<br>⚠ 退居履歴の部屋番号未入力：${missing}件　／　居室ステータス未入力：${empty}件　／　定義外ステータス：${wrong}件　／　居室ID重複：${duplicates}件　／　問い合わせ日欠損：${missingInquiry}件　／　退居履歴IDと部屋番号の不一致候補：${inconsistentExit}件`;
 $('requiredSalesEditor').hidden=!canEditCentral();if(canEditCentral()&&document.activeElement!==$('requiredSalesIds'))$('requiredSalesIds').value=AppStorage.summaryRequired(state).join(',');
 $('auditSummary').innerHTML=state.confirmationAudit?.length?`<strong>週次確定・再確定の監査記録（最新5件）</strong><br>${state.confirmationAudit.slice(-5).reverse().map(x=>`${esc(x.meetingDate)} ／ ${x.event==='reconfirm'?'再確定':'初回確定'} ／ ${esc(x.confirmedAt)} ／ 理由：${esc(x.reason)}`).join('<br>')}`:'週次確定の新形式監査記録はまだありません（旧版の既存週次実績は引き継ぎます）。';
}
function saveRequiredSales(){if(!canEditCentral())throw Error('必要営業担当IDは本部ZIPの担当編集モードで登録してください。');let ids=$('requiredSalesIds').value.split(/[，,\s]+/).map(x=>x.trim()).filter(Boolean);if(!ids.length||ids.some(x=>!/^[A-Za-z0-9_-]+$/.test(x)))throw Error('半角英数字・ハイフン・アンダースコアの担当IDを指定してください。');ids=[...new Set(ids)];const old=AppStorage.summaryRequired(state);if(!confirm(`必要な営業ZIPを更新しますか？\n変更前：${old.join('、')}\n変更後：${ids.join('、')}\n\n必要な担当者を外すと全社検証から除外されます。`))return;
 state.salesOwnerRegister=ids.map(ownerId=>({ownerId,active:'1'}));markDirty('sales_owner_register');renderData();toast('必要営業担当IDをアプリ内で更新しました。本部ZIPを出力してください。')}

function renderNursing(){
 const facility=$('nursingFacility').value||'all',len=Number($('nursingDuration').value||6);
 let endMonth=$('nursingEndMonth').value||todayISO().slice(0,7);
 if(endMonth>todayISO().slice(0,7)){endMonth=todayISO().slice(0,7);$('nursingEndMonth').value=endMonth;}
 const details=Nursing112.summary(state,facility,endMonth,len);
 $('nursingKpis').innerHTML=Nursing112.kpiHTML(details);
 $('nursingChart').innerHTML=Nursing112.chartSVG(details);
 $('nursingMonthlyRows').innerHTML=details.months.map(m=>`<tr><td>${esc(m.month)}</td><td>${m.inCount}件</td><td>${m.outCount}件</td><td>${m.inRate.toFixed(1)}%</td><td>${m.outRate.toFixed(1)}%</td><td>${m.capacity}室</td></tr>`).join('');
 const requiredNursing=facility==='all'?['MZ','MK']:[facility];const complete=requiredNursing.every(id=>AppStorage.hasFile('room',id)&&AppStorage.hasFile('exit',id));
 const lack=details.missingDates;
 $('nursingCoverage').innerHTML=`<strong>データ精度：参考値（過去の入居・退居の全件登録は未確認）</strong><p>入居件数は現在の入居者の入居日、退居時に保存された入居日、追加入力された入居履歴から集計。退居件数は退居履歴から集計します。現在の登録室数を分母に用いるため、過去の室数変更は反映されません。</p>${lack?`<p>対象事業所に入居日未入力の入居中・退居予定居室が <strong>${lack}室</strong>あります。古い退居者の入居日も欠落している可能性があります。</p>`:''}${!complete?'<p>表示対象のroom.csvとexit.csvが読み込まれているか、ZIP選択状況を確認してください。</p>':''}`;
}
// === ver1.16: shared visit-destination master and independent salesperson visits ===
const DEST_CATEGORIES=['病院','居宅','地域包括','紹介会社','その他'];
let destinationMaster=structuredClone(window.VISIT_DEST_MASTER||{version:1,updatedAt:'',items:[]}),masterDirty=false,chosenDestinationId='',editingSalesVisitId='';
const normalizedSearch=s=>String(s||'').normalize('NFKC').replace(/[\s\u3000]+/g,'').toLocaleLowerCase('ja');
const normalizedName=s=>String(s||'').replace(/\u3000/g,' ').replace(/[Ａ-Ｚａ-ｚ０-９]/g,c=>String.fromCharCode(c.charCodeAt(0)-65248)).replace(/\s+/g,' ').trim();
function masterById(id){return destinationMaster.items.find(d=>d.id===id)}
function visitDestName(v){return masterById(v.destinationId)?.name||v.destinationName||'未入力'}
function masterEditable(){return canEditCentral()}
function salesVisitEditable(){return loaded&&loadMode==='edit'&&role.startsWith('sales:')&&AppStorage.hasGroup(role)}
function renderMaster(){
 const list=$('masterRows');if(!list)return;
 const term=normalizedSearch($('masterFilter').value),category=$('masterFilterCategory').value,showInactive=$('masterShowInactive').checked;
 const filtered=destinationMaster.items.filter(d=>(showInactive||d.status!=='inactive')&&(category==='all'||category===d.category)&&(!term||normalizedSearch(d.id+' '+d.name).includes(term)));
 $('masterCount').textContent=`表示 ${filtered.length} / 登録 ${destinationMaster.items.length}件`;
 list.innerHTML=filtered.slice(0,100).map(d=>{let permit=masterEditable();return `<tr class="${d.status==='inactive'?'master-inactive':''}"><td>${permit?`<button class="small-btn master-select" data-id="${esc(d.id)}">編集</button> <button class="small-btn ${d.status==='inactive'?'':'danger-btn'} master-toggle" data-id="${esc(d.id)}">${d.status==='inactive'?'復帰':'無効'}</button>`:'閲覧のみ'}</td><td>${esc(d.id)}</td><td>${esc(d.name)}</td><td>${esc(d.category)}</td><td>${d.status==='inactive'?'無効':'有効'}</td><td>${esc(d.review||'—')}</td></tr>`}).join('')||'<tr><td colspan="6">該当する訪問先はありません。</td></tr>';
 list.querySelectorAll('.master-select').forEach(b=>b.onclick=()=>{const d=masterById(b.dataset.id);$('masterId').value=d.id;$('masterCategory').value=d.category;$('masterName').value=d.name;$('masterName').focus()});
 list.querySelectorAll('.master-toggle').forEach(b=>b.onclick=()=>wrap(()=>toggleDestination(b.dataset.id))());
 $('masterSave').disabled=!masterEditable();$('masterExport').disabled=!masterEditable()||!masterDirty;
 $('masterEditNote').textContent=masterEditable()?'本部担当モードで編集中。更新後はマスタファイル出力・差替えが必要です。':'閲覧のみ。追加・編集・無効化には本部ZIPを担当編集モードで読み込んでください。';
 $('masterSaveStatus').textContent=masterDirty?'⚠ マスタに未配置の変更があります。更新用destination_master.jsを出力し、共有サーバー上の同名ファイルを差し替えてください。':'マスタは現在、同梱ファイルと一致しています。';
}
function resetMasterForm(){$('masterForm').reset();$('masterId').value='';$('masterCategory').value='病院'}
function toggleDestination(id){
 if(!masterEditable())throw Error('訪問先マスタの変更には本部ZIPの担当編集が必要です。');
 let d=masterById(id);if(!d)throw Error('訪問先IDが見つかりません。');
 let inactive=d.status==='inactive';if(!confirm(`${d.name} を${inactive?'有効に戻す':'無効にする'}操作を実行しますか？\n過去の営業訪問実績は削除されません。`))return;
 d.status=inactive?'active':'inactive';masterDirty=true;renderMaster();toast('マスタの状態を変更しました。更新用ファイルを出力してください。');
}
function saveDestination(){
 if(!masterEditable())throw Error('訪問先マスタの変更には本部ZIPの担当編集が必要です。');
 const id=$('masterId').value,name=normalizedName($('masterName').value),category=$('masterCategory').value;
 if(!name||!DEST_CATEGORIES.includes(category))throw Error('分類と名称を入力してください。');
 const same=destinationMaster.items.filter(d=>normalizedSearch(d.name)===normalizedSearch(name)&&d.id!==id);
 if(same.length&&!confirm('同一名称の登録候補があります：'+same.map(x=>x.name+' ('+x.id+')').join('、')+'\n重複の可能性がありますが、登録を続行しますか？'))return;
 if(id){const d=masterById(id);if(!d)throw Error('訪問先IDが見つかりません。');d.name=name;d.category=category;d.review='管理画面で更新';}
 else{let max=Math.max(0,...destinationMaster.items.map(x=>Number((x.id||'').match(/^VST(\d+)$/)?.[1]||0)));let newid;
  do{newid='VST'+String(++max).padStart(4,'0')}while(masterById(newid));
  destinationMaster.items.push({id:newid,category,name,status:'active',review:'管理画面で追加',note:''});
 }
 masterDirty=true;resetMasterForm();renderMaster();toast('マスタ変更を保持しました。更新用ファイルを出力してください。');
}
function exportDestinationMaster(){
 if(!masterEditable())throw Error('訪問先マスタを出力するには本部ZIPを担当編集モードで読み込んでください。');
 if(!masterDirty)throw Error('未出力のマスタ変更はありません。');
 let items=destinationMaster.items;const ids=new Set();for(let d of items){if(!d.id||ids.has(d.id))throw Error('訪問先IDが不正または重複しています。');ids.add(d.id);if(!d.name||!DEST_CATEGORIES.includes(d.category))throw Error('訪問先の名称・分類が不正です。')}
 destinationMaster.version=(Number(destinationMaster.version)||0)+1;destinationMaster.updatedAt=new Date().toISOString();
 const txt='/* 営業訪問先共通マスタ。ver1.16の訪問先マスタ管理画面が出力。 */\nwindow.VISIT_DEST_MASTER='+JSON.stringify(destinationMaster)+';\n';
 CsvTools.download(new Blob([txt],{type:'text/javascript;charset=utf-8'}),'destination_master.js');
 // An exported file is NOT assumed to have been copied to the shared server.
 $('masterSaveStatus').textContent='更新用ファイルを出力しました。共有サーバーのjs/destination_master.jsをバックアップして差し替え、アプリを再起動してください。';
 toast('マスタを出力しました。共有フォルダへ差し替えるまで未配置です。');
}
function chooseSalesDestination(id){
 const d=masterById(id);if(!d||d.status==='inactive')throw Error('候補が無効、または見つかりません。');
 chosenDestinationId=id;$('svCategory').value=d.category;$('svChosen').value=d.name;$('svManual').value='';$('svSearch').value=d.name;renderSalesSuggestions();
}
function renderSalesSuggestions(){
 const el=$('svSuggestions');if(!el)return;const cat=$('svCategory').value,term=normalizedSearch($('svSearch').value);
 const matching=destinationMaster.items.filter(d=>d.status!=='inactive'&&d.category===cat&&(!term||normalizedSearch(d.name).includes(term)));
 el.innerHTML=matching.slice(0,25).map(d=>`<button type="button" class="${chosenDestinationId===d.id?'selected':''}" data-id="${esc(d.id)}" title="${esc(d.name)}">${esc(d.name)}</button>`).join('')||'<span class="small-muted">候補なし。未登録先は仮入力できます。</span>';
 el.querySelectorAll('button').forEach(b=>b.onclick=()=>chooseSalesDestination(b.dataset.id));
}
function resetSalesVisitForm(){
 editingSalesVisitId='';chosenDestinationId='';$('salesVisitForm').reset();$('salesVisitFormTitle').textContent='営業訪問を登録';$('svDate').value=todayISO();$('svChosen').value='';$('svSearch').value='';$('svManual').value='';$('svOwner').value=salesVisitEditable()?displayOwner(role.slice(6)):'読取専用';renderSalesSuggestions();
}
function renderSalesVisits(){
 const tbody=$('salesVisitsRows');if(!tbody)return;
 const key=normalizedSearch($('salesVisitFilter').value),m=$('salesVisitMonth').value,mode=$('salesVisitDisplay').value;
 const list=state.salesVisits.filter(v=>(!m||v.visitDate.startsWith(m))&&(mode==='all'||(v.isDeleted==='1')===(mode==='deleted'))&&(!key||normalizedSearch([visitDestName(v),v.ownerId,staffName(v.ownerId),v.activity,v.result].join(' ')).includes(key))).sort((a,b)=>b.visitDate.localeCompare(a.visitDate));
 $('salesVisitsCount').textContent=list.length+'件';
 tbody.innerHTML=list.map(v=>{let permit=salesVisitEditable()&&v.ownerId===role.slice(6);return `<tr class="${v.isDeleted==='1'?'master-inactive':''}"><td>${permit?`<button class="small-btn sv-edit" data-id="${esc(v.salesVisitId)}">編集</button> <button class="small-btn sv-toggle ${v.isDeleted==='1'?'':'danger-btn'}" data-id="${esc(v.salesVisitId)}">${v.isDeleted==='1'?'復元':'削除'}</button>`:'閲覧のみ'}</td><td>${esc(v.visitDate)}</td><td>${esc(staffName(v.ownerId))}</td><td title="${esc(v.destinationName)}">${esc(visitDestName(v))}</td><td>${esc(v.destinationCategory)}</td><td>${esc(v.result)}</td><td title="${esc(v.activity)}">${esc(v.activity).slice(0,90)}</td><td>${esc(v.nextDate)||'—'}</td></tr>`}).join('')||'<tr><td colspan="8">該当する営業訪問実績はありません。</td></tr>';
 tbody.querySelectorAll('.sv-edit').forEach(b=>b.onclick=()=>editSalesVisit(b.dataset.id));
 tbody.querySelectorAll('.sv-toggle').forEach(b=>b.onclick=()=>wrap(()=>toggleSalesVisit(b.dataset.id))());
 let edit=salesVisitEditable();$('svSave').disabled=!edit;$('salesVisitForm').querySelectorAll('input:not([readonly]),select,textarea').forEach(el=>el.disabled=!edit);
 $('salesVisitReadOnlyNote').textContent=edit?'編集対象：'+displayOwner(role.slice(6))+'。実績はこの担当者のZIPにのみ記録されます。':'閲覧モードです。営業担当者の個別ZIPを担当編集モードで読み込んでください。';
 if(!editingSalesVisitId)$('svOwner').value=edit?displayOwner(role.slice(6)):'読取専用';
}
function editSalesVisit(id){
 const v=state.salesVisits.find(x=>x.salesVisitId===id);if(!v)throw Error('営業訪問IDが見つかりません。');
 if(!salesVisitEditable()||role.slice(6)!==v.ownerId)throw Error('他営業担当者の実績は編集できません。');
 editingSalesVisitId=id;chosenDestinationId=v.destinationId||'';
 const ids={svDate:'visitDate',svCategory:'destinationCategory',svActivity:'activity',svResult:'result',svContact:'contactName',svPurpose:'purpose',svNextDate:'nextDate',svNextAction:'nextAction',svCompanions:'companions'};
 for(let [input,field] of Object.entries(ids))$(input).value=v[field]||'';
 $('svChosen').value=chosenDestinationId?(masterById(chosenDestinationId)?.name||v.destinationName):'';
 $('svManual').value=chosenDestinationId?'':v.destinationName;
 $('svSearch').value='';$('svOwner').value=displayOwner(v.ownerId);$('salesVisitFormTitle').textContent='営業訪問を編集（ID：'+id+'）';renderSalesSuggestions();$('svDate').focus();
}
function toggleSalesVisit(id){
 const v=state.salesVisits.find(x=>x.salesVisitId===id);if(!v)throw Error('営業訪問IDが見つかりません。');
 if(!salesVisitEditable()||role.slice(6)!==v.ownerId)throw Error('他営業担当者の実績を変更できません。');
 if(!confirm('この営業訪問実績を'+(v.isDeleted==='1'?'復元':'削除')+'しますか？\n記録は論理削除され、ZIPに保持されます。'))return;
 v.isDeleted=v.isDeleted==='1'?'':'1';v.deletedAt=v.isDeleted?new Date().toISOString():'';v.updatedAt=new Date().toISOString();markDirty('sales_visit',v.ownerId);renderSalesVisits();
}
function saveSalesVisit(){
 if(!salesVisitEditable())throw Error('営業担当者の個別ZIPで編集してください。');
 const date=$('svDate').value,category=$('svCategory').value,dest=chosenDestinationId?masterById(chosenDestinationId):null;
 const name=normalizedName(dest?.name||$('svManual').value),activity=$('svActivity').value.trim(),result=$('svResult').value;
 if(!AppDomain.canDate(date)||!name||!activity||!DEST_CATEGORIES.includes(category)||!['担当者と面談','資料手渡しのみ','不在・資料投函','その他'].includes(result))throw Error('訪問日・訪問先・分類・活動内容・対応結果を確認してください。');
 if(dest&&dest.category!==category)throw Error('選択した訪問先と分類が一致しません。');
 const nextDate=$('svNextDate').value;if(nextDate&&!AppDomain.canDate(nextDate))throw Error('次回予定日が不正です。');
 const owner=role.slice(6),old=state.salesVisits.find(x=>x.salesVisitId===editingSalesVisitId),now=new Date().toISOString();
 if(old&&old.ownerId!==owner)throw Error('内部担当IDの不一致により保存を拒否しました。');
 const same=state.salesVisits.filter(v=>v.salesVisitId!==editingSalesVisitId&&v.ownerId===owner&&v.visitDate===date&&v.isDeleted!=='1'&&normalizedSearch(v.destinationName)===normalizedSearch(name));
 if(same.length&&!confirm('同じ担当者・同じ日・同じ訪問先の実績が既にあります。別の訪問活動として登録しますか？'))return;
 const next={salesVisitId:old?.salesVisitId||uid('SV'),ownerId:owner,visitDate:date,destinationId:dest?.id||'',destinationName:name,destinationCategory:category,activity,result,contactName:$('svContact').value.trim(),purpose:$('svPurpose').value,nextDate,nextAction:$('svNextAction').value.trim(),companions:$('svCompanions').value.trim(),isDeleted:old?.isDeleted||'',deletedAt:old?.deletedAt||'',createdAt:old?.createdAt||now,updatedAt:now};
 if(old)state.salesVisits[state.salesVisits.indexOf(old)]=next;else state.salesVisits.push(next);
 markDirty('sales_visit',owner);resetSalesVisitForm();renderSalesVisits();toast('営業訪問をアプリ内に記録しました。担当ZIPを出力してください。');
}
function createIndependentSalesOwner(){
 if(!salesVisitEditable())throw Error('新規担当者の発行には既存の営業ZIPを担当編集モードで読み込んでください。');
 if(dirty.size)throw Error('既存担当者の未出力変更があります。まず担当ZIPを保存し、再読込してから登録してください。');
 const name=normalizedName($('newSalesOwnerName').value);
 if(!name)throw Error('新担当者の氏名を入力してください。');
 if(!confirm(`${name} の専用営業ZIPを作成します。\n既存の担当者ZIPは変更しません。\n作成後はこの新担当者のZIPをダウンロードし、本部へ内部IDを追加してください。`))return;
 let id;do{id='STAFF-'+uid('OWN').split('-').at(-1)+'-'+Math.random().toString(36).slice(2,6).toUpperCase()}while(state.staff.some(x=>x.ownerId===id)||AppStorage.hasGroup('sales:'+id));
 AppStorage.createSalesGroup(id);state.staff.push({ownerId:id,ownerName:name,active:'1'});role='sales:'+id;markDirty('staff',id);populateRoles();$('newSalesOwnerName').value='';changeView('data');renderAll();toast('営業担当を仮登録しました。専用ZIPを出力してください：'+id);
}
function monthlyHighlights(date,fac){
 const month=date.slice(0,7),end=month+'-31',at=(d)=>d&&d.slice(0,7)===month&&d<=date;
 const hasRooms=state.rooms.some(r=>fac==='all'||r.facilityId===fac);
 const admissionKeys=new Set();for(const a of state.admissions)if((fac==='all'||a.facilityId===fac)&&at(a.moveInDate))admissionKeys.add(a.roomId+'|'+a.moveInDate);
 for(const r of state.rooms)if((fac==='all'||r.facilityId===fac)&&at(r.moveInDate)&&isOccupied(r))admissionKeys.add(r.roomId+'|'+r.moveInDate);
 const exits=state.exits.filter(x=>(fac==='all'||x.facilityId===fac)&&at(x.exitDate)).length;
 const validLeads=new Set(state.leads.filter(l=>!AppDomain.isDeletedLead(l)).map(l=>l.leadId));
 const seenVisit=new Set(),visits=state.visits.filter(v=>{if(seenVisit.has(v.visitId)||!validLeads.has(v.leadId)||!v.scheduledDate?.startsWith(month)||(fac!=='all'&&v.facilityId!==fac)||['延期','中止'].includes(v.outcome))return false;seenVisit.add(v.visitId);return true}).length;
 const salesCount=state.salesVisits.filter(v=>v.isDeleted!=='1'&&at(v.visitDate)).length;
 $('kpiMonthAdmissions').textContent=hasRooms?admissionKeys.size+'人':'—';$('kpiMonthExits').textContent=hasRooms?exits+'人':'—';
 $('kpiMonthVisits').textContent=AppStorage.hasVisitSource()?visits+'件':'—';
 $('kpiMonthSalesVisits').textContent=fac==='all'&&loadMode==='all'?salesCount+'件':'—';
}

function changeView(view){currentView=view;document.querySelectorAll('.view').forEach(e=>e.classList.toggle('active',e.id==='view-'+view));document.querySelectorAll('.nav-item').forEach(e=>e.classList.toggle('active',e.dataset.view===view));let titles={dashboard:['全社入居率ダッシュボード','毎週火曜日の営業会議に使う、14事業所の集計画面'],nursing:['ナーシング入退居分析','倉敷水江・三門の月別入退居件数・入退居率'],rooms:['部屋状態管理マスタ','364室の現状・入居予定・介護度などを編集'],exits:['退居履歴と原状回復','退居済み居室の入居準備状況を追跡'],leads:['見学対応案件・進捗管理','見学予定と対応状況は案件の編集画面から管理'],salesvisits:['営業訪問・実績管理','訪問実績を担当者ZIPに保存'],destinations:['訪問先マスタ管理','共有マスタの追加・編集・無効化・復帰'],meeting:['会議目標・実績確定','月間目標と週次実績を登録'],data:['CSVデータ管理','入出力・バックアップ・データ品質の確認']};$('pageTitle').textContent=titles[view][0];$('pageSubtitle').textContent=titles[view][1];renderAll()}
function renderAll(){
 document.body.classList.toggle('app-unloaded',!loaded);document.body.classList.toggle('data-ready',loaded);document.body.classList.toggle('mode-all',loadMode==='all');document.body.classList.toggle('mode-edit',loadMode==='edit');
 $('loadModeSelect').value=loadMode;$('gateModeSelect').value=loadMode;$('gateModeHelp').textContent=loadMode==='all'?'「最新データ」の事業所・営業・本部ZIPを一度に選択してください。営業3名分が1つのZIPでも利用できます。':'担当の事業所・営業・本部ZIPを選択します。営業まとめZIPでは読み込み後に担当者を選べます。';
 updateStatus();renderLoadCheck();
 if(!loaded){
  for(const id of ['kpiOccupancy','kpiArrow','kpiPrevVacant','eventCount','visitSummary','visitSourceNote','periodLabel','nursingCoverage','dataInventory','snapshotOverview','kpiMonthAdmissions','kpiMonthExits','kpiMonthVisits','kpiMonthSalesVisits']){const e=$(id);if(e)e.textContent='—';}
  $('kpiOccupied').textContent='— / —';$('nursingKpis').innerHTML='';$('nursingChart').innerHTML='';$('nursingMonthlyRows').innerHTML='';
  ['rooms','exits','admissions','leads','visits'].forEach(t=>{const e=$(t+'Table');if(e)e.innerHTML='';const c=$(t+'Count');if(c)c.textContent='—';});
  $('snapshotCount').textContent='—';$('snapshotsTable').innerHTML='';$('facilityBars').innerHTML='';$('visitBars').innerHTML='';$('weeklyEvents').innerHTML='';$('monthlyMetrics').innerHTML='';$('dueDepartures').innerHTML='';$('meetingComment').value='';renderMeetingDock();return;
 }
 if(currentView==='dashboard'&&loadMode==='edit'){currentView=role.startsWith('facility:')?'rooms':role.startsWith('sales:')?'leads':'meeting';document.querySelectorAll('.view').forEach(e=>e.classList.toggle('active',e.id==='view-'+currentView));document.querySelectorAll('.nav-item').forEach(e=>e.classList.toggle('active',e.dataset.view===currentView));}
 if(currentView==='dashboard')dashboard();if(currentView==='nursing'){renderNursing();renderTable('admissions');}if(currentView==='rooms'){renderTable('rooms');renderDueList();}if(currentView==='exits')renderTable('exits');if(currentView==='leads'){renderTable('leads');renderTable('visits');}if(currentView==='meeting')renderSettings();if(currentView==='salesvisits'){renderSalesVisits();renderSalesSuggestions();}if(currentView==='destinations')renderMaster();if(currentView==='data')renderData();
 const edit=loadMode==='edit';$('addAdmissionBtn').disabled=!edit||!(role==='admin'||['facility:MZ','facility:MK'].includes(role));$('addRoomBtn').disabled=!edit||!role.startsWith('facility:');$('addExitBtn').disabled=!edit||!role.startsWith('facility:');$('addLeadBtn').disabled=!edit||!role.startsWith('sales:');
 $('newSalesOwnerEditor').hidden=!(loaded&&loadMode==='edit'&&role.startsWith('sales:'));$('saveTarget').disabled=!canEditCentral();$('saveSnapshot').disabled=loadMode!=='all'||!frozenMeeting||!!dirty.size;$('saveComment').disabled=!canEditCentral();$('meetingComment').disabled=!canEditCentral();
 document.querySelectorAll('#nav .nav-item').forEach(btn=>{let view=btn.dataset.view;if(loadMode==='all'){btn.disabled=false;return;}const allow=role.startsWith('facility:')?['rooms','exits','destinations','data',...(['MZ','MK'].includes(role.slice(9))?['nursing']:[])]:role.startsWith('sales:')?['leads','salesvisits','destinations','data']:['meeting','destinations','data'];btn.disabled=!allow.includes(view);});

 if(role.startsWith('facility:')&&['MZ','MK'].includes(role.slice(9))){$('nursingFacility').value=role.slice(9);$('nursingFacility').disabled=true}else $('nursingFacility').disabled=false;
 renderMeetingDock();
}
function applyImported(res,message){
 state=res.state;loaded=true;loadedAt=new Date();loadedCSVCount=res.recCount;dirty.clear();frozenMeeting=null;importErrorText='';role='admin';populateRoles();if(loadMode==='edit'&&role.startsWith('sales:'))$('leadOwnerFilter').value=role.slice(6);
 resetSalesVisitForm();if(loadMode==='edit')changeView(role.startsWith('facility:')?'rooms':role.startsWith('sales:')?'leads':'meeting');
 else { $('meetingDate').value=weekTue();$('snapshotDate').value=$('meetingDate').value;changeView('dashboard'); }
 const complete=loadMode==='all';setBanner(`${message}。${complete?'全社読込検証を通過しました。':'担当ZIPを検証しました。'} CSV ${res.recCount}件。${res.check.warnings.length?'警告は読込確認欄をご覧ください。':''}`,res.check.warnings.length?'warning':'');renderAll();toast(`CSV ${res.recCount}ファイルの読込を検証しました。`);
}

function clearLoadedData(){
 if(!loaded)return;
 const warning=dirty.size?`未保存・未配置の変更が ${dirty.size}種類あります。これらの編集は失われます。\n\n`:'';
 if(!confirm(`読込データをクリアしますか？\n\n${warning}現在の居室・退居・営業・見学・会議データを画面から破棄し、読込ファイル情報も消去します。\n共有フォルダ上のZIPは削除されません。\n\n続行しますか？`))return;
 importGeneration++;AppAuth.reset();loaded=false;loadedAt=null;loadedCSVCount=0;frozenMeeting=null;importErrorText='';dirty.clear();AppStorage.reset();state=emptyData();
 role='admin';viewFacility='all';leadMode='active';filters={rooms:{},exits:{},leads:{},visits:{},admissions:{}};
 sorting={exits:{key:'exitDate',dir:-1},visits:{key:'scheduledDate',dir:1},admissions:{key:'moveInDate',dir:-1}};
 $('leadMode').value='active';$('leadOwnerFilter').value='';activeModal=null;$('modalOverlay').hidden=true;
 $('meetingDate').value=weekTue();$('snapshotDate').value=$('meetingDate').value;$('targetMonth').value=$('meetingDate').value.slice(0,7);
 for(const id of ['targetInquiry','targetVacant','meetingComment','importZipInput','folderReadOnlyInput']){const el=$(id);if(el)el.value='';}
 populateRoles();changeView('dashboard');
 setBanner('【データ未読込】読込データと未配置の編集内容をクリアしました。共有サーバー内のZIPは削除されていません。業務開始時に最新版ZIPを読み込んでください。','warning');
 toast('読込データをクリアしました。ZIPは削除していません。');
}
async function importPackages(files){
 if(loadMode==='all'&&!AppAuth.isAuthorized())throw Error('全社ZIPを読み込む前にパスワードを入力してください。');
 if(importBusy)throw Error('読込処理中です。');
 if(dirty.size&&!confirm('未配置の編集内容があります。新しくZIPを読み込むと破棄されます。続行しますか？'))return;
 const token=++importGeneration;importBusy=true;updateStatus();
 try{const res=await AppStorage.importPackages(files,loadMode);if(token!==importGeneration)return;applyImported(res,`ZIP ${AppStorage.lastImportSize}個を読込済み`);}
 catch(e){importErrorText=e.message;renderLoadCheck();setBanner('ZIPの読込に失敗しました。上部の検証結果を確認し、ZIPを選び直してください。','danger');throw e;}
 finally{importBusy=false;updateStatus();}
}
async function importFolderReadOnly(files){
 if(loadMode==='all'&&!AppAuth.isAuthorized())throw Error('全社データを読み込む前にパスワードを入力してください。');
 if(importBusy)throw Error('読込処理中です。');
 if(loadMode==='edit')throw Error('担当編集は保存元を特定するためZIPを読み込んでください。フォルダ一括読込は全社閲覧のみ利用できます。');
 if(dirty.size&&!confirm('未配置の編集内容があります。新しくフォルダを読み込むと破棄されます。続行しますか？'))return;
 const token=++importGeneration;importBusy=true;updateStatus();
 try{const res=await AppStorage.importFolder(files,loadMode);if(token!==importGeneration)return;applyImported(res,'dataフォルダから読み込みました（共有フォルダへの直接保存はできません）');}
 catch(e){importErrorText=e.message;renderLoadCheck();setBanner('フォルダ読込に失敗しました。検証結果を確認してください。','danger');throw e;}
 finally{importBusy=false;updateStatus();}
}
function save(){if(!loaded)throw Error('データ未読込です。最新版ZIPを読み込んでください。');if(!dirty.size){toast('未反映の変更はありません。');return;}let pack=AppStorage.exportEdits(state,dirty,loadMode);CsvTools.download(pack.file,pack.name);setBanner(`保存用ZIP「${pack.name}」のダウンロードを開始しました。これはサーバーへの保存完了ではありません。Windowsのエクスプローラーで共有フォルダにコピーし、同一担当の旧版を世代管理してください。`,'warning');toast('保存用ZIPを生成しました。共有フォルダへコピーするまで他の担当者には反映されません。')}
// === ver1.17b: password change is independent of loaded ZIP data. ===
let authPendingRead='zip',authAttemptBusy=false,passwordChangeBusy=false;
function authError(message){$('authLoginMessage').textContent=message;}
function closeAuthLogin(){if(authAttemptBusy)return;$('authOverlay').hidden=true;$('authPassword').value='';authError('');$('authLoginSuccess').hidden=true;$('authLoginForm').hidden=false;}
function openPasswordChange(){
 closeAuthLogin();$('passwordChangeForm').reset();$('passwordChangeMessage').textContent='';$('passwordChangeDone').hidden=true;$('passwordChangeForm').hidden=false;
 const issue=AppAuth.status();if(issue){$('passwordChangeMessage').textContent=issue;$('passwordChangeSubmit').disabled=true;}else $('passwordChangeSubmit').disabled=false;
 $('passwordChangeOverlay').hidden=false;$('currentPassword').focus();
}
function closePasswordChange(){if(passwordChangeBusy)return;$('passwordChangeOverlay').hidden=true;$('passwordChangeForm').reset();$('passwordChangeMessage').textContent='';}
function openAuthLogin(pending='zip'){
 if(loaded)return;
 authPendingRead=pending;
 const error=AppAuth.status();
 $('authOverlay').hidden=false;$('authLoginForm').hidden=false;$('authLoginSuccess').hidden=true;$('authLoginForm').reset();
 authError(error||'');$('authSubmit').disabled=!!error;
 $('authPassword').focus();
}
function requestDataPicker(kind='zip'){
 if(importBusy)return;
 if(loadMode==='all'&&!AppAuth.isAuthorized()){openAuthLogin(kind);return;}
 $(kind==='folder'?'folderReadOnlyInput':'importZipInput').click();
}
async function submitAuthLogin(event){
 event.preventDefault();if(authAttemptBusy)return;
 authAttemptBusy=true;$('authSubmit').disabled=true;authError('認証を確認しています…');
 try{
  const result=await AppAuth.authenticate($('authPassword').value);
  if(!result.ok){authError('パスワードが正しくありません。再入力してください。');$('authPassword').value='';$('authPassword').focus();return;}
  if(result.mustChange){
   closeAuthLogin();
   authError('');
   // Caller remains in edit mode. Replacement config is required to unlock all-mode.
   $('authOverlay').hidden=true;
   openPasswordChange();
   $('passwordChangeMessage').textContent='初期パスワード123456は試験用です。全社データを読み込む前に変更用設定ファイルを出力し、差し替えてアプリを再起動してください。';
   return;
  }
  loadMode='all';renderAll();$('authLoginForm').hidden=true;$('authLoginSuccess').hidden=false;
  $('authSelectZip').focus();
 }catch(err){authError(err.message);}
 finally{authAttemptBusy=false;$('authSubmit').disabled=!!AppAuth.status();}
}
async function submitPasswordChange(event){
 event.preventDefault();if(passwordChangeBusy)return;
 passwordChangeBusy=true;$('passwordChangeSubmit').disabled=true;
 $('passwordChangeMessage').textContent='設定ファイルを作成しています…';
 try{
  const content=await AppAuth.createChangedConfig($('currentPassword').value,$('newPassword').value,$('newPasswordConfirm').value);
  CsvTools.download(new Blob([content],{type:'text/javascript;charset=utf-8'}),'auth-config.js');
  $('passwordChangeForm').reset();$('passwordChangeForm').hidden=true;$('passwordChangeDone').hidden=false;
 }catch(err){$('passwordChangeMessage').textContent=err.message;}
 finally{passwordChangeBusy=false;$('passwordChangeSubmit').disabled=!!AppAuth.status();}
}

function wrap(fn){return async(...args)=>{try{await fn(...args)}catch(err){console.error(err);toast('処理を完了できません：'+err.message)}}}
function init(){
 $('masterFilter').oninput=renderMaster;$('masterFilterCategory').onchange=renderMaster;$('masterShowInactive').onchange=renderMaster;
 $('masterForm').addEventListener('submit',e=>{e.preventDefault();wrap(saveDestination)()});$('masterReset').onclick=resetMasterForm;$('masterExport').onclick=wrap(exportDestinationMaster);
 $('salesVisitFilter').oninput=renderSalesVisits;$('salesVisitMonth').onchange=renderSalesVisits;$('salesVisitDisplay').onchange=renderSalesVisits;
 $('svCategory').onchange=()=>{chosenDestinationId='';$('svChosen').value='';renderSalesSuggestions()};
 $('svSearch').oninput=()=>{chosenDestinationId='';$('svChosen').value='';renderSalesSuggestions()};
 $('svManual').oninput=()=>{if($('svManual').value.trim()){chosenDestinationId='';$('svChosen').value='';}};
 $('salesVisitFormReset').onclick=resetSalesVisitForm;$('salesVisitForm').addEventListener('submit',e=>{e.preventDefault();wrap(saveSalesVisit)()});
 $('createSalesOwner').onclick=wrap(createIndependentSalesOwner);
 $('salesVisitMonth').value=todayISO().slice(0,7);resetSalesVisitForm();
 $('editorScope').onchange=e=>{if(!loaded||loadMode!=='edit')return;const next=e.target.value,allowed=AppStorage.validation?.groups||[];if(!allowed.includes(next)||!next.startsWith('sales:')){e.target.value=role;return;}role=next;leadMode='active';$('leadMode').value='active';$('leadOwnerFilter').value=next.slice(6);changeView('leads');renderAll();toast('編集担当者を変更しました：'+displayOwner(next.slice(6)));};$('loadModeSelect').onchange=e=>{if(loaded){e.target.value=loadMode;toast('読込データをクリアしてから利用目的を変更してください。');return;}if(e.target.value==='all'&&!AppAuth.isAuthorized()){e.target.value=loadMode;openAuthLogin('zip');return;}if(e.target.value==='edit')AppAuth.reset();loadMode=e.target.value;renderAll();};$('gateModeSelect').onchange=e=>{if(loaded)return;if(e.target.value==='all'&&!AppAuth.isAuthorized()){e.target.value=loadMode;openAuthLogin('zip');return;}if(e.target.value==='edit')AppAuth.reset();loadMode=e.target.value;renderAll();};$('meetingFreezeBtn').onclick=wrap(freezeMeeting);$('dashboardConfirmBtn').onclick=wrap(saveSnapshot);$('meetingUnfreezeBtn').onclick=unfreezeMeeting;$('saveRequiredSales').onclick=wrap(saveRequiredSales);populateRoles();$('nursingEndMonth').value=todayISO().slice(0,7);$('nursingEndMonth').max=todayISO().slice(0,7);$('nursingDuration').innerHTML=Array.from({length:12},(_,i)=>`<option value="${i+1}" ${i===5?'selected':''}>${i+1}か月</option>`).join('');['nursingFacility','nursingEndMonth','nursingDuration'].forEach(id=>$(id).onchange=renderNursing);$('admissionsFacility').onchange=()=>renderTable('admissions');$('addAdmissionBtn').onclick=()=>openModal('admissions');$('meetingDate').value=weekTue();$('snapshotDate').value=$('meetingDate').value;$('targetMonth').value=$('meetingDate').value.slice(0,7);$('nav').addEventListener('click',e=>{let b=e.target.closest('[data-view]');if(b)changeView(b.dataset.view)});$('meetingDate').addEventListener('change',()=>{if(frozenMeeting){frozenMeeting=null;toast('基準日が変わったため会議承認を解除しました。');}if(!validTue($('meetingDate').value)){toast('基準日は火曜日を指定してください。');$('meetingDate').value=weekTue($('meetingDate').value||todayISO())}$('snapshotDate').value=$('meetingDate').value;renderAll()});$('prevTuesday').onclick=()=>{frozenMeeting=null;$('meetingDate').value=days($('meetingDate').value,-7);$('snapshotDate').value=$('meetingDate').value;renderAll()};$('nextTuesday').onclick=()=>{frozenMeeting=null;$('meetingDate').value=days($('meetingDate').value,7);$('snapshotDate').value=$('meetingDate').value;renderAll()};$('dashboardFacility').onchange=()=>{if(frozenMeeting){frozenMeeting=null;toast('表示事業所を変更したため承認を解除しました。');}renderAll()};['roomsFacility','exitsFacility'].forEach(id=>$(id).onchange=()=>renderTable(id.slice(0,-8)));$('leadOwnerFilter').oninput=()=>{renderTable('leads');renderTable('visits')};$('addRoomBtn').onclick=()=>openModal('rooms');$('addExitBtn').onclick=()=>openModal('exits');$('addLeadBtn').onclick=()=>openModal('leads');$('leadMode').onchange=()=>{leadMode=$('leadMode').value;renderTable('leads')};$('modalClose').onclick=closeModal;$('modalCancel').onclick=closeModal;$('modalOverlay').onclick=e=>{if(e.target===$('modalOverlay'))closeModal()};$('editForm').addEventListener('submit',e=>{e.preventDefault();wrap(commitModal)()});$('saveComment').onclick=wrap(saveNote);$('targetMonth').onchange=renderSettings;$('snapshotDate').onchange=renderSettings;$('saveTarget').onclick=wrap(saveTarget);$('saveSnapshot').onclick=wrap(saveSnapshot);$('connectBtn').onclick=()=>requestDataPicker('zip');$('gateImportBtn').onclick=()=>requestDataPicker('zip');$('clearBtn').onclick=clearLoadedData;$('dataClear').onclick=clearLoadedData;$('folderReadOnly').onclick=()=>requestDataPicker('folder');$('folderReadOnlyInput').addEventListener('change',e=>{if(e.target.files.length)wrap(importFolderReadOnly)(e.target.files);e.target.value=''});$('saveBtn').onclick=wrap(save);$('dataSave').onclick=wrap(save);$('importZipButton').onclick=()=>requestDataPicker('zip');$('importZipInput').addEventListener('change',e=>{if(e.target.files.length)wrap(importPackages)(e.target.files);e.target.value=''});$('gatePasswordChange').onclick=openPasswordChange;$('dataPasswordChange').onclick=openPasswordChange;
 $('authLoginForm').addEventListener('submit',submitAuthLogin);$('authClose').onclick=closeAuthLogin;$('authCancel').onclick=closeAuthLogin;
 $('authSelectZip').onclick=()=>{$('authOverlay').hidden=true;requestDataPicker('zip');};
 $('passwordChangeForm').addEventListener('submit',submitPasswordChange);
 $('passwordChangeClose').onclick=closePasswordChange;$('passwordChangeCancel').onclick=closePasswordChange;$('passwordChangeFinish').onclick=closePasswordChange;
 document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(!$('passwordChangeOverlay').hidden)closePasswordChange();else if(!$('authOverlay').hidden)closeAuthLogin();}});
 window.addEventListener('beforeunload',e=>{if(dirty.size||masterDirty){e.preventDefault();e.returnValue=''}});setBanner('【データ未読込】共有フォルダから最新版ZIPを選んでください。未読込では編集・集計・保存を実行できません。','warning');renderAll()}
document.addEventListener('DOMContentLoaded',init);
return {get state(){return state},get dirty(){return dirty},get loaded(){return loaded},clearLoadedData,renderAll,openModal,currStats,commitDeparture:confirmDeparture};})();
