import base64
import functools
import http.server
import json
import os
import socketserver
import threading
import time
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
MOCK_HTML = (ROOT / 'tests' / 'mock_x_following.html').read_text(encoding='utf-8')
BUNDLE_PATH = ROOT / 'dist' / 'dist.js'
DOCS_DIR = ROOT / 'docs'
SCRATCH_DIR = Path(
    r'C:\Users\efek\.gemini\antigravity\brain\ef4d5be7-9dde-4e04-8f51-3a13e0088099\scratch'
)

PNG_1X1 = base64.b64decode(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7+1N8AAAAASUVORK5CYII='
)


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def start_docs_server():
    handler = functools.partial(QuietHandler, directory=str(DOCS_DIR))
    httpd = socketserver.TCPServer(('127.0.0.1', 0), handler)
    port = httpd.server_address[1]
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    return httpd, port


def launch_browser(p):
    try:
        return p.chromium.launch(headless=True)
    except Exception as first_err:
        print(f'Default chromium launch failed ({first_err}), trying msedge channel...')
        return p.chromium.launch(channel='msedge', headless=True)


def run_overlay_test(browser):
    context = browser.new_context(viewport={'width': 1440, 'height': 900})
    page = context.new_page()
    console_errors = []

    def on_console(msg):
        if msg.type == 'error':
            console_errors.append(msg.text)

    page.on('console', on_console)
    page.on('pageerror', lambda err: console_errors.append(str(err)))

    def handle_route(route):
        url = route.request.url
        if 'pbs.twimg.com' in url or 'abs.twimg.com' in url:
            route.fulfill(status=200, content_type='image/png', body=PNG_1X1)
            return
        if url.startswith('https://x.com'):
            route.fulfill(status=200, content_type='text/html; charset=utf-8', body=MOCK_HTML)
            return
        route.abort()

    page.route('**/*', handle_route)

    page.goto('https://x.com/testuser/following', wait_until='domcontentloaded')

    # Speed up pacing for E2E verification
    fast_timings = {
        'timeBetweenSearchCycles': 200,
        'timeToWaitAfterFiveSearchCycles': 0,
        'timeBetweenUnfollows': 600,
        'timeToWaitAfterBatch': 0,
        'rateLimitCooldown': 10000,
        'dryRun': False,
        'enableProfileFallback': True,
    }
    page.evaluate(
        '(t) => { localStorage.setItem("xuf_timings", JSON.stringify(t)); localStorage.removeItem("xuf_whitelisted-results"); }',
        fast_timings,
    )

    page.add_script_tag(path=str(BUNDLE_PATH))
    root = page.locator('#xuf-root')
    root.wait_for(state='visible', timeout=10000)

    start_btn = root.get_by_role('button', name='Start scan')
    start_btn.wait_for(state='visible', timeout=10000)
    start_btn.click()

    # Wait for Scan complete toast or 120 scanned
    toast_text = root.get_by_text('Scan complete')
    toast_text.wait_for(state='visible', timeout=180000)
    print('Toast text:', toast_text.inner_text())
    print('Sidebar text:', repr(root.locator('.app-sidebar').inner_text()))

    # Verify stats: Scanned 120 / 120 and Non-followers count 80
    non_followers_btn = root.locator('.mode-btn').first
    non_followers_btn.wait_for(state='visible', timeout=5000)
    nf_text = non_followers_btn.inner_text()
    assert 'Non-followers' in nf_text and '80' in nf_text, f'Expected Non-followers 80, got: {nf_text!r}'
    scanned_text = root.locator('.sidebar-stats').inner_text()
    assert '120' in scanned_text, f'Expected 120 in sidebar stats, got: {scanned_text}'

    SCRATCH_DIR.mkdir(parents=True, exist_ok=True)
    page.screenshot(path=str(SCRATCH_DIR / 'overlay_scanned.png'))

    # Whitelist the first user and verify it moves to Whitelisted tab
    first_row = root.locator('.result-item').first
    first_handle = first_row.locator('.username-link').inner_text().strip()
    first_row.get_by_role('button', name='Whitelist').click()

    white_tab = root.locator('button[role="tab"]').nth(1)
    non_white_tab = root.locator('button[role="tab"]').nth(0)
    assert 'Whitelisted' in white_tab.inner_text() and '1' in white_tab.inner_text(), f'Got white tab: {white_tab.inner_text()!r}'
    assert 'Non-whitelisted' in non_white_tab.inner_text() and '79' in non_white_tab.inner_text(), f'Got non-white tab: {non_white_tab.inner_text()!r}'

    white_tab.click()
    assert first_handle in root.locator('.results-list').inner_text()
    non_white_tab.click()

    # Select 3 non-followers (these will be user_1, user_2, user_4 or next 3 after whitelisting user_1)
    selected_indices = []
    rows = root.locator('.result-item')
    for i in range(3):
        row = rows.nth(i)
        handle_txt = row.locator('.username-link').inner_text().strip()
        # handle_txt contains "@user_X"
        idx_part = handle_txt.split('user_')[-1].split()[0]
        selected_indices.append(idx_part)
        row.locator('input.account-checkbox').check()

    root.get_by_role('button', name='Unfollow (3)').click()
    root.get_by_role('button', name='Confirm').click()

    root.get_by_text('Unfollow batch complete: 3 succeeded, 0 failed').first.wait_for(
        state='visible', timeout=60000
    )
    page.screenshot(path=str(SCRATCH_DIR / 'overlay_unfollowed.png'))

    # Verify underlying mock X rows now have data-testid="<idx>-follow"
    for idx_part in selected_indices:
        btn = page.locator(f'button[data-testid="{idx_part}-follow"]')
        assert btn.count() == 1, f'Expected user_{idx_part} mock button to become {idx_part}-follow'

    # Test Minimize / Expand
    root.get_by_role('button', name='Minimize overlay').click()
    pill = root.locator('.xuf-minimized-pill')
    pill.wait_for(state='visible', timeout=5000)
    root.get_by_role('button', name='Expand X Unfollowers').click()
    root.get_by_role('button', name='Minimize overlay').wait_for(state='visible', timeout=5000)

    # Test Close removes root and injected style tags
    root.get_by_role('button', name='Close X Unfollowers').click()
    assert page.locator('#xuf-root').count() == 0, '#xuf-root should be removed on close'
    assert page.locator('style[data-xuf-style]').count() == 0, 'style[data-xuf-style] should be removed on close'

    assert not console_errors, f'Unexpected overlay console errors: {console_errors}'
    context.close()
    print('Overlay E2E PASSED:', selected_indices)


def run_landing_test(browser):
    httpd, port = start_docs_server()
    try:
        base_url = f'http://127.0.0.1:{port}/'
        context = browser.new_context(viewport={'width': 1440, 'height': 900})
        page = context.new_page()
        console_errors = []
        page.on('console', lambda m: console_errors.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: console_errors.append(str(e)))
        page.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
        page.route('https://fonts.gstatic.com/**', lambda r: r.fulfill(status=200, body=b''))

        page.goto(base_url, wait_until='domcontentloaded')
        page.get_by_text('Bundle ready').wait_for(state='visible', timeout=10000)

        copy_btn = page.locator('#copyBtn')
        assert not copy_btn.is_disabled(), 'Copy button should be enabled when bundle is ready'

        initial_theme = page.evaluate('document.documentElement.getAttribute("data-theme")')
        page.locator('#themeToggleBtn').click()
        toggled_theme = page.evaluate('document.documentElement.getAttribute("data-theme")')
        assert initial_theme != toggled_theme, 'Theme toggle should flip data-theme'
        page.locator('#themeToggleBtn').click()

        SCRATCH_DIR.mkdir(parents=True, exist_ok=True)
        overflow_desktop = page.evaluate(
            'document.documentElement.scrollWidth > window.innerWidth'
        )
        assert not overflow_desktop, 'Desktop landing page has horizontal overflow'
        page.screenshot(path=str(SCRATCH_DIR / 'landing_1440x900.png'))

        page.set_viewport_size({'width': 375, 'height': 812})
        time.sleep(0.2)
        overflow_mobile = page.evaluate(
            'document.documentElement.scrollWidth > window.innerWidth'
        )
        assert not overflow_mobile, 'Mobile landing page (375x812) has horizontal overflow'
        page.screenshot(path=str(SCRATCH_DIR / 'landing_375x812.png'))

        assert not console_errors, f'Unexpected landing console errors: {console_errors}'
        context.close()
        print('Landing page E2E PASSED at', base_url)
    finally:
        httpd.shutdown()


def main():
    with sync_playwright() as p:
        browser = launch_browser(p)
        try:
            run_overlay_test(browser)
            run_landing_test(browser)
        finally:
            browser.close()


if __name__ == '__main__':
    main()
