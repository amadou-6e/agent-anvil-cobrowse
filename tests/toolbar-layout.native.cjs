/** Real VS Code browser regressions for the toolbar's viewport reservation. */
const assert = require('node:assert/strict');
const http = require('node:http');
const { SharedBrowser } = require('../src/browser');
const { protocol } = require('../src/cdp');

/** Run generated localhost-only layout cases inside an API-enabled VS Code host. */
async function runToolbarLayoutTrials(vscode, onCapture) {
  const results = [];
  const pause = () => new Promise(resolve => setTimeout(resolve, 150));
  const server = http.createServer((request, response) => {
    const fixed = request.url === '/fixed';
    if(['/document-scroll','/sticky-scroll'].includes(request.url)){response.setHeader('Content-Type','text/html; charset=utf-8');response.end('<!doctype html><title>Pinned toolbar scroll test</title><style>html,body{margin:0}body{font:18px system-ui;background:#f2f4f8;color:#182238}header{padding:20px;background:#dce4ef}section{height:900px;padding:24px}'+(request.url==='/sticky-scroll'?'header{position:sticky;top:0}':'')+'</style><header>Generated website header</header><section>Scroll this document normally<p>Generated website content row 0</p><p>Generated website content row 1</p><p>Generated website content row 2</p><p>Generated website content row 3</p><p>Generated website content row 4</p><p>Generated website content row 5</p><p>Generated website content row 6</p><p>Generated website content row 7</p><p>Generated website content row 8</p><p>Generated website content row 9</p><p>Generated website content row 10</p><p>Generated website content row 11</p><p>Generated website content row 12</p><p>Generated website content row 13</p><p>Generated website content row 14</p><p>Generated website content row 15</p><p>Generated website content row 16</p><p>Generated website content row 17</p></section><section id=anchor>Anchor destination<p>Generated anchor content row 0</p><p>Generated anchor content row 1</p><p>Generated anchor content row 2</p><p>Generated anchor content row 3</p><p>Generated anchor content row 4</p><p>Generated anchor content row 5</p><p>Generated anchor content row 6</p><p>Generated anchor content row 7</p><p>Generated anchor content row 8</p><p>Generated anchor content row 9</p><p>Generated anchor content row 10</p><p>Generated anchor content row 11</p><p>Generated anchor content row 12</p><p>Generated anchor content row 13</p><p>Generated anchor content row 14</p><p>Generated anchor content row 15</p><p>Generated anchor content row 16</p><p>Generated anchor content row 17</p></section><section>Lower document content</section>');return;}
    const viewportRoot = ['/viewport-root', '/route-replacement'].includes(request.url);
    response.setHeader('Content-Type', 'text/html; charset=utf-8');
    response.end('<!doctype html><style>html,body,#root{height:100%;margin:0}body{overflow:hidden}#root{display:flex;flex-direction:column}header{height:44px;flex:none}main{flex:1;min-height:0;overflow:auto}' +
      (fixed ? 'main{position:fixed;inset:0}' : '') + (viewportRoot ? '#root{height:100vh}' : '') + (request.url === '/root-overflow' ? 'html{overflow-y:scroll}body{overflow:visible}' : '') + '</style><div id="root"><header>Generated header</header><main><button>Site action</button><div style="height:2000px">Generated content</div></main></div>');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  try {
    for (const kind of ['percent', 'fixed', 'dynamic', 'viewport-root', 'temporary-overlap', 'route-replacement', 'fixed-replacement', 'negative-margin', 'root-overflow', 'document-scroll', 'sticky-scroll']) {
      let tab, session, connection, browser;
      try {
        tab = await vscode.window.openBrowserTab(origin + '/' + kind);
        session = await tab.startCDPSession(); connection = protocol(session);
        let target;
        for (let attempt = 0; attempt < 30 && !target; attempt++) {
          target = (await connection.send('Target.getTargets')).targetInfos.find(t => t.type === 'page' && t.url === origin + '/' + kind);
          if (!target) await pause();
        }
        assert.ok(target, 'Generated page must load');
        const { sessionId } = await connection.send('Target.attachToTarget', { targetId: target.targetId, flatten: true });
        const evaluate = async expression => {
          const result = await connection.send('Runtime.evaluate', { expression, returnByValue: true }, sessionId);
          assert.equal(result.exceptionDetails, undefined); return result.result.value;
        };
        for (let attempt = 0; attempt < 30 && !await evaluate('Boolean(document.body && document.getElementById("root"))'); attempt++) await pause();
        const before = await evaluate('({html:document.documentElement.getAttribute("style"),body:document.body.getAttribute("style"),scrolling:document.scrollingElement===document.documentElement,padding:getComputedStyle(document.documentElement).scrollPaddingTop})');
        browser = await SharedBrowser.open(tab, 'read_only', () => {});
        if (['document-scroll','sticky-scroll'].includes(kind)) {
          for (const y of [0,100,500,1200,2000,500,1000,0]) {
            await evaluate('window.scrollTo(0,'+y+')');await pause();
            const geometry=await evaluate('({y:scrollY,top:document.getElementById("__cobrowse_toolbar__")?.getBoundingClientRect().top,hit:document.elementFromPoint(10,10)?.id,scrolling:document.scrollingElement===document.documentElement})');
            assert.equal((await browser.perform('status')).toolbar,'flow',JSON.stringify({kind,geometry}));
            assert.ok(Math.abs(geometry.top)<0.5,JSON.stringify({kind,geometry}));
            assert.equal(geometry.hit,'__cobrowse_toolbar__');assert.equal(geometry.scrolling,before.scrolling);assert.equal(geometry.y,y);
            if(y===1200)await onCapture?.(kind,await browser.perform('screenshot'));
          }
          await evaluate('document.getElementById("anchor").scrollIntoView()');await pause();
          assert.ok(await evaluate('document.getElementById("anchor").getBoundingClientRect().top>=35.5'));
          await browser.dispose();browser=undefined;
          assert.equal(await evaluate('getComputedStyle(document.documentElement).scrollPaddingTop'),before.padding);
          assert.equal(await evaluate('Boolean(document.getElementById("__cobrowse_toolbar_space__"))'),false);
          results.push({kind,pinned:true,documentScroll:true,anchor:true,restored:true});continue;
        }
        if (['negative-margin', 'root-overflow'].includes(kind)) {
          await evaluate('document.querySelector("header").style.marginTop="-20px"');
          await pause();
          assert.equal((await browser.perform('status')).toolbar, 'hidden_layout_conflict', 'Real negative-margin content must not be hidden by viewport overflow propagation');
          await onCapture?.(kind, await browser.perform('screenshot'));
          await browser.dispose(); browser = undefined;
          assert.equal(await evaluate('Boolean(document.getElementById("__cobrowse_toolbar__")||document.getElementById("__cobrowse_toolbar_layout__"))'), false);
          results.push({kind,status:'hidden_layout_conflict',restored:true});
          continue;
        }
        if (kind === 'route-replacement') {
          // Hydration replaces a reserved viewport root; portals alter nth-of-type.
          for (let route = 0; route < 3; route++) {
            await evaluate('(()=>{const root=document.getElementById("root");root.replaceWith(root.cloneNode(true));const portal=document.createElement("div");portal.id="portal";document.body.prepend(portal)})()');
            await pause();
            assert.equal((await browser.perform('status')).toolbar, 'flow', 'Route replacement retains the toolbar');
            await evaluate('document.getElementById("portal").remove()');
            await pause();
            assert.equal((await browser.perform('status')).toolbar, 'flow', 'Portal cleanup retains the toolbar');
          }
        }
        if (kind === 'fixed-replacement') {
          await evaluate('document.querySelector("header").style.cssText="position:fixed;top:0;height:44px;width:100%"');
          await pause();
          for (let route = 0; route < 3; route++) {
            await evaluate('(()=>{const header=document.querySelector("header");header.replaceWith(header.cloneNode(true));const portal=document.createElement("header");portal.id="portal";portal.style.cssText="height:0";document.getElementById("root").prepend(portal)})()');
            await pause();
            assert.equal((await browser.perform('status')).toolbar, 'flow', 'Fixed header replacement retains the toolbar');
            await evaluate('document.getElementById("portal").remove()');
            await pause();
            assert.equal((await browser.perform('status')).toolbar, 'flow', 'Fixed header reindexing retains the toolbar');
          }
        }
        if (kind === 'temporary-overlap') {
          await evaluate('(()=>{const overlay=document.createElement("div");overlay.id="temporary-overlay";overlay.style.cssText="position:absolute;top:0;left:0;width:200px;height:80px;background:white";document.body.append(overlay)})()');
          await pause();
          assert.equal((await browser.perform('status')).toolbar, 'hidden_layout_conflict');
          const layout = (await browser.perform('status')).toolbarLayout;
          assert.equal(layout.failures.at(-1).reason, 'content_overlap');
          assert.equal(layout.failures.at(-1).obstacle.tag, 'div');
          assert.equal(JSON.stringify(layout).includes('Generated content'), false, 'Layout diagnostics exclude page text');
          assert.equal(await browser.evaluate(function () { return globalThis.__cobrowse_toolbar_cleanup__?.retryAttempt; }, []), 1);
          await onCapture?.('overlap-hidden', await browser.perform('screenshot'));
          await evaluate('document.getElementById("temporary-overlay").remove()');
          for (let attempt = 0; attempt < 25 && (await browser.perform('status')).toolbar !== 'flow'; attempt++) await pause();
          assert.equal((await browser.perform('status')).toolbar, 'flow', 'Toolbar returns after transient overlap clears');
          await onCapture?.('overlap-restored', await browser.perform('screenshot'));
        }
        if (kind === 'dynamic') {
          await evaluate('document.querySelector("header").style.cssText="position:fixed;top:0;height:44px;width:100%"');
          for(let attempt=0;attempt<30 && !await evaluate('document.querySelector("header").getBoundingClientRect().top>=35.5');attempt++)await pause();
        }
        await pause();
        const status = await browser.perform('status');
        assert.equal(status.toolbar, 'flow', JSON.stringify(status));
        const geometry = await evaluate('({bar:document.getElementById("__cobrowse_toolbar__").getBoundingClientRect().toJSON(),body:document.body.getBoundingClientRect().toJSON(),main:document.querySelector("main").getBoundingClientRect().toJSON(),header:document.querySelector("header").getBoundingClientRect().toJSON(),height:innerHeight})');
        assert.ok(geometry.main.top >= geometry.bar.bottom - 0.5);
        assert.ok(geometry.main.bottom <= geometry.height + 0.5);
        assert.ok(geometry.body.bottom <= geometry.height + 0.5);
        assert.ok(geometry.header.top >= geometry.bar.bottom - 0.5, JSON.stringify({kind,geometry,status}));
        if (['route-replacement', 'fixed-replacement'].includes(kind)) await onCapture?.(kind, await browser.perform('screenshot'));
        assert.equal(await evaluate('(document.querySelector("main").scrollTop=500,document.querySelector("main").scrollTop>0)'), true);
        await pause();
        assert.equal((await browser.perform('status')).toolbar, 'flow', 'Clipped scrolling content must not hide the toolbar');
        if (kind === 'route-replacement') await onCapture?.('scrolled-content', await browser.perform('screenshot'));
        if (kind === 'route-replacement') {
          let previous;
          for (let frame = 0; frame < 4; frame++) {
            await evaluate('document.querySelector("main").scrollTop=0;document.querySelector("main").style.background=' + JSON.stringify(frame % 2 ? '#abdcee' : '#eedcba'));
            const current = await browser.perform('screenshot');
            if (previous) assert.notEqual(current.data, previous, 'Captures reflect changing live page pixels');
            previous = current.data;
            const captureState = await browser.perform('status');
            assert.equal(captureState.toolbar, 'flow', JSON.stringify(captureState));
          }
        }
        if (kind === 'temporary-overlap') {
          await evaluate('(()=>{const overlay=document.createElement("div");overlay.id="temporary-overlay";overlay.style.cssText="position:absolute;top:0;left:0;width:200px;height:80px;background:white";document.body.append(overlay)})()');
          await pause();
          assert.equal((await browser.perform('status')).toolbar, 'hidden_layout_conflict');
          assert.equal(await browser.evaluate(function () { return globalThis.__cobrowse_toolbar_cleanup__?.retryAttempt; }, []), 2);
        }
        await browser.dispose(); browser = undefined;
        if (kind === 'temporary-overlap') {
          await evaluate('document.getElementById("temporary-overlay").remove()');
          await new Promise(resolve => setTimeout(resolve, 4200));
        }
        const after = await evaluate('({html:document.documentElement.getAttribute("style"),body:document.body.getAttribute("style"),layout:!!document.getElementById("__cobrowse_toolbar_layout__"),bar:!!document.getElementById("__cobrowse_toolbar__"),headerTop:document.querySelector("header").getBoundingClientRect().top})');
        assert.equal(after.html, before.html); assert.equal(after.body, before.body);
        assert.equal(after.layout, false); assert.equal(after.bar, false);
        if (kind === 'dynamic') assert.equal(after.headerTop, 0, 'Current site-written fixed header style survives cleanup');
        results.push({ kind, status: status.toolbar, innerScroll: true, restored: true });
      } finally {
        await browser?.dispose(); connection?.dispose(); await session?.close(); await tab?.close();
      }
    }
  } finally { await new Promise(resolve => server.close(resolve)); }
  return results;
}
module.exports = { runToolbarLayoutTrials };
