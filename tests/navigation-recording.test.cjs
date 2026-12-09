/** Verify autonomous navigation capture without relying on a preceding click. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {SharedBrowser}=require('../src/browser');
test('navigation recording coalesces redirect events and captures the resulting page',async()=>{
 const browser=new SharedBrowser({url:'https://example.org'},'read_only',()=>{});
 let captures=0;browser.captureViewport=async()=>{captures++;return {mimeType:'image/png',data:'YQ=='};};
 browser.history.active=true;browser.recordNavigation();browser.navigation++;browser.recordNavigation();
 await new Promise(resolve=>setTimeout(resolve,1100));await browser.history.chain;
 assert.equal(captures,1);assert.equal(browser.history.events[0].kind,'navigation');assert.equal(browser.history.events[0].navigation,1);assert.equal(browser.history.events[0].status,'captured');
});
test('paused or closed grants cannot publish delayed navigation captures',async()=>{
 const browser=new SharedBrowser({url:'https://example.org'},'read_only',()=>{});
 browser.history.active=true;browser.recordNavigation();browser.history.pause();
 await new Promise(resolve=>setTimeout(resolve,800));assert.equal(browser.history.events.length,0);
 browser.closed=true;browser.history.active=true;browser.recordNavigation();assert.equal(browser.history.events.length,0);
});
