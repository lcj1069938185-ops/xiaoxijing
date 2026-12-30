import {spawn} from 'node:child_process'
import {existsSync} from 'node:fs'
import {setTimeout as wait} from 'node:timers/promises'
import {fileURLToPath} from 'node:url'

process.chdir(fileURLToPath(new URL('../',import.meta.url)))
if(existsSync('.env'))process.loadEnvFile('.env')
const studio='http://127.0.0.1:'+(process.env.PORT||5180)
const agent='http://127.0.0.1:'+(process.env.AGENT_PORT||5181)
const children=[]
async function check(url,kind){
 try{
  const res=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(1000)})
  if(!res.ok)return false
  const s=await res.json()
  return kind==='studio'?s.devices?.length===106:s.list?.some(d=>d.id==='sensor.study_pm25')
 }catch{return false}
}
async function ensure(url,kind,file){
 if(await check(url,kind))return
 const child=spawn(process.execPath,['server/'+file],{stdio:'inherit',windowsHide:true})
 children.push(child)
 for(let i=0;i<30;i++){
  await wait(350)
  if(child.exitCode!==null)break
  if(await check(url,kind))return
 }
 throw Error(kind+' 启动失败，请核对依赖和端口。')
}
function stop(){for(const c of children)if(c.exitCode===null)c.kill()}
process.on('SIGINT',stop)
process.on('SIGTERM',stop)
try{
 if(!existsSync('dist/index.html'))throw Error('请先执行 npm ci 和 npm run build。')
 await ensure(studio+'/api/studio','studio','index.mjs')
 if(existsSync('../server/app.mjs')&&existsSync('../dist/index.html')){
   await ensure(agent+'/api/ha','agent','agent-demo.mjs')
   console.log('小栖测试版 '+agent)
 }else console.log('未找到同级小栖工程，工作台可单独使用。')
 console.log('家庭实验室 '+studio)
 if(process.platform==='win32'&&process.argv.includes('--open'))spawn('explorer.exe',[studio],{windowsHide:true,detached:true,stdio:'ignore'}).unref()
 if(children.length)console.log('保持此窗口运行。按 Ctrl+C 停止本次启动的服务。')
}catch(error){stop();console.error(error.message);process.exitCode=1}
