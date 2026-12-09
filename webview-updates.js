/** Deliver the latest snapshot only after the webview listener is ready. */
function createWebviewUpdates(post,{timeoutMs=2000}={}) {
  let ready=false,disposed=false,inFlight=false,latest,delivered,timer,revision=0;
  const snapshot=(message,key)=>({message:message&&typeof message==='object'?{...message,revision:++revision}:message,key});
  function flush() {
    if(disposed||!ready||inFlight||!latest||latest===delivered)return;
    const value=latest;inFlight=true;
    const send=Promise.resolve().then(()=>disposed?false:post(value.message));
    void Promise.race([send,new Promise(resolve=>{timer=setTimeout(()=>resolve(false),timeoutMs);})]).then(accepted=>{
      if(accepted===true&&!disposed)delivered=value;
    },()=>{}).finally(()=>{
      inFlight=false;
      clearTimeout(timer);timer=undefined;
      // A failed post waits for a later refresh; never spin on an unavailable view.
      if(latest!==value)flush();
    });
  }
  return {
    offer(message,key,force=false){if(disposed)return;if(force||latest?.key!==key)latest=snapshot(message,key);flush();},
    ready(){if(disposed)return;ready=true;delivered=undefined;if(latest)latest=snapshot(latest.message,latest.key);flush();},
    dispose(){disposed=true;clearTimeout(timer);latest=delivered=undefined;},
  };
}
module.exports={createWebviewUpdates};
