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
            page.add_init_script('''window.said = []
                window.SpeechRecognition = class {
                    start() { window.hearing = this }
                    stop() { this.onend() }
                    abort() { this.onend() }
                }
                window.SpeechSynthesisUtterance = class { constructor(text) { this.text=text } }
                Object.defineProperty(window, 'speechSynthesis', { value: {
                    getVoices() { return [] },
                    speak(utter) { window.said.push([utter.text,utter.rate]); utter.onstart() },
                    cancel() {}
                }})
            ''')
            page.goto(f'http://127.0.0.1:{port}')
            expect.set_options(timeout=15000)
            def click(text):
                page.get_by_role('button', name=text, exact=True).click()
            def ask(text):
                field = page.get_by_label('对话内容')
                field.fill(text)
                field.press('Enter')
            expect(page.locator('.dialogue')).to_contain_text('还没连上')
            def voice(text):
                page.get_by_title('语音输入',exact=True).click()
                expect(page.locator('.dialogue')).to_contain_text('我在听')
                page.evaluate('(text)=>window.hearing.onresult({results:[[{transcript:text}]]})', text)
            voice('模拟接入。')
            expect(page.locator('.dialogue')).to_contain_text('盏灯在线')
            click('全部灯')
            page.get_by_label('找一盏灯').fill('书房')
            expect(page.get_by_role('button',name='书房主灯')).to_be_visible()
            page.get_by_title('关闭',exact=True).click()
            click('客厅主灯')
            expect(page.locator('.dialogue')).to_contain_text('允许我控制')
            ask('好')
            expect(page.locator('.dialogue')).to_contain_text('明确选择权限')
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            click('允许控制')
            expect(page.locator('.dialogue')).to_contain_text('我能读到')
            expect(page.locator('.demo-info')).to_contain_text('模拟家庭')
            voice('关掉客厅主灯。')
            expect(page.locator('.dialogue')).to_contain_text('已关闭')
            ask('主灯调到60%')
            expect(page.locator('.dialogue')).to_contain_text('60%')
            voice('再暗一点')
            expect(page.locator('.dialogue')).to_contain_text('50%')
            expect(page.locator('.lamp-reading strong')).to_have_text('50%')
            last = page.evaluate('window.said.at(-1)')
            ask('再说一遍')
            expect(page.get_by_label('对话内容')).to_have_value('')
            assert page.evaluate('window.said.at(-1)') == last
            ask('说慢一点')
            expect(page.locator('.dialogue')).to_contain_text('慢一点说')
            assert page.evaluate('window.said.at(-1)[1]') < last[1]
            page.get_by_title('停止本次朗读',exact=True).click()
            expect(page.get_by_title('停止本次朗读',exact=True)).to_have_count(0)
            ask('撤回控制权限')
            expect(page.locator('.demo-info')).to_contain_text('只读')
            click('恢复控制')
            click('确认恢复控制')
            expect(page.locator('.dialogue')).to_contain_text('已恢复控制权限')
            expect(page.locator('.lamp-reading strong')).to_have_text('50%')
            click('退出模拟')
            expect(page.locator('.demo-info')).to_contain_text('还没有接入设备')
            assert not errors, errors
            browser.close()
            print('Mobile pairing passed')
    finally:
        server.terminate()
        server.wait()
