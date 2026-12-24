import {pages,mirror,download} from '../src/asset-download.js'
export {pages,mirror}
// Only the published showroom mirrors particle files. The ZIP includes those
// files, while the optional showroom meshes are always streamed from OSS.
export function modelPath(file,base){
  const url=new URL(file,base)
  if(!url.href.startsWith(pages))return
  const key=url.pathname.slice(new URL(pages).pathname.length)
  if(/^(clouds\/[\w-]+\.star|assets\/(horse|pony|ram|lamb)-[\w-]+\.dust)$/.test(key))return key
}

export async function loadModel(item,signal,progress){
  const key=modelPath(item.file,location.href)
  if(signal.aborted)throw signal.reason
  if(key&&item.sha&&crypto.subtle){
    try{
      return await download(mirror+key,item,signal,true,progress)
    }catch(error){
      // A change of model/theme must not start a second download.
      if(signal.aborted)throw error
      progress?.(0,true)
    }
  }
  return download(item.file,item,signal,false,progress)
}

export function cloudBytes(item){
  return modelPath(item.file,location.href)&&crypto.subtle&&item.wire||item.size
}

export async function loadReal(item,signal,progress){
  if(signal.aborted)throw signal.reason
  const mesh=item.real
  if(!mesh||!crypto.subtle||!/^\w[\w-]+$/.test(item.id)||
     mesh.file!=='vehicles/'+item.id+'-'+mesh.sha.slice(0,16)+'.glb')throw Error('no verified mesh')
  return download(mirror+mesh.file,mesh,signal,false,progress)
}
