function database() {
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('frameledger-history',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('sessions',{keyPath:'id'});
    req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
  });
}
export async function historyAction(action, value) {
  const db=await database();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('sessions',action==='list'?'readonly':'readwrite');
    const store=tx.objectStore('sessions');
    const req=action==='list'?store.getAll():action==='save'?store.put(value):store.delete(value);
    tx.oncomplete=()=>{db.close();resolve(action==='list'?req.result.sort((a,b)=>b.id-a.id):req.result);};
    tx.onerror=()=>{db.close();reject(tx.error);};
  });
}
