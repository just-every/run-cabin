export function viewerPage(nonce) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Cabin channel sign-in</title><style>body{margin:24px;font:16px system-ui;background:#f2f3ef;color:#18332c}main{max-width:1440px;margin:auto}button,input{font:inherit;padding:10px;margin:4px}button{cursor:pointer}#screen{display:block;width:100%;max-width:100%;border:1px solid #69776f;background:white;cursor:crosshair}#status{min-height:24px}form{display:flex;flex-wrap:wrap;align-items:center}input{flex:1;min-width:120px}#keys{display:flex;flex-wrap:wrap}p{line-height:1.5}</style></head><body><main><h1>Connect your channel</h1><p>This browser stays on this computer. Click the page image, then type with the field below. Only your actions are sent to the channel. Complete any sign-in or verification yourself, then select Finished. Images and typed values are never saved.</p><p id="status" role="status">Ready for your sign-in.</p><div><button id="finish">Finished</button><button id="cancel">Cancel</button></div><img id="screen" alt="Live channel page. Click to focus a field or control."><form id="typing"><label for="text">Type into selected field</label><input id="text" type="password" autocomplete="off"><button>Type</button></form><div id="keys"><button data-key="Tab">Tab</button><button data-key="Enter">Enter</button><button data-key="Backspace">Backspace</button><button data-key="Escape">Escape</button><button data-scroll="-600">Scroll up</button><button data-scroll="600">Scroll down</button></div></main><script nonce="${nonce}">
const screen=document.getElementById('screen'),status=document.getElementById('status');
let active=true,busy=false,frameUrl,frameRequest;
async function action(body){
 if(busy||!active)return;
 busy=true;
 try{
  // Screenshots and actions share the channel page. Let the outstanding
  // screenshot finish before sending a click or typed input to the server.
  await frameRequest;
  if(!active)return;
  const response=await fetch('/action',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
  const result=await response.json();status.textContent=result.status;
  if(result.done){active=false;screen.removeAttribute('src');if(frameUrl)URL.revokeObjectURL(frameUrl)}
 }catch{status.textContent='Viewer stopped. Return to Cabin.';active=false}
 finally{busy=false;refresh()}
}
function refresh(){
 if(!active||busy||frameRequest)return;
 frameRequest=readFrame().finally(()=>{frameRequest=undefined});
}
async function readFrame(){
 try{
  const response=await fetch('/frame',{cache:'no-store'});
  if(response.status===409)return;
  if(!response.ok)throw Error();
  const blob=await response.blob();const next=URL.createObjectURL(blob);const previous=frameUrl;
  frameUrl=next;screen.src=next;screen.onload=()=>{if(previous)URL.revokeObjectURL(previous)};
 }catch{status.textContent='Viewer stopped. Return to Cabin.';active=false}
}
screen.onclick=event=>{const r=screen.getBoundingClientRect();action({type:'click',x:Math.round((event.clientX-r.left)*screen.naturalWidth/r.width),y:Math.round((event.clientY-r.top)*screen.naturalHeight/r.height)})};
document.getElementById('typing').onsubmit=event=>{event.preventDefault();const field=document.getElementById('text'),text=field.value;field.value='';action({type:'type',text})};
document.getElementById('keys').onclick=event=>{const key=event.target.dataset.key,dy=event.target.dataset.scroll;if(key)action({type:'key',key});if(dy)action({type:'scroll',dy:Number(dy)})};
document.getElementById('finish').onclick=()=>action({type:'finish'});document.getElementById('cancel').onclick=()=>action({type:'cancel'});
const reload=document.createElement('button');reload.textContent='Reload channel page';reload.onclick=()=>action({type:'reload'});document.getElementById('keys').append(reload);
function resize(){action({type:'viewport',width:Math.max(320,Math.min(1440,Math.round(screen.getBoundingClientRect().width||innerWidth-48)))})}let resizeTimer;window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(resize,200)});setInterval(refresh,1500);resize();
</script></body></html>`;
}
