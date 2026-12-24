export const mirror='https://account-picture.oss-cn-hangzhou.aliyuncs.com/video/beitabuhuikaiche/v1/'
export const pages='https://antikvo.github.io/beitaar/'

// The browser decodes Brotli automatically. Count decoded bytes, since the
// response Content-Length is the smaller (and not always exposed) wire size.
export async function download(url,{size,sha},signal,remote,progress,{read=fetch,idleMs=15000}={}){
  const attempt=new AbortController()
  const cancel=()=>attempt.abort()
  signal.addEventListener('abort',cancel,{once:true})
  let timer
  function watchdog(ms){
    clearTimeout(timer)
    timer=setTimeout(cancel,ms)
  }
  try{
    watchdog(remote?3200:idleMs)
    const response=await read(url,{signal:attempt.signal,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'})
    if(!response.ok)throw Error('model HTTP '+response.status)
    watchdog(remote?5500:idleMs)
    let data
    if(response.body?.getReader){
      const reader=response.body.getReader(),bytes=new Uint8Array(size)
      let used=0
      while(true){
        const {done,value}=await reader.read()
        if(done)break
        bytes.set(value,used)
        used+=value.length
        progress?.(used/size)
        watchdog(remote?5500:idleMs)
      }
      if(used!==size)throw Error('model size')
      data=bytes.buffer
    }else data=await response.arrayBuffer()
    clearTimeout(timer)
    if(data.byteLength!==size)throw Error('model size')
    if(sha&&crypto.subtle){
      const hash=await crypto.subtle.digest('SHA-256',data)
      const hex=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')
      if(hex!==sha)throw Error('model integrity')
    }
    if(signal.aborted||attempt.signal.aborted)throw new DOMException('Cancelled','AbortError')
    return data
  }catch(error){
    cancel()
    throw error
  }finally{
    clearTimeout(timer)
    signal.removeEventListener('abort',cancel)
  }
}
