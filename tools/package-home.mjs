import {readFileSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

// Keep script scopes and execution order. The embedded entry avoids dozens of synchronous rawfile reads.
const site=fileURLToPath(new URL('../entry/src/main/resources/rawfile/site/',import.meta.url));
const read=name=>readFileSync(path.join(site,name),'utf8').replace(/\r\n?/g,'\n');
const hashes=[];
let html=read('index.html').replace(/<script(?: defer)? src="([^"]+)"><\/script>/g,(_,name)=>{
  const source=read(name).replace(/<\/script/gi,'<\\/script');
  hashes.push("'sha256-"+createHash('sha256').update(source).digest('base64')+"'");
  return '<script>'+source+'</script>';
}).replace(/<link rel="stylesheet" href="([^"]+)">/g,(_,name)=>{
  const css=read(name).replace(/url\((['"]?)([^)'"]+)\1\)/g,(match,quote,resource)=>
    /^(?:data:|#|\/|https?:)/i.test(resource)?match:'url('+quote+path.posix.join(path.posix.dirname(name),resource)+quote+')');
  return '<style>'+css+'</style>';
});
html=html.replace("script-src 'self' resource:;", "script-src 'self' resource: "+hashes.join(' ')+';');
writeFileSync(path.join(site,'home.html'),html);
