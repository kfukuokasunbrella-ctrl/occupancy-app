/* v1.11: shared-domain rules. No server, no background processing. */
window.AppDomain=(()=>{
const BRANCH={
'倉敷酒津（A館）':'KSA','倉敷酒津（B館）':'KSB','倉敷酒津（新館）':'KSN',
'倉敷中洲（A館）':'KNA','倉敷中洲（B館）':'KNB','総社':'SOJ','吉備中山':'KIB','白石':'SHI','青江':'AOE','原尾島':'HAR','倉富':'KRT','番町':'BAN','御津':'MIT','倉敷水江':'KMZ','三門':'MKD','倉敷中庄':'KNS','操南':'SON'};
const BRANCH_TO_FACILITY={KSA:'SK',KSB:'SK',KSN:'SK',KNA:'NS',KNB:'NS',SOJ:'SJ',KIB:'KN',SHI:'SI',AOE:'AO',HAR:'HO',KRT:'KT',BAN:'BC',MIT:'MT',KMZ:'MZ',MKD:'MK',KNS:'NZ',SON:'SN'};
const DATE=/^\d{4}-\d{2}-\d{2}$/;
const canDate=d=>DATE.test(d||'')&&!Number.isNaN(new Date(d+'T12:00:00').getTime())&&new Date(d+'T12:00:00').toISOString().slice(0,10)===d;
function upgradeState(s){
 s.visits??=[];s.admissions??=[];s.rooms??=[];s.exits??=[];s.leads??=[];s.salesEvents??=[];s.staff??=[];s.salesVisits??=[];
 for(const r of s.rooms){let b=BRANCH[r.siteName]||r.branchId;if(!b)continue;r.branchId=b;r.legacyRoomId ||= (r.roomId&&r.roomId!==b+':'+r.roomNumber?r.roomId:'');r.roomId=b+':'+r.roomNumber;if(r.status==='退去予定')r.status='退居予定'}
 for(const x of s.exits){x.branchId ||= BRANCH[x.siteName]||'';x.roomId??='';x.formerMoveInDate??='';x.formerCareLevel??='';x.autoProcessedAt??=''}
 for(const l of s.leads){l.externalFolderUrl??='';l.applicationSubmitted??='';l.internalApplicationDate??='';l.closedDate??='';l.ownerName??='';l.currentVisitId??='';l.intakeResult??='';l.approvalResult??='';migrateLead(l);if(l.roomId){let match=s.rooms.find(r=>r.legacyRoomId===l.roomId);if(match)l.roomId=match.roomId;}}
 for(const v of s.visits){v.outcome ||= '予定';v.performedDate??='';v.note??='';v.createdAt??='';v.rescheduledFromVisitId??=''}
 // Old ZIPs do not include staff.csv. Preserve owner IDs and avoid guessing Japanese names.
 const ids=new Set([...s.staff.map(p=>p.ownerId),...s.leads.map(l=>l.ownerId||'TEAM'),...s.visits.map(v=>v.ownerId||'TEAM'),...s.salesEvents.map(e=>e.ownerId||'TEAM')]);
 for(const id of ids)if(!s.staff.some(p=>p.ownerId===id))s.staff.push({ownerId:id,ownerName:s.leads.find(l=>l.ownerId===id&&l.ownerName)?.ownerName||id,active:'1'});
 for(const l of s.leads){const st=s.staff.find(p=>p.ownerId===l.ownerId);if(!l.ownerName)l.ownerName=st?.ownerName||l.ownerId||'TEAM';
  if(l.currentVisitId&&!s.visits.some(v=>v.visitId===l.currentVisitId))l.currentVisitId='';
  if(!l.currentVisitId){const matches=s.visits.filter(v=>v.leadId===l.leadId&&v.outcome!=='延期'&&v.outcome!=='中止');
   const byDate=matches.find(v=>v.scheduledDate===l.visitDate);l.currentVisitId=(byDate||matches.at(-1))?.visitId||'';}
 }
 return s;
}
// Legacy closure notes are migrated exactly once, without discarding other notes.
function migrateLead(l){
 l.referralCompanyName??='';l.isDeleted??='';l.deletedAt??='';l.note??='';
 // Preserve old closure records without guessing customer/company responsibility.
 if(!l.closureStatus)l.closureStatus=String(l.isClosed||'')==='1'?'旧終了（区分未設定）':'進行中';
 l.closedStage??='';
 if(l.closureStatus==='進行中'){l.closedStage='';l.closedDate='';}
 delete l.isClosed;
 const previous=String(l.closedReason??'').trim();
 if(previous){const label='旧終了理由：'+previous;
  if(!String(l.note).includes(label))l.note=String(l.note).trim()?(String(l.note).trim()+'\n'+label):label;}
 delete l.closedReason;
 return l;
}
function currentVisit(state,lead){return state.visits.find(v=>v.visitId===lead.currentVisitId&&v.leadId===lead.leadId)||state.visits.filter(v=>v.leadId===lead.leadId&&!['延期','中止'].includes(v.outcome)).at(-1)||null;}
function planVisit(state,lead,newDate,mode,idFactory,now){
 if(!newDate)return{updates:[],additions:[],primaryId:lead.currentVisitId||''};
 if(!canDate(newDate))throw Error('見学予定日が正しくありません。');
 const current=currentVisit(state,lead);
 if(current&&current.scheduledDate===newDate)return{updates:[],additions:[],primaryId:current.visitId};
 const updates=[],additions=[];
 if(current&&current.outcome==='予定'&&current.scheduledDate!==newDate){
  if(!['correct','postpone'].includes(mode))throw Error('日付変更時は「入力訂正」または「延期」を選択してください。');
  if(mode==='correct'){updates.push({...current,scheduledDate:newDate,updatedAt:now});return{updates,additions,primaryId:current.visitId};}
  updates.push({...current,outcome:'延期',performedDate:'',updatedAt:now});
 }else if(current&&current.scheduledDate!==newDate){
  if(mode!=='new')throw Error('見学済・中止済みの記録は訂正・延期できません。「別の見学を追加」を選んでください。');
 }
 if(state.visits.some(v=>v.leadId===lead.leadId&&v.scheduledDate===newDate&&v.outcome==='予定'))throw Error('同一案件・同一日付の見学予定が既にあります。');
 const id=idFactory();additions.push({visitId:id,leadId:lead.leadId,ownerId:lead.ownerId,facilityId:lead.facilityId,scheduledDate:newDate,performedDate:'',outcome:'予定',note:'',updatedAt:now,createdAt:now,rescheduledFromVisitId:mode==='postpone'&&current?current.visitId:''});
 return{updates,additions,primaryId:id};
}
const isDeletedLead=l=>String(l?.isDeleted||'')==='1';
function visibleVisits(visits,leads){let deleted=new Set(leads.filter(isDeletedLead).map(l=>l.leadId));return visits.filter(v=>!deleted.has(v.leadId))}
const dueRooms=(state,asOf)=>state.rooms.filter(r=>['退居予定','退去予定'].includes(r.status)&&canDate(r.plannedDate)&&r.plannedDate<=asOf);
function exitIdFor(r,date){const branch=BRANCH[r.siteName]||r.branchId;if(!branch)throw Error('拠点IDを特定できません：'+r.siteName);if(!canDate(date))throw Error('実際の退居日が不正です。');const digits=String(r.roomNumber||'').match(/\d+/g);if(!digits)throw Error('居室番号の数字部分を抽出できません：'+r.roomNumber);return `${branch}-${date.replaceAll('-','')}-R${digits.join('')}`}
function makeDeparture(state,roomId,actualDate,asOf){let room=state.rooms.find(r=>r.roomId===roomId);if(!room)throw Error('居室が見つかりません。');if(!['退居予定','退去予定'].includes(room.status))throw Error('退居予定以外の居室は確定できません。');if(!canDate(room.plannedDate)||room.plannedDate>asOf)throw Error('退居予定日は到来していません。');if(!canDate(actualDate)||actualDate>asOf)throw Error('退居実績日は当日以前の有効な日付にしてください。');if(!room.residentName?.trim())throw Error('入居者氏名が空欄のため、履歴生成を停止しました。');const id=exitIdFor(room,actualDate);if(state.exits.some(x=>x.exitId===id))throw Error('履歴IDが重複します：'+id+'。同日・同番号での重複を確認してください。');
 const newExit={exitId:id,facilityId:room.facilityId,siteName:room.siteName,roomNumber:room.roomNumber,residentName:room.residentName,exitDate:actualDate,restorationStatus:'未点検',readyDate:'',workNote:'',updatedAt:new Date().toISOString(),branchId:BRANCH[room.siteName]||room.branchId,roomId:room.roomId,formerMoveInDate:room.moveInDate||'',formerCareLevel:room.careLevel||'',autoProcessedAt:new Date().toISOString()};
 const newRoom={...room,residentName:'',status:'空室',moveInDate:'',plannedDate:'',careLevel:'',updatedAt:new Date().toISOString()};
 return {room:newRoom,exit:newExit};
}
function commitDeparture(state,roomId,actualDate,asOf){const action=makeDeparture(state,roomId,actualDate,asOf);const idx=state.rooms.findIndex(r=>r.roomId===roomId);state.rooms[idx]=action.room;state.exits.push(action.exit);return action;}
// Visit source of truth: visit.csv. One visitId = one scheduled occurrence.
// For an as-of period, an execution dated after its end is NOT counted as completed.
function visitStats(visits,start,end,facility='all'){
 const seen=new Set(),result={planned:0,done:0,pending:0,postponed:0,cancelled:0,rate:null};
 for(const v of visits){
  if(!v.visitId||seen.has(v.visitId)||!canDate(v.scheduledDate)||v.scheduledDate<start||v.scheduledDate>end)continue;
  if(facility!=='all'&&v.facilityId!==facility)continue;
  seen.add(v.visitId);result.planned++;
  if(v.outcome==='延期')result.postponed++;
  else if(v.outcome==='中止')result.cancelled++;
  else if(v.outcome==='実施'&&canDate(v.performedDate)&&v.performedDate<=end)result.done++;
  else result.pending++;
 }
 result.rate=result.planned?result.done/result.planned:null;
 return result;
}
// Visit-specific fields are optional in legacy weekly snapshots. An empty string is
// NOT a confirmed zero. A new v1.11e snapshot records every field explicitly.
const VISIT_SNAPSHOT_FIELDS=['visitPlanned','visitDone','visitPending','visitPostponed','visitCancelled'];
function hasVisitSnapshot(s){return !!s&&VISIT_SNAPSHOT_FIELDS.every(k=>s[k]!==''&&s[k]!==null&&s[k]!==undefined&&Number.isInteger(Number(s[k]))&&Number(s[k])>=0)&&VISIT_SNAPSHOT_FIELDS.slice(1).reduce((a,k)=>a+Number(s[k]),0)===Number(s.visitPlanned)}
function visitFromSnapshots(snapshots,date,facility='all',allFacilities=[]){
 const records=facility==='all'?allFacilities.map(f=>snapshots.find(s=>s.meetingDate===date&&s.facilityId===f.facilityId)): [snapshots.find(s=>s.meetingDate===date&&s.facilityId===facility)];
 if(!records.length||!records.every(hasVisitSnapshot))return null;
 const sum={planned:0,done:0,pending:0,postponed:0,cancelled:0,rate:null};
 for(const r of records){for(const [source,key] of [['visitPlanned','planned'],['visitDone','done'],['visitPending','pending'],['visitPostponed','postponed'],['visitCancelled','cancelled']])sum[key]+=Number(r[source]);}
 sum.rate=sum.planned?sum.done/sum.planned:null;
 return sum;
}
function validateVisit(v,all){if(!v.leadId)throw Error('見学に紐づける営業案件が必要です。');if(!canDate(v.scheduledDate))throw Error('見学予定日を指定してください。');if(!['予定','実施','中止','延期'].includes(v.outcome))throw Error('見学結果の選択が不正です。');if(v.outcome==='実施'&&!canDate(v.performedDate))throw Error('見学実施日は必須です。');if(v.performedDate&&!canDate(v.performedDate))throw Error('見学実施日が不正です。');if(!all.leads.some(x=>x.leadId===v.leadId))throw Error('営業案件IDが見つかりません。');}
return {currentVisit,planVisit,BRANCH,BRANCH_TO_FACILITY,canDate,upgradeState,migrateLead,isDeletedLead,visibleVisits,dueRooms,exitIdFor,makeDeparture,commitDeparture,visitStats,visitFromSnapshots,hasVisitSnapshot,validateVisit};
})();
