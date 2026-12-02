const vm=require('vm'),fs=require('fs');
let pass=0,fail=0;const t=(n,c)=>{c?pass++:(fail++,console.log('FAIL',n))};
// settings.js
const ctx={chrome:{},console};vm.createContext(ctx);
vm.runInContext(fs.readFileSync('settings.js','utf8')+';this.M=ALB_merge;this.D=ALB_DEFAULTS;',ctx);
const M=ctx.M,D=ctx.D;
t('defaults speed',D.speed===1.5&&D.quality==='1080p'&&D.volume===80&&D.captionsMode==='off'&&D.allowManual===true);
t('merge empty',JSON.stringify(M({}))===JSON.stringify(D));
const o=M({speed:9,volume:500,quality:'8k',subColor:'red;}',subBgOpacity:-5,evil:1,loop:'yes',skipIntroSec:30});
t('invalid dropped',o.speed===1.5&&o.quality==='1080p'&&o.subColor==='#FFFFFF'&&!('evil' in o)&&o.loop===false);
t('clamp',o.volume===100&&o.subBgOpacity===0&&o.skipIntroSec===30);
t('valid',M({speed:2,subColor:'#aabbcc',captionLang:'hi'}).speed===2&&M({subColor:'#aabbcc'}).subColor==='#aabbcc');
// page.js with mock player
const calls=[];
const player={classList:{contains:()=>false},
 getVideoData:()=>({video_id:'abc',title:'T'}),getAvailableQualityLevels:()=>['hd720','large','medium','tiny','auto'],
 setPlaybackQualityRange:(a)=>calls.push(['range',a]),setPlaybackQuality:(a)=>calls.push(['q',a]),
 _r:1,setPlaybackRate(r){this._r=r},getPlaybackRate(){return this._r},_v:50,setVolume(v){this._v=v},getVolume(){return this._v},_m:true,mute(){this._m=true},unMute(){this._m=false},isMuted(){return this._m},
 getOption:(m,o)=>o==='tracklist'?[{languageCode:'hi',kind:'asr'},{languageCode:'en'},{languageCode:'hi'}]:(player._t||{}),setOption(m,o,v){this._t=v},loadModule(){},unloadModule(){}};
let handler;const posted=[];
const w={addEventListener:(e,f)=>{handler=f},postMessage:(m)=>posted.push(m)};
const pc={window:w,document:{getElementById:()=>player,querySelector:()=>player},location:{origin:'https://www.youtube.com'},console};pc.window.window=w;vm.createContext(pc);
vm.runInContext(fs.readFileSync('page.js','utf8'),pc);
const req=(cmd,args)=>{handler({data:{source:'ALBATROSS_CS',id:1,cmd,args:JSON.stringify(args)}});return JSON.parse(posted.pop().result)};
t('info',req('info',{}).videoId==='abc');
let r=req('setQuality',{label:'1080p'});t('quality closest lower',r.target==='hd720'&&calls.some(c=>c[1]==='hd720'));
r=req('setQuality',{label:'360p'});t('quality exact',r.target==='medium');
t('auto skipped',req('setQuality',{label:'auto'}).skipped===true);
t('rate verified',req('setRate',{rate:1.25}).verified===true);
r=req('setVolume',{volume:80,mute:false});t('volume',r.volume===80&&r.muted===false);
r=req('captions',{mode:'on',lang:'hi',preferManual:true,autoSelect:false});t('captions prefer manual hi',r.verified&&!r.auto&&r.lang==='hi');
r=req('captions',{mode:'on',lang:'fr',preferManual:true,autoSelect:false});t('captions unavailable lang untouched',r.unavailable===true);
r=req('captions',{mode:'on',lang:'fr',preferManual:true,autoSelect:true});t('captions fallback only if enabled',r.ok&&r.verified);
t('unknown cmd',req('nope',{}).ok===false);
console.log(`${pass} passed, ${fail} failed`);process.exit(fail?1:0)
