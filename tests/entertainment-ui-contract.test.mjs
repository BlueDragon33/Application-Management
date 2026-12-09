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
 assert.match(ui,/pauseForAccountLibrary/);
 assert.match(ui,/access=\{entertainmentAccess\}/);
 assert.match(page,/entertainmentAccess=\{updateEntertainment\}/);
 assert.match(ui,/!libraryPlaying&&<div className="vnm-stage"/);
 assert.match(ui,/youtubePlayer.current\?\.playVideo\(\)/);
 assert.match(ui,/<Entertainment/);
 for(const label of ['showModal','Lưu khoảnh khắc','Tạo nhóm','Mở nguồn gốc'])assert.ok(component.includes(label));
});
