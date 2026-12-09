"""Read-only real Linux-browser authentication worker; confidential stdin/stdout."""
import socket
import sys
import time
import signal
from contextlib import nullcontext
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
from models import WorkerRequest, WorkerResult
from relay import ProxyRelay
from settings import WORKER_DEADLINE_SECONDS


def verify_synthetic(page, marker: str) -> bool:
    """Read imported cookie, localStorage and IndexedDB without seeding new state."""
    return page.evaluate('''async expected => {
        const stored = await new Promise((resolve, reject) => {
            const request = indexedDB.open('anvil-probe');
            request.onerror = () => reject(new Error('storage_read_failed'));
            request.onsuccess = () => {
                const database = request.result;
                if (!database.objectStoreNames.contains('state')) { database.close(); resolve(null); return; }
                const value = database.transaction('state').objectStore('state').get('marker');
                value.onsuccess = () => { resolve(value.result); database.close(); };
                value.onerror = () => { database.close(); reject(new Error('storage_read_failed')); };
            };
        });
        const response = await fetch('/protected');
        const result = await response.json();
        return result.authenticated === true && localStorage.getItem('anvil-marker') === expected && stored === expected;
    }''', marker)


def main() -> int:
    """Restore state, verify a supported site and return no private diagnostics on failure."""
    started = time.monotonic()
    signal.alarm(WORKER_DEADLINE_SECONDS)
    try:
        request = WorkerRequest.model_validate_json(sys.stdin.read())
        parsed = urlparse(request.origin)
        arguments = []
        if request.kind == 'synthetic':
            if parsed.scheme != 'http' or parsed.hostname != 'anvil-probe.localhost' or not request.marker:
                raise ValueError('invalid_synthetic_origin')
            address = socket.gethostbyname('host.docker.internal')
            arguments = ['--host-resolver-rules=MAP anvil-probe.localhost ' + address, '--no-proxy-server']
        elif request.origin != 'https://hashnode.com':
            raise ValueError('invalid_provider_origin')
        with (ProxyRelay() if request.kind == 'hashnode' else nullcontext(None)) as relay, sync_playwright() as playwright:
            proxy = {'server': relay.url} if relay else None
            if relay:
                arguments.append('--proxy-bypass-list=<-loopback>')
            browser = playwright.chromium.launch(headless=True, chromium_sandbox=True, args=arguments, proxy=proxy)
            context = browser.new_context(storage_state=request.state)
            page = context.new_page()
            # Never visit /seed: success must come entirely from imported state.
            page.goto(request.origin + ('/protected' if request.kind == 'synthetic' else '/'), wait_until='domcontentloaded', timeout=60000)
            if request.kind == 'synthetic':
                authenticated = verify_synthetic(page, request.marker)
            else:
                try:
                    page.get_by_role('heading', name='Your publications', exact=True).wait_for(timeout=20000)
                except Exception:
                    pass
                authenticated = (
                    page.get_by_role('heading', name='Your publications', exact=True).count() > 0
                    and page.get_by_role('heading', name='Continue writing', exact=True).count() > 0
                    and page.get_by_role('link', name='All drafts', exact=True).count() > 0
                )
            result = WorkerResult(
                authenticated=authenticated,
                checkpoint='Security Checkpoint' in page.title(),
                state=context.storage_state(indexed_db=True) if authenticated else None,
                browser_version=browser.version,
                elapsed_seconds=time.monotonic() - started,
            )
            browser.close()
        print(result.model_dump_json())
        return 0
    except Exception:
        # Includes validation and browser failures: never print input, page bodies or exception values.
        print('browser_verification_failed', file=sys.stderr)
        return 2


if __name__ == '__main__':
    raise SystemExit(main())
