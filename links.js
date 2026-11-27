/* ver1.12: user-supplied links, no javascript:/data:/file: navigation. */
window.AppLinks=(()=>{
 function kind(raw){const s=String(raw||'').trim();if(/^https?:\/\/[^\s]+$/i.test(s))return 'web';if(/^\\\\[^\\/]+[\\/][^\r\n]+$/.test(s))return 'unc';return 'invalid'}
 function isSupported(raw){return !String(raw||'').trim()||kind(raw)!=='invalid'}
 function actionHTML(url,index,esc){const t=kind(url);return t==='web'?`<button type="button" class="small-btn external-link-btn" data-idx="${index}" title="外部URLを開く">↗ 外部フォルダ</button>`:t==='unc'?`<button type="button" class="small-btn external-link-btn" data-idx="${index}" title="共有フォルダのパスをコピー">▣ 共有パス</button>`:''}
 async function openOrCopy(raw,toast){const s=String(raw||'').trim(),t=kind(s);if(t==='web'){window.open(s,'_blank','noopener,noreferrer');return}if(t!=='unc'){toast('URL形式が不正です。');return}
  try{if(navigator.clipboard&&window.isSecureContext){await navigator.clipboard.writeText(s);toast('共有フォルダのパスをコピーしました。エクスプローラーのアドレス欄に貼り付けてください。');return}}
  catch(e){}
  const text=document.createElement('textarea');text.value=s;text.style.position='fixed';text.style.left='-9999px';document.body.appendChild(text);text.select();let ok=false;try{ok=document.execCommand('copy')}catch(e){}text.remove();if(ok)toast('共有パスをコピーしました。エクスプローラーで開いてください。');else window.prompt('この共有パスをコピーし、Windowsエクスプローラーのアドレス欄へ貼り付けてください。',s);
 }
 return{kind,isSupported,actionHTML,openOrCopy};
})();
