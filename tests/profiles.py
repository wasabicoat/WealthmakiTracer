"""Run with Python Playwright and a local server on 127.0.0.1:8432."""
import secrets
from playwright.sync_api import sync_playwright

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path='/usr/bin/chromium')
    context = browser.new_context()
    password = secrets.token_urlsafe()
    url = 'http://127.0.0.1:8432/'

    def enter(create=False):
        page = context.new_page()
        page.goto(url)
        assert page.is_hidden('#workspace')
        if create:
            page.click('#toggle')
            page.fill('#confirm', password)
        page.fill('#user', 'test')
        page.fill('#password', password)
        page.click('#unlock')
        page.wait_for_selector('#workspace')
        return page

    first = enter(True)
    stale = enter()
    # Supply synthetic parsed data at the PDF boundary. Equal amounts
    # with different running balances are separate, valid transactions.
    def stage(page, balances):
        page.evaluate("""balances=>{
          parsePDF=async()=>({
            rows:balances.map((balance,i)=>({fund:'ABC',fullName:'Example',date:'0'+(i+1)+'/01/2569',
              amount:1000,nav:10,type:'SUB',units:10000,balance,gain:null})),
            marks:new Map([['ABC',{date:'0'+balances.length+'/01/2569',
              value:balances.length*1200,units:balances.at(-1)}]])
          })
        }""", balances)
        page.set_input_files('#files',dict(name='mock.pdf',mimeType='application/pdf',buffer=b'mock'))
        page.wait_for_selector('#open:enabled')

    for tab in [first,stale]:
        stage(tab,[10000])
        tab.click('#save')
        tab.wait_for_selector('#save:enabled', state='attached')
    assert 'อีกแท็บ' in stale.inner_text('#status')
    stage(first,[10000,20000])
    assert 'รายการใหม่ 1 · ซ้ำ 1' in first.inner_text('#comparison')
    first.click('#cancel')
    assert first.locator('tbody tr').count()==1
    stage(first,[10000,20000])
    first.click('#save')
    first.wait_for_selector('#review',state='hidden')
    assert enter().locator('tbody tr').count()==2
    stage(first,[10000,20000])
    assert 'ซ้ำ 2' in first.inner_text('#status')
    stage(first,[10000,30000])
    assert 'นำเข้าไม่ได้' in first.inner_text('#status')
    assert first.locator('tbody tr').count()==2
    first.fill('#until','2026-01-01')
    assert first.locator('#profit strong').first.inner_text()=='+฿2.00'
    print('Profile, overlap, conflict, history and concurrent write checks passed')
