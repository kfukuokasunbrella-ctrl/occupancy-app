/* ver1.16: independent sales-owner ZIPs, separate sales visits and stable owner IDs. */
window.AppStorage=(()=>{
const TYPE_KEY={admission:'admissions',room:'rooms',exit:'exits',lead:'leads',visit:'visits',staff:'staff',sales_visit:'salesVisits',sales_event:'salesEvents',target:'targets',weekly_snapshot:'snapshots',meeting_note:'meetingNotes',sales_owner_register:'salesOwnerRegister',confirmation_audit:'confirmationAudit'};
const FAC_TYPES=['room','exit','admission'],SALES_TYPES=['lead','visit','sales_event','staff','sales_visit'],HQ_TYPES=['target','weekly_snapshot','meeting_note','sales_owner_register','confirmation_audit'];
const REQUIRED={facility:['room','exit'],sales:['lead','visit','sales_event'],central:['target','weekly_snapshot','meeting_note']};
let source='未読込',available=new Set(),loadedZipNames=[],lastImportSize=0,groupKeys=new Set(),loadedFiles=[],validation=null,packageGroups=new Map(),originalCsv=new Map();
function pathFor(type,scope=''){if(FAC_TYPES.includes(type))return `facilities/${scope}/${type}.csv`;if(SALES_TYPES.includes(type))return `sales/${scope}/${type}.csv`;return `central/${type}.csv`}
function detect(input){let path=String(input).replace(/\\/g,'/').replace(/^(?:.*?\/)?data\//,'');let m=path.match(/^facilities\/([A-Z]{2})\/(room|exit|admission)\.csv$/);if(m)return{type:m[2],scope:m[1],path,group:'facility:'+m[1]};m=path.match(/^sales\/([A-Za-z0-9_-]+)\/(lead|visit|sales_event|staff|sales_visit)\.csv$/);if(m)return{type:m[2],scope:m[1],path,group:'sales:'+m[1]};m=path.match(/^central\/(target|weekly_snapshot|meeting_note|sales_owner_register|confirmation_audit)\.csv$/);if(m)return{type:m[1],scope:'',path,group:'central'};return null}
function schema(type){return APP_SEED.fields[type]}
const LEGACY_REQUIRED={sales_visit:['salesVisitId','ownerId','visitDate','destinationName','activity','result'],admission:['admissionId','facilityId','roomId','moveInDate'],room:['roomId','facilityId','siteName','roomNumber','status'],exit:['exitId','facilityId','siteName','roomNumber','exitDate'],lead:['leadId','ownerId','facilityId','stage'],staff:['ownerId','ownerName'],visit:['visitId','leadId','ownerId','scheduledDate'],sales_event:['eventId','leadId','ownerId'],target:['month'],weekly_snapshot:['meetingDate','facilityId'],meeting_note:['meetingDate'],sales_owner_register:['ownerId','active'],confirmation_audit:['meetingDate','confirmedAt','event','reason','previousSummary','newSummary','sourceSignature']};
function ensureCSV(text,type){const clean=String(text).replace(/^\uFEFF/,'');const header=(clean.split(/\r?\n/,1)[0]||'').split(',');for(const col of LEGACY_REQUIRED[type])if(!header.includes(col))throw Error(`${type} CSVに必要列 ${col} がありません。`);let lines=CsvTools.parse(text);return lines.map(row=>{if(type==='lead')AppDomain.migrateLead(row);return Object.fromEntries(schema(type).map(col=>[col,row[col]??'']))})}
function cleanPath(path){let p=String(path).replace(/\\/g,'/');let ix=p.indexOf('data/');return ix>=0?p.slice(ix+5):p}
function summaryRequired(state){let reg=state.salesOwnerRegister||[],valid=reg.filter(x=>x.active==='1').map(x=>x.ownerId).filter(Boolean);let baseline=APP_SEED.requiredSalesOwnerIds||['TEAM'];return [...new Set(valid.length?valid:baseline)].sort()}
function validatePaths(paths,mode,state){let present=new Set(paths),groups=new Set([...present].map(p=>detect(p).group)),errors=[],warnings=[];for(let group of groups){let [kind,scope='']=group.split(':');for(let type of REQUIRED[kind])if(!present.has(pathFor(type,scope)))errors.push(`${group}：${type}.csv がありません`);if(kind==='facility'&&!APP_SEED.facilities.some(x=>x.facilityId===scope))errors.push(`未登録の事業所ID：${scope}`)}
for(let f of APP_SEED.facilities)if(groups.has('facility:'+f.facilityId)&&!state.rooms.some(r=>r.facilityId===f.facilityId))errors.push(`${f.name}（${f.facilityId}）の居室マスタが0件です。読込済みとして扱えません。`);
const facilityIds=new Set(APP_SEED.facilities.map(f=>f.facilityId));
for(let row of [...state.leads,...state.visits,...state.salesEvents])if(row.facilityId&&!facilityIds.has(row.facilityId))errors.push('未登録の事業所IDが営業データに存在します：'+row.facilityId);
const knownLeads=new Set(state.leads.map(l=>l.leadId));
for(let row of state.visits)if(row.leadId&&!knownLeads.has(row.leadId)){const message=`見学ID ${row.visitId} に紐づく営業案件がありません。`;if(mode==='all')errors.push(message);else warnings.push(message)}
const expectedSales=summaryRequired(state),missingFacilities=APP_SEED.facilities.filter(f=>!groups.has('facility:'+f.facilityId)),missingSales=expectedSales.filter(id=>!groups.has('sales:'+id)),missingCentral=!groups.has('central');
if(mode==='edit'&&groups.size!==1)errors.push('担当編集モードでは事業所または本部ZIPは単独で、営業まとめZIPは営業担当区分のみを読み込んでください。');
if(mode==='all'){if(missingFacilities.length)errors.push('事業所ZIP不足：'+missingFacilities.map(x=>x.name+'（'+x.facilityId+'）').join('、'));if(missingSales.length)errors.push('営業ZIP不足：'+missingSales.join('、'));if(missingCentral)errors.push('本部ZIP不足');}
if(mode==='all'&&!state.salesOwnerRegister.length)warnings.push('本部ZIPに必要営業担当IDの登録がないため、ver1.16の既定設定（'+expectedSales.join('、')+'）で確認しています。本部担当者は担当ID一覧を保存してください。');

const otherSales=[...groups].filter(k=>k.startsWith('sales:')&&!expectedSales.includes(k.slice(6))).map(k=>k.slice(6));if(otherSales.length)warnings.push('必要営業担当ID一覧に未登録の営業ZIP：'+otherSales.join('、'));
return {mode,groups:[...groups].sort(),expectedSales,missingFacilities:missingFacilities.map(f=>f.facilityId),missingSales,missingCentral,errors,warnings,complete:!errors.length&&mode==='all',facilities:APP_SEED.facilities.map(f=>({id:f.facilityId,name:f.name,loaded:groups.has('facility:'+f.facilityId)}))}}
function buildState(files,mode='edit'){if(mode==='all'&&!window.AppAuth?.isAuthorized())throw Error('全社データを集計する前にパスワード認証が必要です。');let state={facilities:structuredClone(APP_SEED.facilities),rooms:[],admissions:[],exits:[],leads:[],visits:[],staff:[],salesEvents:[],targets:[],snapshots:[],meetingNotes:[],salesOwnerRegister:[],confirmationAudit:[],salesVisits:[]},seen=new Set(),counts=Object.fromEntries(Object.keys(TYPE_KEY).map(k=>[k,0]));for(let [path,text] of Object.entries(files)){let info=detect(path);if(!info)continue;if(seen.has(info.path))throw Error('重複CSV：'+info.path);const records=ensureCSV(text,info.type);for(let r of records){if(FAC_TYPES.includes(info.type)&&r.facilityId!==info.scope)throw Error(`${path} に別事業所の情報が混在しています。`);if(SALES_TYPES.includes(info.type)&&(r.ownerId||'TEAM')!==info.scope)throw Error(`${path} に別営業担当の情報が混在しています。`)}state[TYPE_KEY[info.type]].push(...records);seen.add(info.path);counts[info.type]++}if(!seen.size)throw Error('対象CSVが見つかりません。アプリ出力ZIPを指定してください。');
AppDomain.upgradeState(state);for(let [arr,key] of [['rooms','roomId'],['salesVisits','salesVisitId'],['visits','visitId'],['leads','leadId'],['exits','exitId']]){let ids=new Set();for(let r of state[arr]){if(!r[key])throw Error(`${arr} の ${key} が空欄です。`);if(ids.has(r[key]))throw Error(`${arr} のIDが重複しています：${r[key]}`);ids.add(r[key])}}
let check=validatePaths(seen,mode,state);if(check.errors.length)throw Error(check.errors.join('\n'));return{state,recCount:seen.size,counts,paths:seen,check,haveRooms:check.facilities.filter(x=>x.loaded).length}}
function commitImported(result,names,infos,summary,groupMap=new Map(),csvMap={}){source=summary;available=result.paths;loadedZipNames=names;loadedFiles=infos;lastImportSize=names.length;groupKeys=new Set(result.check.groups);validation=result.check;packageGroups=groupMap;originalCsv=new Map(Object.entries(csvMap));return result}
async function importPackages(files,mode='edit'){if(mode==='all'&&!window.AppAuth?.isAuthorized())throw Error('全社データの読込にはパスワード認証が必要です。');const selected=Array.from(files||[]);if(!selected.length)throw Error('ZIPファイルを指定してください。');if(!['edit','all'].includes(mode))throw Error('読込モードが不正です。');if(mode==='edit'&&selected.length!==1)throw Error('担当データ編集モードではZIPを1個だけ選択してください。担当者別ZIPを選択してください。');let collected={},provenance={},seenGroup=new Map(),zipDetails=[],nextPackageGroups=new Map();
for(let file of selected){if(!/\.zip$/i.test(file.name))throw Error('ZIPファイルのみ指定してください：'+file.name);let entries=await CsvTools.unpack(file),paths=[],manifest=null;
if(entries['manifest.json']){try{manifest=JSON.parse(entries['manifest.json']);if(manifest.files&&!Array.isArray(manifest.files))throw Error('files配列が不正');}catch(e){throw Error(`${file.name} のmanifest.jsonが不正です：${e.message}`)}}
for(let [path,text] of Object.entries(entries)){let info=detect(cleanPath(path));if(!info)continue;if(Object.hasOwn(collected,info.path))throw Error(`重複CSV：同じCSVが複数のZIPに含まれています：${info.path}\n${provenance[info.path]} と ${file.name}`);collected[info.path]=text;provenance[info.path]=file.name;paths.push(info.path)}
if(!paths.length)throw Error(`${file.name} に業務CSVがありません。`);
let groups=[...new Set(paths.map(p=>detect(p).group))];
// Multiple groups in one ZIP are acceptable ONLY for sales owners. Integrated ZIPs
// (facility + sales + central) are no longer a supported operational format.
if(groups.length>1&&!groups.every(key=>key.startsWith('sales:')))
 throw Error(`全社統合ZIP・異なる管理区分を混在させたZIPは通常読込できません：${file.name}\n含まれる区分：${groups.join('、')}\n事業所別ZIP・営業担当ZIP（営業まとめZIP可）・本部ZIPを選択してください。`);
for(let key of groups){if(seenGroup.has(key))throw Error(`同じ担当区分のZIPが重複しています：${key}\n${seenGroup.get(key)} と ${file.name}\n「最新データ」フォルダを整理してください。`);seenGroup.set(key,file.name);nextPackageGroups.set(key,{name:file.name,groups:groups.slice()})}
if(manifest?.files){let listed=new Set(manifest.files.map(cleanPath).filter(p=>detect(p)));for(let p of paths)if(!listed.has(p))throw Error(`${file.name} のmanifestに記載されていないCSV：${p}`)}
zipDetails.push({name:file.name,groups,modified:file.lastModified||null,createdAt:manifest?.createdAt||'',appVersion:manifest?.appVersion||'旧形式',count:paths.length,kind:groups.length>1?'営業まとめ':'担当別'});
}
if(mode==='edit'&&selected.some(f=>zipDetails.find(d=>d.name===f.name)?.groups.length>1))throw Error('ver1.16の担当編集では営業まとめZIPを直接編集できません。配布済みの担当者別ZIPへ移行してください。');
const result=buildState(collected,mode);return commitImported(result,selected.map(f=>f.name),zipDetails,`ZIP ${selected.length}個・管理区分 ${result.check.groups.length}件・CSV ${result.recCount}個を読込済み`,nextPackageGroups,collected)}
async function importFolder(files,mode='edit'){if(mode==='all'&&!window.AppAuth?.isAuthorized())throw Error('全社データの読込にはパスワード認証が必要です。');let map={};for(let file of Array.from(files||[])){let info=detect(cleanPath(file.webkitRelativePath||file.name));if(info){if(Object.hasOwn(map,info.path))throw Error('重複CSV：'+info.path);map[info.path]=await file.text()}}const res=buildState(map,mode);return commitImported(res,[],[],`フォルダ読込・CSV ${res.recCount}個（読取専用）`)}
function timestamp(){let d=new Date(),p=x=>String(x).padStart(2,'0');return `${d.getFullYear()}${p(d.getMonth()+1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`}
function groupFor(type,scope){if(FAC_TYPES.includes(type))return {key:'facility:'+scope,label:scope,types:['room','exit',...(scope==='MZ'||scope==='MK'?['admission']:[])],scope};if(SALES_TYPES.includes(type))return {key:'sales:'+scope,label:'営業_'+scope,types:SALES_TYPES,scope};return{key:'central',label:'本部',types:HQ_TYPES,scope:''}}
function scopeRows(state,type,scope){const list=state[TYPE_KEY[type]]||[];if(FAC_TYPES.includes(type))return list.filter(x=>x.facilityId===scope);if(SALES_TYPES.includes(type))return list.filter(x=>(x.ownerId||'TEAM')===scope);return list}
function csvFor(state,path){let info=detect(path);if(!info)throw Error('不正なCSVパス：'+path);return CsvTools.stringify(scopeRows(state,info.type,info.scope),schema(info.type))}
function createPayload(state,paths,mode='更新',meta={},unchangedPaths=new Set()){let stamp=timestamp(),entries={};for(let path of [...new Set(paths)]){let info=detect(path);if(!info)throw Error('不正なCSVパス：'+path);let csv=unchangedPaths.has(path)&&originalCsv.has(path)?originalCsv.get(path):csvFor(state,path);entries['data/'+path]=csv;entries['data/history/'+stamp+'_'+info.type+(info.scope?'_'+info.scope:'')+'.csv']=csv}entries['manifest.json']=JSON.stringify({appVersion:'1.17b',mode,createdAt:new Date().toISOString(),files:[...new Set(paths)].map(p=>'data/'+p),manualCopyRequired:true,...meta},null,2)+'\n';return{blob:CsvTools.pack(entries),stamp}}
function exportEdits(state,dirty,mode='edit'){
 if(source==='未読込')throw Error('データ未読込です。');
 if(!dirty.size)throw Error('未保存の変更がありません。');
 let changed=new Map();
 for(let d of dirty){
  let [type,scope='']=d.split(':');if(!TYPE_KEY[type])throw Error('不明な保存対象：'+d);
  let group=groupFor(type,scope);
  if(!groupKeys.has(group.key))throw Error('未読込の担当区分をZIP出力できません：'+group.key);
  changed.set(group.key,group);
 }
 if(mode==='all'&&([...changed.keys()].some(k=>k!=='central')||!dirty.has('weekly_snapshot')))
  throw Error('全社閲覧モードでは会議確定後の本部ZIPのみ保存できます。');
 if(mode==='edit'){
  let selectedSources=new Set([...changed.keys()].map(key=>packageGroups.get(key)?.name||key));
  if(selectedSources.size>1)throw Error('複数の独立したZIPへの変更が残っています。別々のZIPを同時に出力できません。');
 }
 // v1.16 always emits one ZIP per owner; never reproduce legacy grouped-sales ZIPs.
 if(changed.size!==1)throw Error('複数管理区分の変更は同時出力できません。担当者を1名ずつ保存してください。');
 const allGroups=new Map(changed);
 let paths=[],unchangedPaths=new Set();
 for(let g of allGroups.values())for(let type of g.types){
  const path=pathFor(type,g.scope);
  if(!available.has(path)&&!['admission','staff','sales_visit','sales_owner_register','confirmation_audit'].includes(type))
   throw Error(`${path} が未読込です。空CSVによる上書きを防止しました。`);
  paths.push(path);
  if(!changed.has(g.key)&&originalCsv.has(path))unchangedPaths.add(path);
 }
 const group=[...allGroups.values()][0];
 const ownerName=group.key.startsWith('sales:')?(state.staff.find(x=>x.ownerId===group.scope)?.ownerName||state.leads.find(x=>x.ownerId===group.scope)?.ownerName||group.scope):'';
 const safeName=String(ownerName).replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').trim()||group.scope;
 const label=group.key.startsWith('sales:')?'営業_'+safeName:group.label;
 const p=createPayload(state,paths,'担当別更新',{groupKeys:[group.key],ownerId:group.key.startsWith('sales:')?group.scope:undefined,ownerName:group.key.startsWith('sales:')?ownerName:undefined},unchangedPaths);
 return{name:`${p.stamp}_入居率管理_${label}_ver1.17b.zip`,file:p.blob,groups:[group.key],paths};
}
function createSalesGroup(id){
 if(source==='未読込'||!groupKeys.has('sales:TEAM')&&![...groupKeys].some(k=>k.startsWith('sales:')))throw Error('新規営業担当の作成には元の営業ZIPを読み込んでください。');
 if(!/^[A-Za-z0-9_-]+$/.test(id))throw Error('新営業担当IDが不正です。');
 let key='sales:'+id;if(groupKeys.has(key))throw Error('営業担当IDが既に存在します：'+id);
 groupKeys.add(key);packageGroups.set(key,{name:'新規営業担当:'+id,groups:[key]});for(let type of SALES_TYPES)available.add(pathFor(type,id));return key;
}
function reset(){source='未読込';available=new Set();loadedZipNames=[];lastImportSize=0;groupKeys=new Set();loadedFiles=[];validation=null;packageGroups=new Map();originalCsv=new Map()}
return{reset,importPackages,importFolder,exportEdits,buildState,detect,pathFor,createSalesGroup,summaryRequired,validateCurrent:(state,mode)=>validatePaths(available,mode,state),hasVisitSource:()=>[...available].some(p=>/^sales\/[^/]+\/visit\.csv$/.test(p)),hasFile:(type,scope)=>available.has(pathFor(type,scope)),hasGroup:(key)=>groupKeys.has(key),get loadedZipNames(){return loadedZipNames.slice()},get loadedFiles(){return structuredClone(loadedFiles)},get validation(){return validation?structuredClone(validation):null},get lastImportSize(){return lastImportSize},sourceMode:()=>source};
})();
