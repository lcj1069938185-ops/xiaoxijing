"""Run after npm run build. Temporary in-memory studio, Chromium via Python Playwright."""
from playwright.sync_api import sync_playwright, expect
from pathlib import Path
import json, struct, subprocess

server=subprocess.Popen(["node","--input-type=module","-e","""import {createStudio} from './server/index.mjs'
const app=createStudio({env:{}});app.listen(0,'127.0.0.1',()=>console.log(app.address().port))"""],stdout=subprocess.PIPE,text=True)
out=Path('exports')
out.mkdir(exist_ok=True)
try:
    url='http://127.0.0.1:'+server.stdout.readline().strip()
    with sync_playwright() as pw:
        b=pw.chromium.launch(args=['--enable-unsafe-swiftshader','--use-angle=swiftshader'])
        p=b.new_page(viewport={'width':1440,'height':900},device_scale_factor=1)
        errors=[]
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.on('console',lambda e:errors.append(e.text[:200]) if e.type=='error' else None)
        p.set_default_timeout(8000)
        p.goto(url+'/?lab',wait_until='load')
        def click(s):
            p.get_by_text(s,exact=True).first.click()
        def save(s):
            p.wait_for_timeout(650)
            p.screenshot(path=out/(s+'.png'))
        expect(p.locator('.entry')).to_have_count(106)
        expect(p.locator('.render canvas')).to_be_visible()
        save('2.5D')
        click('2D 平面')
        save('2D')
        expect(p.locator('.room-tag')).to_have_count(15)
        click('3D 漫游')
        save('3D')
        click('进入室内')
        save('室内')
        p.keyboard.press('w')
        click('退出漫游')
        click('图层')
        with p.expect_download(timeout=20000) as dl:
            click('导出 GLB')
        path=out/'光谷之家.glb'
        dl.value.save_as(path)
        binary=path.read_bytes()
        magic,version,size,jsize=struct.unpack('<4sIII',binary[:16])
        assert magic==b'glTF' and version==2 and len(binary)==size
        gltf=json.loads(binary[20:20+jsize])
        assert len([n for n in gltf['nodes'] if 'entity_id' in n.get('extras',{})])==106
        assert len(gltf['meshes'])>20
        print('GLB',len(binary),'bytes',len(gltf['meshes']),'meshes')
        click('2D 平面')
        p.locator('.room-tag',has_text='客厅').click()
        expect(p.locator('.entry')).to_have_count(16)
        switch=p.get_by_role('switch',name='客厅主灯')
        switch.click()
        expect(switch).not_to_be_checked()
        for mode in ['2.5D 轴测','3D 漫游','2D 平面','2.5D 轴测']:
            click(mode)
            expect(switch).not_to_be_checked()
            expect(p.locator('.room-picker')).to_have_text('客厅')
        click('观影')
        expect(p.get_by_role('switch',name='智能电视')).to_be_checked()
        expect(p.get_by_role('switch',name='落地窗帘')).not_to_be_checked()
        click('模拟事件')
        click('厨房烟雾报警')
        expect(p.locator('.alarm-bar')).to_be_visible()
        click('恢复传感器')
        expect(p.locator('.alarm-bar')).to_have_count(0)
        click('重置仿真家庭')
        click('确认重置')
        expect(switch).to_be_checked()
        click('录入新家')
        click('使用示例底图')
        board=p.locator('.cap-paper')
        expect(board).to_be_visible(timeout=12000)
        p.wait_for_timeout(300)
        r=board.bounding_box()
        def pt(x,z):
            return r['x']+r['width']*x,r['y']+r['height']*z
        p.mouse.move(*pt(.21,.55));p.mouse.down();p.mouse.move(*pt(.44,.8),steps=6);p.mouse.up()
        expect(p.locator('.cap-rect')).to_have_count(1)
        p.locator('.cap-mode').get_by_text('放物品').click()
        p.get_by_label('物品类型').select_option('light')
        p.get_by_label('物品名称').fill('客厅主灯')
        p.mouse.click(*pt(.33,.7))
        click('设备匹配')
        click('使用样板清单')
        expect(p.locator('.cap-content select')).to_have_value('light.living')
        click('三视图预览')
        expect(p.locator('.entry')).to_have_count(1)
        expect(p.get_by_role('switch',name='客厅主灯')).to_be_checked()
        click('编辑户型')
        expect(p.locator('.cap-rect')).to_have_count(1)
        p.get_by_title('返回',exact=True).click()
        click('样板家庭')
        expect(p.locator('.entry')).to_have_count(106)
        for width,height in [(390,844),(768,1024),(1280,720),(1920,1080)]:
            p.set_viewport_size({'width':width,'height':height})
            p.wait_for_timeout(230)
            assert p.evaluate('document.documentElement.scrollWidth <= innerWidth'),width
        assert not errors,errors[:3]
        b.close()
        print('Three views, device state, scenes, alert, capture and responsive checks passed.')
finally:
    server.terminate()
    server.wait()
