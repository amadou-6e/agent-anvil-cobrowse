/** Render the credential-free completion screen in the sign-in progress style. */
function completionPage(site) {
  const label = site === 'Hashnode' ? 'Hashnode' : 'Synthetic site';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Agent Anvil — session connected</title>
<style>
:root{color-scheme:light dark}body{margin:0}main{box-sizing:border-box;min-height:100vh;display:grid;place-content:center;text-align:center;padding:32px;background:#f8fafc;color:#0f172a;font:16px/1.6 system-ui}h1{font-size:28px;line-height:1.3;font-weight:600;margin:24px 0 8px}p{margin:0;color:#475569}.check{box-sizing:border-box;width:48px;height:48px;margin:0 auto;border:3px solid #8b5cf6;border-radius:50%;display:grid;place-items:center;color:#8b5cf6}.check svg{width:28px;height:28px}.details{max-width:440px;margin:16px auto 0}
@media(prefers-color-scheme:dark){main{background:#101217;color:#f8fafc}p{color:#cbd5e1}.check{border-color:#a78bfa;color:#a78bfa}}
</style></head><body><main>
<div class="check" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 4 4L19 6"/></svg></div>
<h1>You are all set!</h1><p>Return to Agent Anvil</p>
<p class="details">${label} authentication was verified in two fresh Docker browsers.</p>
</main></body></html>`;
}

module.exports = { completionPage };
