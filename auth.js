/* ver1.17b: browser-side convenience gate, NOT access control for ZIP/CSV content. */
window.AppAuth=(()=>{
 let authorized=false;
 const maxLength=256;
 function config(){return window.APP_AUTH_CONFIG;}
 function status(){
  const c=config();
  if(!c || typeof c!=='object')return '設定ファイルが見つかりません。js/auth-config.js を確認してください。';
  if(c.version!==1 || c.algorithm!=='PBKDF2-SHA256' || !Number.isInteger(c.iterations) || c.iterations<210000 || c.iterations>1500000 ||
     typeof c.salt!=='string'||!/^[A-Za-z0-9+/]{22}==$/.test(c.salt) ||
     typeof c.hash!=='string'||!/^[A-Za-z0-9+/]{43}=$/.test(c.hash) ||
     typeof c.initialPassword!=='boolean')return 'PW設定ファイルが不正です。バックアップから復元してください。';
  if(!window.crypto || !window.crypto.subtle || !window.crypto.getRandomValues)return 'このブラウザ環境ではパスワード検証を実行できません。Chrome/Edgeの安全な環境（file: または HTTPS）で開いてください。';
  return '';
 }
 function from64(s){const binary=atob(s);return Uint8Array.from(binary,c=>c.charCodeAt(0));}
 function to64(bytes){let s='';for(let i=0;i<bytes.length;i++)s+=String.fromCharCode(bytes[i]);return btoa(s);}
 async function derive(password,salt,iterations){
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),{name:'PBKDF2'},false,['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',salt,iterations,hash:'SHA-256'},key,256));
 }
 function sameBytes(a,b){if(a.length!==b.length)return false;let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];return diff===0;}
 async function verify(password){
  const problem=status();if(problem)throw Error(problem);
  if(typeof password!=='string'||!password||password.length>maxLength)return false;
  const c=config();const digest=await derive(password,from64(c.salt),c.iterations);
  return sameBytes(digest,from64(c.hash));
 }
 async function authenticate(password){
  authorized=false;
  const ok=await verify(password);
  if(!ok)return {ok:false,mustChange:false};
  if(config().initialPassword)return {ok:true,mustChange:true};
  authorized=true;return {ok:true,mustChange:false};
 }
 async function createChangedConfig(current,newPassword,confirmPassword){
  if(!await verify(current))throw Error('現在のパスワードが正しくありません。');
  if(newPassword!==confirmPassword)throw Error('新しいパスワードと確認用が一致しません。');
  if(typeof newPassword!=='string' || [...newPassword].length<15 || newPassword.length>maxLength)throw Error('新しいパスワードは15文字以上256文字以内で入力してください。');
  if(newPassword===current)throw Error('新しいパスワードは現在と異なるものにしてください。');
  if(/^123456$/.test(newPassword)||/^(.)\1{14,}$/.test(newPassword))throw Error('推測されやすいパスワードは指定できません。');
  const salt=crypto.getRandomValues(new Uint8Array(16));
  const digest=await derive(newPassword,salt,config().iterations);
  const updated={version:1,algorithm:'PBKDF2-SHA256',iterations:config().iterations,salt:to64(salt),hash:to64(digest),initialPassword:false,updatedAt:new Date().toISOString()};
  return '/* 入居率管理アプリ ver1.17b：管理画面から生成。js/auth-config.js に差し替えてください。 */\nwindow.APP_AUTH_CONFIG = Object.freeze('+JSON.stringify(updated,null,2)+');\n';
 }
 return {status,verify,authenticate,createChangedConfig,reset(){authorized=false;},isAuthorized(){return authorized&&!status()&&config().initialPassword===false;},mustChange(){return !status()&&config().initialPassword===true;}};
})();
