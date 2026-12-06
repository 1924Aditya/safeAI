import os
import re

from playwright.sync_api import sync_playwright, expect

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'), args=['--no-sandbox'])
    page = browser.new_page(viewport={'width': 1440, 'height': 900})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto('http://localhost:3000/')
    expect(page.locator('#latency-value')).to_have_text('search · 1,102 ms')
    expect(page.locator('#attention')).to_contain_text('264 ms to 1,102 ms')
    expect(page.locator('#quality-summary')).to_contain_text('239 of 241 rows used')
    for selector in ['.cards', '.attention', '#quality']:
        assert page.locator(selector).bounding_box()['y'] + page.locator(selector).bounding_box()['height'] <= 900
    expect(page.locator('#service-rows tr')).to_have_count(8)
    page.screenshot(path='docs/screenshot.png', animations='disabled')
    print('Chromium desktop: 3 metrics, attention and data quality above the fold; 8 rows; screenshot saved')
    page.locator('#quality-summary').focus()
    page.keyboard.press('Enter')
    expect(page.locator('#quality-items')).to_contain_text('241 received → 240 after deduplication → 239 used')
    expect(page.locator('#quality-items')).to_contain_text('588,035 requests')
    page.keyboard.press('Enter')
    fleet = page.locator('#error-value').inner_text()
    page.locator('#service').select_option('auth-api')
    expect(page.locator('#latency-value')).to_have_text('95 ms')
    expect(page.locator('#service-rows tr')).to_have_count(1)
    expect(page.locator('#service-rows svg')).to_have_attribute('aria-label', re.compile('auth-api daily'))
    assert page.locator('#error-value').inner_text() != fleet and '?service=auth-api' in page.url
    print('Service filter: headline, table, chart, and URL changed; keyboard opened data quality')
    page.locator('#preset').select_option('14')
    expect(page.locator('#window')).to_contain_text('2026-10-17 to 2026-10-30')
    page.locator('#preset').select_option('30')
    expect(page.locator('#window')).to_contain_text('Previous n/a')
    page.locator('#preset').select_option('custom')
    page.locator('#from').fill('2026-10-19')
    page.locator('#to').fill('2026-10-23')
    page.get_by_role('button', name='Apply dates').click()
    expect(page.locator('#window')).to_contain_text('2026-10-19 to 2026-10-23')
    page.locator('#search').fill('ledger')
    expect(page.locator('#service option')).to_have_count(3)
    page.locator('#service').select_option('ledger')
    expect(page.locator('#service-rows')).to_contain_text('ledger')
    page.go_back()
    expect(page.locator('#service-rows')).to_contain_text('auth-api')
    print('Date presets, custom dates, service search and back navigation passed')
    page.get_by_role('button', name='Median daily p95').click()
    expect(page.get_by_role('columnheader', name=re.compile('Median daily p95'))).to_have_attribute('aria-sort', 'descending')
    page.goto('http://localhost:3000/?service=nope')
    expect(page.locator('#status')).to_contain_text('Unknown service')
    page.goto('http://localhost:3000/?service=web-gateway&from=2026-10-19&to=2026-10-19')
    expect(page.locator('#status')).to_have_text('No data for this selection.')
    mobile = browser.new_page(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
    mobile.goto('http://localhost:3000/')
    expect(mobile.locator('#quality-summary')).to_be_visible()
    assert mobile.evaluate('document.documentElement.scrollWidth === innerWidth')
    assert mobile.locator('#quality').bounding_box()['y'] + mobile.locator('#quality').bounding_box()['height'] <= 844
    assert not errors, errors
    print('Sort, invalid input, empty state, and 390×844 layout passed; no page errors')
    browser.close()
