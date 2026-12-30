"""Browser acceptance against two temporary loopback services. Never writes a user's household."""
from playwright.sync_api import sync_playwright,expect
from tempfile import TemporaryDirectory
import subprocess, json
from pathlib import Path
with TemporaryDirectory() as temp:
 server=subprocess.Popen(['node','--input-type=module','-e',"""
 import {createStudio} from './server/index.mjs'
 import {demoEnv} from './server/agent-demo.mjs'
 import {buildApp} from '../server/app.mjs'
 const server=createStudio({file:process.argv[1]})
 server.listen(0,'127.0.0.1',()=>{
 const port=server.address().port,app=buildApp(demoEnv(port))
 const agent=app.listen(0,'127.0.0.1',()=>{app.locals.hub.start(app.locals.sync);console.log(port,agent.address().port)})
 })
 """,str(Path(temp)/'state.json')],stdout=subprocess.PIPE,text=True)
 try:
  port,agent=server.stdout.readline().split()
  url='http://127.0.0.1:'+port
  with sync_playwright() as pw:
   b=pw.chromium.launch(args=['--enable-unsafe-swiftshader','--use-angle=swiftshader'])
   p=b.new_page(viewport={'width':1440,'height':900})
   errors=[]
   p.on('pageerror',lambda err:errors.append(str(err)))
   p.on('console',lambda msg:errors.append(msg.text[:160]) if msg.type=='error' else None)
   p.set_default_timeout(12000)
   def click(s):
    p.get_by_text(s,exact=True).first.click()
   def snap(n):
    p.wait_for_timeout(1400)
    p.screenshot(path='exports/'+n+'.png')
   p.goto(url)
   snap('设计首页')
   click('看房与装修'); click('体验光谷之家毛坯')
   expect(p.locator('.costbar')).to_contain_text('¥0')
   click('硬装'); click('白橡木地板')
   assert '¥0' not in p.locator('.costbar').inner_text()
   click('家具')
   snap('家具库')
   click('双人布艺沙发')
   expect(p.get_by_label('商品名称')).to_have_value('双人布艺沙发')
   p.locator('.ed-scroll .ed-border').filter(has_text='旋转').click()
   expect(p.locator('.ed-scroll')).to_contain_text('90°')
   p.get_by_title('撤销').click()
   p.get_by_title('重做').click()
   click('预算')
   extra=p.get_by_label('施工、运输及其他费用（元）')
   extra.fill('500');extra.press('Enter')
   expect(p.locator('.ed-scroll')).to_contain_text('双人布艺沙发')
   click('空间');click('划分房间');p.get_by_label('新房间名称').fill('游戏区')
   p.get_by_label('分隔方向').select_option('d')
   p.get_by_label('原房间保留长度（米）').fill('3.4')
   click('确认分隔')
   expect(p.get_by_label('当前房间')).to_have_value('游戏区')
   p.get_by_title('撤销').click()
   p.on('dialog',lambda d:d.accept())
   click('自然原木')
   click('3D 漫游');click('进入室内')
   snap('试住')
   click('退出漫游')
   p.get_by_title('切换深色').click()
   click('2.5D 轴测')
   snap('深色装修')
   click('项目首页')
   click('还原已入住的家');click('体验已布置样板')
   expect(p.locator('.bind').first).to_be_visible()
   click('交付方案');click('确认发布给测试版小栖')
   expect(p.locator('.ed-modal')).to_contain_text('已发布家庭空间')
   data=p.request.get(url+'/api/space').json()
   assert len([i for i in data['items'] if 'entityId' in i])==106
   assert 'price' not in str(data) and 'photos' not in str(data)
   q=p.request.post('http://127.0.0.1:'+agent+'/api/chat',data={'text':'客厅主灯在哪里？'}).json()
   print(q.get('answer'))
   assert '图纸' in q.get('answer','')
   p.goto(url+'/?map')
   light=p.locator('[id="bind-light.living"] button').last
   expect(light).to_contain_text('82%')
   light.click()
   expect(light).to_contain_text('0%')
   assert p.request.get(url+'/api/studio').json()['devices'][0]['value']==0
   p.goto(url)
   click('我的项目')
   expect(p.locator('.manage .project-link')).to_have_count(2)
   for w,h in [(390,844),(768,1024),(1280,720)]:
    p.set_viewport_size({'width':w,'height':h})
    assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
   assert not errors,errors[:3]
   print('Designer smoke passed')
   b.close()
 finally:
  server.terminate()
  server.wait()

