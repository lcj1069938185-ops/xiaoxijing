"""Optional UI smoke test using a throwaway server, a simulated camera and no personal data."""
from playwright.sync_api import sync_playwright, expect
import subprocess

server = subprocess.Popen(['node', '--input-type=module', '-e',
    """import {buildApp} from './server/app.mjs'; const server=buildApp().listen(0,'127.0.0.1',()=>console.log(server.address().port))"""],
    stdout=subprocess.PIPE, text=True)
try:
    port = int(server.stdout.readline())
    with sync_playwright() as p:
        browser = p.chromium.launch(args=['--enable-unsafe-swiftshader','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
        page = browser.new_page(viewport={'width':1280,'height':720})
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(f'http://127.0.0.1:{port}', wait_until='load')
        expect(page.get_by_label('对话内容')).to_be_editable()
        page.set_default_timeout(15000)
        def click(s):
            page.get_by_text(s, exact=True).first.click()
        def send(s):
            field = page.get_by_label('对话内容')
            field.fill(s)
            field.press('Enter')
        def answer(s):
            expect(page.locator('.dialogue p')).to_contain_text(s)
        def close():
            page.get_by_title('关闭',exact=True).click()
        send('情境体验')
        page.get_by_text("书房空气变差").click()
        answer('86')
        send('好')
        answer('2 档')
        send('情境体验')
        page.get_by_text('客厅降温').click()
        click('先不用')
        answer('不会再提醒')
        send('情境体验')
        page.get_by_text('清晨还在睡觉').click()
        click('以后自动遮光')
        answer('自动遮光')
        send('情境体验')
        page.get_by_text('恢复日常读数').click()
        answer('恢复正常')
        send('我要看电影')
        answer('客厅主灯亮度 15%')
        send('把空调调到 26 度')
        answer('26°C')
        send('再调低 1 度')
        answer('25°C')
        send('对话记录')
        page.get_by_text('MCP · 2 次调用').first.click()
        expect(page.get_by_text('run_scene',exact=False).first).to_be_visible()
        close()
        send('查看预设')
        page.locator('.sheet .menu-row').filter(has_text='回家模式').click()
        answer('回家模式已执行')
        send('修改偏好与权限')
        page.get_by_placeholder('例如，小林').fill('悠悠')
        page.get_by_role('switch',name='允许 AI 控制设备').click()
        click('保存设置')
        expect(page.get_by_role('status')).to_have_text('AI 上下文已保存')
        click('家庭总览')
        expect(page.locator('h1').last).to_contain_text('悠悠')
        click('卧室')
        expect(page.locator('.tile')).to_have_count(2)
        click('床头灯')
        page.locator('.dialog input').press('End')
        click('应用设置')
        expect(page.locator('.tile').first).to_contain_text('100%')
        click('场景联动')
        click('执行场景')
        click('操作记录')
        expect(page.locator('.logs')).to_contain_text('回家模式')
        click('返回小栖')
        send('打开客厅主灯')
        answer('仅允许查询')
        send('三维空间')
        expect(page.get_by_role('dialog', name='三维空间')).to_be_visible()
        try:
            expect(page.locator('.space-view canvas')).to_be_visible(timeout=45000)
        except AssertionError:
            print('Space errors', errors, page.locator('body').inner_text()[-400:], flush=True)
            raise
        close()
        send('视线跟随')
        click('开启摄像头')
        expect(page.get_by_title('关闭摄像头')).to_be_visible()
        page.wait_for_timeout(1400)
        page.get_by_title('关闭摄像头').click()
        page.set_viewport_size({'width':390,'height':844})
        send('家里有哪些设备开着？')
        answer('悠悠')
        send('对话记录')
        click('清空对话')
        for width,height in [(320,640),(390,844),(820,1024),(1024,768),(1280,720),(1440,900),(1920,1080)]:
            page.set_viewport_size({'width':width,'height':height})
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), width
            assert page.locator('.talkbox').bounding_box()['y'] + 50 <= height
        assert not errors, errors
        print('Browser smoke passed')
        browser.close()
finally:
    server.terminate()
    server.wait()


