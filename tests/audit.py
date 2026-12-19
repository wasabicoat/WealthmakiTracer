"""Exercise local audit and consent without contacting a geolocation service."""
import secrets
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium')
    page=browser.new_page()
    page.set_default_timeout(6000)
    requests=[]
    def mock_ip(route):
        requests.append(route.request.url)
        route.fulfill(json={'ip':'192.0.2.7','region':'TestRegion','city':'TestCity',
                            'country_name':'TestCountry'},headers={'Access-Control-Allow-Origin':'*'})
    page.route('https://ipapi.co/**',mock_ip)
    page.add_init_script("""window.geoCalls=0
        navigator.geolocation.getCurrentPosition=(success,fail)=>{
          window.geoCalls++
          if(window.deny)fail({code:1})
          else success({coords:{latitude:12.12345,longitude:99.11111,accuracy:22}})
        }""")
    page.goto('http://127.0.0.1:8432/')
    password=secrets.token_urlsafe()
    def login(create=False,ip=False,geo=False,pw=password):
        if create:
            page.click('#toggle')
            page.fill('#confirm',pw)
        page.fill('#user','audit-user')
        page.fill('#password',pw)
        assert not page.is_checked('#ipConsent') and not page.is_checked('#geoConsent')
        if ip:page.check('#ipConsent')
        if geo:page.check('#geoConsent')
        page.click('#unlock')
        page.wait_for_selector('#workspace:visible, #authMessage:not(:empty)')
        if pw==password:page.wait_for_selector('#workspace')
    login(True)
    assert requests==[] and page.evaluate('geoCalls')==0
    page.click('#logout')
    page.wait_for_selector('#login')
    login(ip=True,geo=True,pw='wrong')
    assert requests==[] and page.evaluate('geoCalls')==0
    page.reload()
    login(ip=True,geo=True)
    assert len(requests)==1 and page.evaluate('geoCalls')==1
    page.click('#audit>summary')
    page.wait_for_selector('#logList details')
    content=page.text_content('#logList')
    for text in ['192.0.2.7','TestRegion','TestCountry','12.12345','เข้าสู่ระบบไม่สำเร็จ','สร้างบัญชี']:
        assert text in content
    page.click('#stopIP')
    page.click('#stopGeo')
    page.evaluate('async()=>{await writeEvent("post-withdraw");await refreshLog()}')
    event=page.evaluate('logEntries.find(e=>e.action==="post-withdraw")')
    assert not any(event['place'].values()) and not event['consent']['ip'] and not event['consent']['geo']
    page.click('#logout')
    page.wait_for_selector('#login')
    page.evaluate('window.deny=true')
    login(geo=True)
    assert len(requests)==1 and 'ไม่ได้รับอนุญาต' in page.text_content('#privacyState')
    print('Consent, failed authentication, location, audit history and withdrawal passed')
