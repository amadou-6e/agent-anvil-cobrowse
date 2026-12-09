/** Validate owner-visible session names consistently across windows. */
function checkSessionName(sessions,name,exceptId) {
  if(typeof name!=='string'||!name.trim()||name.length>80)throw Error('invalid_session_name');
  const normalized=name.trim().toLowerCase();
  if([...sessions].some(item=>item.id!==exceptId&&item.name.trim().toLowerCase()===normalized))throw Error('duplicate_session_name');
  return name.trim();
}
module.exports={checkSessionName};
