/* CSV / ZIP utility - no external library, UTF-8, ZIP store method */
window.CsvTools=(()=>{
const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{ignoreBOM:true});
function parse(text){text=String(text).replace(/^\uFEFF/,'');let rows=[],row=[],field='',q=false;for(let i=0;i<text.length;i++){let c=text[i];if(q){if(c==='"'&&text[i+1]==='"'){field+='"';i++}else if(c==='"')q=false;else field+=c;}else if(c==='"')q=true;else if(c===','){row.push(field);field=''}else if(c==='\n'){row.push(field.replace(/\r$/,''));field='';if(row.some(x=>x!==''))rows.push(row);row=[]}else if(c==='\r'&&text[i+1]==='\n'){}else field+=c}if(q)throw Error('CSVの引用符が閉じられていません。');if(field!==''||row.length){row.push(field.replace(/\r$/,''));rows.push(row)}let header=rows.shift()||[];return rows.map(r=>Object.fromEntries(header.map((h,i)=>[h,r[i]??''])))}
function stringify(items,headers){function cell(v){let s=String(v??'');return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s}return '\uFEFF'+[headers.map(cell).join(','),...items.map(x=>headers.map(k=>cell(x[k])).join(','))].join('\r\n')+'\r\n'}
let crcTable=Array.from({length:256},(_,n)=>{let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0});
function crc32(bytes){let c=0xffffffff;for(let b of bytes)c=crcTable[(c^b)&255]^(c>>>8);return(c^0xffffffff)>>>0}
function pack(entries){let locals=[],centrals=[],offset=0;for(let [name,text] of Object.entries(entries)){let filename=enc.encode(name),bytes=enc.encode(text),crc=crc32(bytes);let loc=new Uint8Array(30+filename.length+bytes.length),l=new DataView(loc.buffer);l.setUint32(0,0x04034b50,true);l.setUint16(4,20,true);l.setUint16(6,0x0800,true);l.setUint16(8,0,true);l.setUint32(14,crc,true);l.setUint32(18,bytes.length,true);l.setUint32(22,bytes.length,true);l.setUint16(26,filename.length,true);loc.set(filename,30);loc.set(bytes,30+filename.length);locals.push(loc);let cen=new Uint8Array(46+filename.length),c=new DataView(cen.buffer);c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0x0800,true);c.setUint16(10,0,true);c.setUint32(16,crc,true);c.setUint32(20,bytes.length,true);c.setUint32(24,bytes.length,true);c.setUint16(28,filename.length,true);c.setUint32(42,offset,true);cen.set(filename,46);centrals.push(cen);offset+=loc.length}let centralLen=centrals.reduce((a,x)=>a+x.length,0),end=new Uint8Array(22),d=new DataView(end.buffer);d.setUint32(0,0x06054b50,true);d.setUint16(8,centrals.length,true);d.setUint16(10,centrals.length,true);d.setUint32(12,centralLen,true);d.setUint32(16,offset,true);return new Blob([...locals,...centrals,end],{type:'application/zip'})}
async function unpack(blob){
 const buf=await blob.arrayBuffer(),d=new DataView(buf),dec=new TextDecoder('utf-8',{ignoreBOM:true});let p=0,result={};
 while(p+30<=buf.byteLength&&d.getUint32(p,true)===0x04034b50){
  const flags=d.getUint16(p+6,true),method=d.getUint16(p+8,true),len=d.getUint32(p+18,true),nameLen=d.getUint16(p+26,true),extraLen=d.getUint16(p+28,true);
  if(flags&0x08)throw Error('このZIPには未対応のデータ記述子があります。アプリ出力ZIPをご使用ください。');
  if(method!==0&&method!==8)throw Error('未対応のZIP圧縮形式です（方式：'+method+'）。');
  const name=dec.decode(new Uint8Array(buf,p+30,nameLen)),start=p+30+nameLen+extraLen;
  if(start+len>buf.byteLength)throw Error('ZIP内容が途中で切れています。');
  let bytes=new Uint8Array(buf,start,len);
  if(method===8){
   if(typeof DecompressionStream!=='function')throw Error('このブラウザは圧縮された旧ZIPを読み込めません。Edge/Chromeを更新してください。');
   try{const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    bytes=new Uint8Array(await new Response(stream).arrayBuffer());
   }catch(e){throw Error('ZIPの展開に失敗しました：'+name+'（'+e.message+'）')}
  }
  if(crc32(bytes)!==d.getUint32(p+14,true))throw Error('ZIPのチェックサムが一致しません：'+name);
  if(!name.includes('..')&&!name.startsWith('/')){if(Object.hasOwn(result,name))throw Error('ZIP内に同じファイル名が複数あります：'+name);result[name]=dec.decode(bytes);}
  p=start+len;
 }
 if(!Object.keys(result).length)throw Error('読めるCSVがありません。');return result;
}
function download(blob,filename){let url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000)}
return{parse,stringify,pack,unpack,download};})();
