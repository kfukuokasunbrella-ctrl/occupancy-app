/* ver1.12: Monthly nursing-home admissions and departures. All rates are OBSERVED/REFERENCE, not audited historical rates. */
window.Nursing112=(()=>{
const nursingSites=['MZ','MK'];
const isDate=s=>/^\d{4}-\d{2}-\d{2}$/.test(s||'')&&!Number.isNaN(Date.parse(s+'T12:00:00'));
const today=()=>{const d=new Date(),p=n=>String(n).padStart(2,'0');return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`;};
function span(end,n){let [y,m]=end.split('-').map(Number);if(!y||m<1||m>12||n<1||n>12)throw Error('集計期間が不正です。');let arr=[];for(let k=n-1;k>=0;k--){let d=new Date(y,m-1-k,1,12);arr.push(`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`)}return arr}
function records(state,facility){const ids=facility==='all'?nursingSites:[facility];if(ids.some(x=>!nursingSites.includes(x)))throw Error('集計対象事業所が不正です。');const rooms=(state.rooms||[]).filter(r=>ids.includes(r.facilityId));const exits=(state.exits||[]).filter(r=>ids.includes(r.facilityId));const admissions=(state.admissions||[]).filter(r=>ids.includes(r.facilityId));
 const ins=new Map(),outs=new Map(),add=(key,date,room,source,quality)=>{if(!isDate(date)||date>today())return;const id=room?`${key}|${room}|${date}`:`${key}|${source}|${date}`;if(!ins.has(id))ins.set(id,{date,roomId:room,source,quality});};
 // Historical admissions documented in the current room master (not all historical occupants).
 for(const r of rooms)if(['入居中','退居予定'].includes(r.status)&&isDate(r.moveInDate))add(r.facilityId,r.moveInDate,r.roomId,'room','current');
 // Departed person admission dates may exist from newer verified exit records.
 for(const e of exits){if(isDate(e.exitDate)&&e.exitDate<=today()){const id=e.exitId||`${e.facilityId}|${e.roomId}|${e.exitDate}`;outs.set(id,{date:e.exitDate});}if(isDate(e.formerMoveInDate))add(e.facilityId,e.formerMoveInDate,e.roomId||'',e.exitId||'exit','exit');}
 for(const a of admissions)if(isDate(a.moveInDate))add(a.facilityId,a.moveInDate,a.roomId||'',a.admissionId||'admission','ledger');
 const missingDates=rooms.filter(r=>['入居中','退居予定'].includes(r.status)&&!isDate(r.moveInDate)).length;
 return{ins:[...ins.values()],outs:[...outs.values()],rooms,missingDates};
}
function summary(state,facility,endMonth,n){let src=records(state,facility),months=span(endMonth,n),capacity=src.rooms.length;
 const series=months.map(month=>{let inCount=src.ins.filter(x=>x.date.slice(0,7)===month).length,outCount=src.outs.filter(x=>x.date.slice(0,7)===month).length;return{month,inCount,outCount,capacity,inRate:capacity?100*inCount/capacity:0,outRate:capacity?100*outCount/capacity:0}});
 const totalIn=series.reduce((a,m)=>a+m.inCount,0),totalOut=series.reduce((a,m)=>a+m.outCount,0);
 return{months:series,totalIn,totalOut,capacity,occupied:src.rooms.filter(r=>['入居中','退居予定'].includes(r.status)).length,missingDates:src.missingDates,facilities:facility,monthCount:n};}
function kpiHTML(data){const k=[['入居実績（期間計）',data.totalIn+'件'],['退居実績（期間計）',data.totalOut+'件'],['差引（入居−退居）',(data.totalIn-data.totalOut>0?'+':'')+(data.totalIn-data.totalOut)+'件'],['現在の稼働室数／登録室数',data.occupied+' / '+data.capacity+'室']];return k.map(([title,value])=>`<div class="nursing-kpi"><div>${title}</div><strong>${value}</strong></div>`).join('')}
const fmt=n=>Number(n.toFixed(1));
function chartSVG(summary){const rows=summary.months,n=rows.length,w=Math.max(720,n*78+130),h=348,left=62,right=65,top=33,bottom=58,areaW=w-left-right,areaH=h-top-bottom;
 const maxCount=Math.max(1,...rows.flatMap(r=>[r.inCount,r.outCount]));const maxRate=Math.max(10,Math.ceil(Math.max(...rows.flatMap(r=>[r.inRate,r.outRate]))/5)*5);let xml=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${n}か月間の入居・退居の棒グラフと率の折れ線グラフ"><rect width="${w}" height="${h}" fill="white"/>`;
 const px=i=>left+(i+.5)*areaW/n,pyCount=v=>top+areaH*(1-v/maxCount),pyRate=v=>top+areaH*(1-v/maxRate);
 for(let k=0;k<=4;k++){let y=top+areaH*k/4;xml+=`<line x1="${left}" y1="${fmt(y)}" x2="${w-right}" y2="${fmt(y)}" stroke="#e7eef2"/><text x="${left-11}" y="${fmt(y+4)}" fill="#6b7f8f" font-size="11" text-anchor="end">${fmt(maxCount*(1-k/4))}</text><text x="${w-right+12}" y="${fmt(y+4)}" fill="#6b7f8f" font-size="11">${fmt(maxRate*(1-k/4))}%</text>`}
 xml+=`<text x="${left}" y="17" fill="#596e7c" font-size="11">件数</text><text x="${w-right+14}" y="17" fill="#596e7c" font-size="11">率</text>`;
 const barWidth=Math.min(19,Math.max(10,areaW/n*.18));
 rows.forEach((r,i)=>{const x=px(i),yI=pyCount(r.inCount),yO=pyCount(r.outCount);xml+=`<rect x="${fmt(x-barWidth-2)}" y="${fmt(yI)}" width="${fmt(barWidth)}" height="${fmt(top+areaH-yI)}" fill="#2b9b90"><title>${r.month} 入居 ${r.inCount}件</title></rect><rect x="${fmt(x+2)}" y="${fmt(yO)}" width="${fmt(barWidth)}" height="${fmt(top+areaH-yO)}" fill="#e4a154"><title>${r.month} 退居 ${r.outCount}件</title></rect><text x="${fmt(x)}" y="${h-24}" font-size="11" text-anchor="middle" fill="#526978">${r.month.slice(2)}</text>`});
 for(const [key,color] of [['inRate','#147fb3'],['outRate','#b05f3f']]){const pts=rows.map((r,i)=>[px(i),pyRate(r[key])]);xml+=`<polyline points="${pts.map(([x,y])=>fmt(x)+','+fmt(y)).join(' ')}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`;rows.forEach((r,i)=>{let [x,y]=pts[i];xml+=`<circle cx="${fmt(x)}" cy="${fmt(y)}" r="4.2" fill="white" stroke="${color}" stroke-width="2"><title>${r.month} ${key==='inRate'?'月間新規入居率':'月間退居発生率'} ${r[key].toFixed(1)}%</title></circle>`})}
 return xml+'</svg>';
}
return{span,records,summary,chartSVG,kpiHTML};
})();
