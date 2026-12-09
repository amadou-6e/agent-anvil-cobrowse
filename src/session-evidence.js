/** Build bounded durable evidence from existing allowlisted owner records, never browser storage. */
const crypto = require('node:crypto');
const { attribution } = require('./agent-attribution');
const strings = (value, keys, limit=4000) => Object.fromEntries(keys.filter(key=>['string','number','boolean'].includes(typeof value?.[key])).map(key=>[key,typeof value[key]==='string'?value[key].slice(0,limit):value[key]]));
const eventFields=['id','sequence','time','origin','tag','type','label','x','y','button','devicePixelRatio','receivedAt','status','capturedAt','navigatedBeforeCapture','laterClicksBeforeCapture','kind','navigation','attribution','historyId'];
const merge=(old,now,limit)=>{const values=new Map((old||[]).map(item=>[item.id,item]));for(const item of now)values.set(item.id,item);return [...values.values()].slice(-limit);};

/** Copy only published metadata and retained images, merging bounded history across grant replacements. */
function snapshot(record, source, previous, capture) {
 const historyId=source.historyId||record.historyId||(record.historyId=crypto.randomUUID());
 const same=previous?.historyId===historyId;
 const broad=same&&previous.clearRevision!==(source.clearRevision||0);
 const cleared=broad?{}:previous||{};
 const activityCleared=same&&previous?.activityRevision!==(source.activityRevision||0);
 const feedbackCleared=same&&previous?.feedbackRevision!==(source.feedbackRevision||0);
 const events=(source.activity?.events||[]).slice(-20).map(event=>({...strings(event,eventFields),id:historyId+':'+event.sequence,historyId}));
 const retained=merge(activityCleared?[]:cleared.activity?.events,events,20),images={...cleared.images},newImages={};
 for(const event of events){
  if(event.status!=='captured'||images[event.id])continue;
  const image=capture(event.sequence);
  if(image?.mimeType!=='image/png'||typeof image.data!=='string'||image.data.length>24*1024*1024){event.status='capture_unavailable';continue;}
  const hash=crypto.createHash('sha256').update(image.data).digest('hex');images[event.id]=hash;newImages[hash]=image;
 }
 const kept=new Set(retained.map(e=>e.id));
 const connections=(source.connections||[]).slice(-100).map(item=>({...strings(item,['id','identity','state'],400),...(attribution(item.agent)?{agent:attribution(item.agent)}:{})}));
 const requests=(source.requests||[]).slice(-100).map(item=>({...strings(item,['id','connection','time','operation','outcome'],400),...(attribution(item.agent)?{agent:attribution(item.agent)}:{})}));
 const feedback=(source.feedback?.feedback||[]).slice(-20).map(note=>({...strings(note,['sequence','note','time','origin','title','imageStatus']),id:historyId+':'+note.sequence,historyId,
  kind:note.kind==='area'?'area':'element',...(note.kind==='area'?{}:{element:strings(note.element,['tag','label'],160)}),rect:strings(note.rect,['x','y','width','height']),
  context:{...strings(note.context,['historyGap','latestSequence','oldestSequence','recording']),events:(note.context?.events||[]).slice(-20).map(e=>strings(e,eventFields))}}));
 for(const note of feedback){
  const key='feedback:'+note.id,image=source.feedback.feedback.find(item=>item.sequence===note.sequence)?.image;
  if(note.kind!=='area'||note.imageStatus!=='captured'){delete images[key];continue;}
  if(!images[key]&&image?.mimeType==='image/png'&&typeof image.data==='string'&&image.data.length<=1024*1024&&/^[A-Za-z0-9+/=]+$/.test(image.data)){
   const hash=crypto.createHash('sha256').update(image.data).digest('hex');images[key]=hash;newImages[hash]=image;
  }
  if(!images[key])note.imageStatus='unavailable';
 }
 const notes=merge(feedbackCleared?[]:cleared.feedback?.feedback,feedback,20);
 for(const note of notes)if(note.imageStatus==='captured')kept.add('feedback:'+note.id);
 for(const id of Object.keys(images))if(!kept.has(id))delete images[id];
 for(const note of notes)if(note.context?.events){const available=note.context.events.filter(event=>kept.has(note.historyId+':'+event.sequence));note.context={...note.context,historyGap:note.context.historyGap||available.length<note.context.events.length,events:available};}
 return {evidence:{historyId,clearRevision:source.clearRevision||0,activityRevision:source.activityRevision||0,feedbackRevision:source.feedbackRevision||0,
  connections:merge(cleared.connections,connections,100),requests:merge(cleared.requests,requests,100),
  activity:{...strings(source.activity,['latestSequence','oldestSequence','historyGap']),events:retained},images,
  feedback:{...strings(source.feedback,['latestSequence','historyGap']),feedback:notes}},images:newImages};
}

/** Restore an archival view only: saved data can never represent a live grant or transport. */
function archived(evidence) {
 return {...evidence,mode:undefined,recording:false,inheritance:false,connections:(evidence.connections||[]).map(c=>({...c,state:'Closed'}))};
}
module.exports={snapshot,archived};
