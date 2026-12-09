function openLocalMedia(): Promise<IDBDatabase> {
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open("am-vietnam-music-media",1);
    req.onupgradeneeded=()=>req.result.createObjectStore("tracks");
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
    req.onblocked=()=>reject(new Error("Local media storage is blocked"));
  });
}

export async function localMedia(scope:string,id:string,value?:Blob|null):Promise<Blob|undefined> {
  const db=await openLocalMedia();
  const key=JSON.stringify([scope,id]);
  try {
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction("tracks",value===undefined?"readonly":"readwrite");
      const store=tx.objectStore("tracks");
      const req=value===undefined?store.get(key):value===null?store.delete(key):store.put(value,key);
      tx.oncomplete=()=>resolve(value===undefined&&req.result instanceof Blob?req.result:undefined);
      tx.onabort=()=>reject(tx.error);
      tx.onerror=()=>reject(tx.error);
    });
  } finally {db.close();}
}
