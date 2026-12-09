import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
test('Legacy entry is retained and integrated with the popup player',()=>{
 const root=new URL('../app/tools/vietnam-music/',import.meta.url);
 const page=read(new URL('page.tsx',root),'utf8');
 const ui=read(new URL('presentation.tsx',root),'utf8');
 const component=read(new URL('entertainment.tsx',root),'utf8');
 assert.match(page,/requireChatGPTUser\("\/tools\/vietnam-music"\)/);
 assert.match(page,/initialProgram/);
 assert.match(ui,/function selectSong|const selectSong/);
 assert.match(ui,/<Entertainment/);
 for(const label of ['showModal','Lưu khoảnh khắc','Tạo nhóm','Mở nguồn gốc'])assert.ok(component.includes(label));
});

test('Appearance is scoped to the entertainment root without remounting the player',()=>{
 const root=new URL('../app/tools/vietnam-music/',import.meta.url);
 const ui=read(new URL('presentation.tsx',root),'utf8');
 const picker=read(new URL('entertainment-theme.tsx',root),'utf8');
 const css=read(new URL('entertainment-theme.css',root),'utf8');
 assert.match(ui,/useEntertainmentTheme\(storageScope\)/);
 assert.match(ui,/data-ent-theme=\{appearance.theme\}/);
 assert.match(ui,/<EntertainmentThemePicker/);
 assert.doesNotMatch(ui,/key=\{appearance.theme\}/);
 assert.match(picker,/localStorage.setItem\(key,value\)/);
 assert.match(picker,/aria-pressed=\{theme===t.id\}/);
 assert.match(css,/\.vnm-root\[data-ent-theme\] \.ent-panel/);
 assert.match(css,/\.vnm-root\[data-ent-theme\] \.vnm-stage/);
});
test('Five appearance presets are valid, isolate account storage, and meet text contrast',async()=>{
 const ts=(await import('typescript')).default;
 const root=new URL('../app/tools/vietnam-music/',import.meta.url);
 const {outputText}=ts.transpileModule(read(new URL('entertainment-theme-model.ts',root),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}});
 const model=await import('data:text/javascript;base64,'+Buffer.from(outputText).toString('base64'));
 const {entertainmentThemes:themes,readEntertainmentTheme:readTheme,entertainmentThemeStorageKey:key,entertainmentThemeVariables:variables}=model;
 assert.deepEqual(themes.map(t=>t.id),['golden','cinema','jade','wine','ivory']);
 assert.equal(readTheme(null),'golden');
 assert.equal(readTheme('invalid'),'golden');
 assert.notEqual(key('account-a'),key('account-b'));
 const luminance=hex=>{
  const [r,g,b]=hex.slice(1).match(/.{2}/g).map(s=>parseInt(s,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
  return .2126*r+.7152*g+.0722*b;
 };
 const ratio=(a,b)=>{const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
 for(const t of themes){
  assert.equal(readTheme(t.id),t.id);
  assert.equal(variables(t)['--et-accent'],t.accent);
  for(const [a,b] of [[t.text,t.bg],[t.text,t.surface],[t.text,t.raised],[t.muted,t.surface],[t.muted,t.raised],[t.accent,t.surface],[t.onActive,t.active]])assert.ok(ratio(a,b)>=4.5,t.id+' '+a+' '+b+' '+ratio(a,b));
 }
});
