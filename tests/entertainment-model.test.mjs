import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';

const source=readFileSync(new URL('../app/tools/vietnam-music/entertainment-model.ts',import.meta.url),'utf8');
const {outputText}=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}});
const model=import('data:text/javascript;base64,'+Buffer.from(outputText).toString('base64'));
test('URL and library model', async()=>{
 const m=await model;
 assert.equal(m.parseMedia('https://youtu.be/ycPd3nJW1nc?t=204').start,204);
 assert.equal(m.parseMedia('https://www.youtube.com/shorts/ycPd3nJW1nc').url,'https://www.youtube.com/watch?v=ycPd3nJW1nc');
 for(const url of ['javascript:alert(1)','https://user:pass@example.com/','https://127.0.0.1/x','https://localhost/x','http://[::1]/x'])assert.equal(m.parseMedia(url),null,url);
 assert.equal(m.parseMedia('https://example.com/a.mp4?token=abcd').kind,'media');
 assert.equal(m.parseMedia('https://www.youtube.com.bad.example/a').kind,'link');
 assert.ok(m.groupsAt([], 'russian').some(x=>x.name==='Hội thoại'));
 let d=m.emptyLibrary();
 d=m.changeLibrary(d,{type:'group',id:'custom-1',parent:'russian',name:'Bài cô giao riêng'});
 d=m.changeLibrary(d,{type:'save',url:'https://youtu.be/ycPd3nJW1nc',name:'Nga',group:'custom-1'});
 d=m.changeLibrary(d,{type:'save',url:'https://www.youtube.com/watch?v=ycPd3nJW1nc&t=30',name:'Nga',group:'film',later:true});
 const media=m.parseMedia('https://youtu.be/ycPd3nJW1nc');
 assert.equal(Object.keys(d.entries).length,1);
 assert.deepEqual(d.entries[media.url].groups,['custom-1','film']);
 d=m.changeLibrary(d,{type:'moment',url:media.url,id:'m1',label:'Hỏi đường',at:204,end:214,group:'custom-1'});
 d=m.changeLibrary(d,{type:'progress',url:media.url,at:205});
 assert.equal(d.entries[media.url].progress,205);
 assert.equal(d.entries[media.url].moments[0].end,214);
 assert.equal(m.lookup(d,'russian','hoi duong').length,1);
 assert.equal(m.lookup(d,'later','hoi duong').length,1);
 assert.throws(()=>m.changeLibrary(d,{type:'group',id:'custom-1',parent:'custom-1',name:'Cycle'}));
 assert.throws(()=>m.changeLibrary(d,{type:'moment',url:media.url,id:'bad',label:'Khoảng lỗi',at:300,end:100,group:'film'}));
});
test('suggests a topic only when a clear title signal exists',async()=>{
 const {suggestGroup}=await model;
 assert.equal(suggestGroup('Bài học Tiếng Nga: Hỏi đường'),'russian');
 assert.equal(suggestGroup('Trailer phim sinh tồn'),'action');
 assert.equal(suggestGroup('Clip 001'),'');
});
