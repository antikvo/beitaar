// Test exact web controller under MediaRecorder event order, using a local
// synthetic camera stream. No physical camera or user recordings are accessed.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {preview} from 'vite'
const base='http://127.0.0.1:4395/'
const server=await preview({appType:'mpa',build:{outDir:'docs'},preview:{host:'127.0.0.1',port:4395,strictPort:true}})
const browser=await chromium.launch({channel:'chrome',args:['--use-angle=metal','--disable-backgrounding-occluded-windows']})
try{
 const p=await browser.newPage({viewport:{width:390,height:844}})
 await p.route('**/*',r=>r.request().url().startsWith(base)||r.request().url().startsWith('data:')||r.request().url().startsWith('blob:')?r.continue():r.abort())
 await p.addInitScript(()=>{
  window.testRecorder=null;window.nextTake='good';window.revoked=[]
  const revoke=URL.revokeObjectURL.bind(URL)
  URL.revokeObjectURL=u=>{revoked.push(u);revoke(u)}
  Object.defineProperty(navigator,'mediaDevices',{value:{async getUserMedia(){
   const c=document.createElement('canvas');c.width=320;c.height=240;const ctx=c.getContext('2d');ctx.fillStyle='#849096';ctx.fillRect(0,0,c.width,c.height)
   return c.captureStream(20)
  }}})
  Object.defineProperty(window,'MediaRecorder',{value:class {
   static isTypeSupported(t){return t==='video/mp4'}
   constructor(){this.state='inactive';this.mimeType='video/mp4';window.testRecorder=this}
   start(){this.state='recording'}
   stop(){if(this.state==='inactive')throw Error('inactive');this.state='inactive';const type=nextTake;setTimeout(()=>{if(type!=='empty')this.ondataavailable?.({data:new Blob(['test take'],{type:this.mimeType})});this.onstop?.({})},20)}
   fail(){this.state='inactive';this.onerror?.({error:new Error('simulated encoder failure')});this.ondataavailable?.({data:new Blob(['partial bytes'],{type:this.mimeType})});this.onstop?.({})}
  }})
 })
 await p.goto(base)
 await p.click('#start');await p.waitForFunction(()=>!document.querySelector('#record').disabled,{},{timeout:90000})
 await p.click('#record');await p.click('#record')
 await p.waitForFunction(()=>!document.querySelector('#download').hidden)
 const good=await p.locator('#download').getAttribute('href');assert.ok(good?.startsWith('blob:'))
 await p.click('#record')
 await p.evaluate(()=>testRecorder.fail())
 await p.waitForTimeout(100)
 const status=await p.locator('#status').textContent()
 assert.ok(/录像失败|录像中断/.test(status),status)
 assert.equal(await p.locator('#download').getAttribute('href'),good)
 assert.ok(await p.locator('#download').isVisible())
 assert.ok(!await p.evaluate(g=>revoked.includes(g),good))
 assert.ok(await p.locator('#partialDownload').isVisible())
 assert.notEqual(await p.locator('#partialDownload').getAttribute('href'),good)
 assert.ok((await p.locator('#partialDownload').getAttribute('download')).includes('可能不完整'))
 console.log('PASS failed take with non-empty bytes preserves good take and labels separate partial')
 await p.evaluate(()=>nextTake='empty')
 await p.click('#record');await p.click('#record')
 await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('录像为空'))
 assert.equal(await p.locator('#download').getAttribute('href'),good)
 assert.ok(await p.locator('#download').isVisible())
 assert.ok(!await p.evaluate(g=>revoked.includes(g),good))
 console.log('PASS empty attempt preserves good take')
 await p.evaluate(()=>nextTake='good')
 await p.click('#record');await p.click('#record')
 await p.waitForFunction(old=>document.querySelector('#download').getAttribute('href')!==old,good)
 assert.ok(await p.evaluate(g=>revoked.includes(g),good))
 assert.ok(await p.locator('#download').isVisible())
 console.log('PASS only a normal non-empty replacement releases prior URL')
 const replacement=await p.locator('#download').getAttribute('href')
 const previousPartial=await p.locator('#partialDownload').getAttribute('href')
 await p.click('#record')
 await p.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})))
 await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('录像中断'))
 await p.waitForFunction(old=>document.querySelector('#partialDownload').getAttribute('href')!==old,previousPartial)
 assert.ok((await p.locator('#status').textContent()).includes('中断'))
 assert.equal(await p.locator('#download').getAttribute('href'),replacement)
 assert.ok(await p.locator('#download').isVisible())
 assert.ok(!await p.evaluate(g=>revoked.includes(g),replacement))
 assert.ok(await p.locator('#partialDownload').isVisible())
 console.log('PASS background interruption keeps the last good clip available across cached-page return')
 await p.close()
}finally{await browser.close();await new Promise(r=>server.httpServer.close(r))}
