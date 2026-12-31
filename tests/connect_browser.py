"""Run after npm run build. Uses an isolated loopback service and no real HA credentials."""
import subprocess
import tempfile
from playwright.sync_api import sync_playwright, expect

with tempfile.TemporaryDirectory() as directory:
    server = subprocess.Popen(['node', '--input-type=module', '-e',
        """import {runtime} from './server/runtime.mjs'
        const s = runtime({}, process.argv[1])
        s.listen(0, '127.0.0.1', () => console.log(s.address().port))""", directory],
        stdout=subprocess.PIPE, text=True)
    try:
        port = int(server.stdout.readline())
        with sync_playwright() as p:
            browser = p.chromium.launch()
            page = browser.new_page(viewport={'width': 390, 'height': 844}, has_touch=True)
            errors = []
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.goto(f'http://127.0.0.1:{port}')
            expect.set_options(timeout=15000)
            def click(text):
                page.get_by_role('button', name=text, exact=True).click()
            def ask(text):
                field = page.get_by_label('对话内容')
                field.fill(text)
                field.press('Enter')
            expect(page.locator('.dialogue')).to_contain_text('还没连上')
            click('先试试模拟灯')
            click('查找在线的灯')
            page.locator('[name=entity]').select_option('light.living')
            page.locator('[name=slot]').select_option('light')
            page.locator('[name=write]').check()
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            click('确认接入')
            expect(page.locator('.demo-info')).to_contain_text('模拟家庭')
            ask('关掉客厅主灯')
            expect(page.locator('.dialogue')).to_contain_text('已关闭')
            ask('主灯调到60%')
            expect(page.locator('.dialogue')).to_contain_text('60%')
            click('退出模拟')
            expect(page.locator('.demo-info')).to_contain_text('还没有接入设备')
            assert not errors, errors
            browser.close()
            print('Mobile pairing passed')
    finally:
        server.terminate()
        server.wait()
