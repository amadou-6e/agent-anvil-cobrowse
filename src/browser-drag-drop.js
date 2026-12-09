/** Send only local browser identities; the host validates membership and permissions. */
function browserDragDrop(api) {
  let dragged;
  const clear=()=>document.querySelectorAll('.drop-target').forEach(node=>node.classList.remove('drop-target'));
  document.addEventListener('dragstart',event=>{
    const row=event.target.closest('[data-browser-id]');if(!row)return;
    dragged=row.dataset.browserId;event.dataTransfer.effectAllowed='move';
    event.dataTransfer.setData('text/plain',dragged);
  });
  document.addEventListener('dragover',event=>{
    const target=event.target.closest('[data-drop-session]');if(!dragged||!target)return;
    event.preventDefault();event.dataTransfer.dropEffect='move';clear();target.classList.add('drop-target');
  });
  document.addEventListener('dragleave',event=>{const target=event.target.closest('[data-drop-session]');if(target&&!target.contains(event.relatedTarget))target.classList.remove('drop-target');});
  document.addEventListener('drop',event=>{
    const target=event.target.closest('[data-drop-session]');if(!dragged||!target)return;
    event.preventDefault();event.stopPropagation();
    api.postMessage({command:'move-browser',id:dragged,session:target.dataset.dropSession});dragged=undefined;clear();
  });
  document.addEventListener('dragend',()=>{dragged=undefined;clear();});
}
module.exports={browserDragDrop};
