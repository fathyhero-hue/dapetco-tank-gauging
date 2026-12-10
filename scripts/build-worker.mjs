import {readdir,readFile,writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
const root=new URL('../dist/',import.meta.url)
const brand=['index.html','app.webmanifest','dapetco.png','dapetco.webp','favicon.png','icon-192.png','icon-512.png','maskable.png','apple-touch.png']
const assets=await readdir(new URL('assets/',root))
if(assets.some(name=>!/^[-\w.]+\.(js|css|woff2?)$/.test(name)))throw Error('Unexpected build asset')
const files=[...brand,...assets.sort().map(n=>'assets/'+n)]
const template=await readFile(new URL('./worker-template.js',import.meta.url),'utf8')
const hash=createHash('sha256').update(template)
for(const path of files) hash.update(path).update(await readFile(new URL(path,root)))
const version='1.5-'+hash.digest('hex').slice(0,16)
await writeFile(new URL('sw.js',root),template.replace('__VERSION__',version).replace('"__FILES__"',JSON.stringify(files)))
console.log(version,files.length,'offline assets')
