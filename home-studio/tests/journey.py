"""New visitor and migration checks. Uses an isolated Chromium context."""
from playwright.sync_api import sync_playwright, expect
from pathlib import Path
import tempfile, json, subprocess
with tempfile.TemporaryDirectory() as temp:
 server=subprocess.Popen(['node','--input-type=module','-e',"""
 import {createStudio} from './server/index.mjs'
 const server=createStudio({file:process.argv[1],env:{}})
 server.listen(0,'127.0.0.1',()=>console.log(server.address().port))
 """,str(Path(temp)/'state.json')],stdout=subprocess.PIPE,text=True)
 try:
  base='http://127.0.0.1:'+server.stdout.readline().strip()
  with sync_playwright() as pw:
   b=pw.chromium.launch(args=['--enable-unsafe-swiftshader','--use-angle=swiftshader'])
   p=b.new_page(viewport={'width':1440,'height':900})
   p.set_default_timeout(12000)
   errors=[]
   p.on('pageerror',lambda e:errors.append(str(e)))
   def click(s):
    p.get_by_text(s,exact=True).first.click()
   def shot(s):
    p.wait_for_timeout(1250)
    p.screenshot(path='exports/'+s+'.png')
   def close():
    p.get_by_title('关闭窗口').click()
   p.goto(base+'/?welcome')
   expect(p.locator('.intro-copy')).to_contain_text('从你的家开始')
   original=p.url
   assert 'workspace=' in original
   shot('新用户首页')
   click('毛坯')
   click('精装')
   click('看房与装修')
   p.get_by_label('项目名称（可选）').fill('第一套住宅')
   click('体验光谷之家毛坯')
   expect(p.locator('h1')).to_have_text('第一套住宅')
   click('平面拖拽')
   p.get_by_label('当前房间').select_option('主卧')
   p.wait_for_timeout(600)
   width=p.get_by_label('面宽',exact=True)
   w=float(width.input_value())
   box=p.get_by_title('拖动调整东侧').bounding_box()
   x=box['x']+box['width']/2
   y=box['y']+box['height']/2
   p.mouse.move(x,y);p.mouse.down();p.mouse.move(x-11,y,steps=6);p.mouse.up()
   p.wait_for_timeout(300)
   assert float(width.input_value())<w
   p.get_by_title('撤销').click()
   assert float(width.input_value())==w
   click('调整墙体与门窗')
   click('东侧')
   shot('门窗编辑')
   click('锁定编辑')
   expect(p.get_by_text('添加开口',exact=True)).to_have_count(0)
   click('已锁定')
   click('调整墙体与门窗')
   click('自然原木')
   click('预算')
   p.locator('summary').filter(has_text='施工范围').click()
   expect(p.get_by_label('电梯厅',exact=False).first).not_to_be_checked()
   initial=p.locator('.costbar b').inner_text()
   click('方案与版本')
   p.get_by_label('版本备注').fill('调整地板前')
   click('保存版本')
   expect(p.locator('.history-row').first).to_contain_text('调整地板前')
   p.get_by_label('新方案名称').fill('暖色备选')
   click('另存方案')
   expect(p.locator('.home-title')).to_contain_text('暖色备选')
   click('暖调胡桃木')
   assert p.locator('.costbar b').inner_text()!=initial
   click('方案与版本')
   click('对比两套方案')
   expect(p.locator('.compare-hint')).to_contain_text('方案 B 比 A')
   p.wait_for_timeout(2850)
   shot('方案对比')
   close()
   click('方案与版本')
   p.locator('.history-row').first.get_by_text('恢复',exact=True).click()
   expect(p.locator('.costbar b')).to_have_text(initial)
   click('项目首页')
   click('看房与装修')
   p.get_by_label('项目名称（可选）').fill('第二套住宅')
   click('体验光谷之家毛坯')
   p.reload()
   click('我的项目')
   expect(p.locator('.project-section')).to_have_count(2)
   expect(p.locator('.manage .project-link')).to_have_count(3)
   p.get_by_title('归档方案').first.click()
   expect(p.locator('.manage .project-link')).to_have_count(2)
   click('已归档')
   p.get_by_title('恢复归档').click()
   close()
   plans=p.evaluate("JSON.parse(localStorage.getItem(Object.keys(localStorage).find(s=>s.endsWith('.library'))))")
   assert len(plans)==3
   one=next(iter(plans.values()))['plan']
   p.evaluate("p=>localStorage.setItem('qj.plans',JSON.stringify({buy:p}))",one)
   p.goto(base+'/')
   click('我的项目')
   expect(p.locator('.manage .project-link')).to_have_count(1)
   assert p.evaluate("JSON.parse(localStorage.getItem('qj.plans')).buy.name")=='第一套住宅'
   p.goto(base+'/?welcome')
   assert p.url!=original
   expect(p.locator('.intro-copy')).to_contain_text('从你的家开始')
   click('还原已入住的家')
   click('录入自己的户型')
   expect(p.locator('.cap-empty')).to_be_visible()
   p.get_by_title('返回',exact=True).click()
   p.set_viewport_size({'width':390,'height':844})
   shot('手机首次体验')
   assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
   assert not errors,errors[:3]
   b.close()
   print('New user / wall drag / protected edge / budget / history / copy / compare / restore / archive / old project / mobile passed')
 finally:
  server.terminate()
  server.wait()
