import {test} from 'node:test';
import assert from 'node:assert/strict';
import {titleFromFilename,prepareInfographic,MAX_BYTES} from '../assets/infographic-upload.mjs';
test('titles are inferred without extensions and stay within the API limit',()=>{
 assert.equal(titleFromFilename('Season_6-War_Merit.png'),'Season 6 War Merit');
 assert.equal(titleFromFilename(''), 'Infographic');
 assert.equal(titleFromFilename('x'.repeat(100)+'.jpg').length,80);
});
test('small originals are kept unchanged; oversized PDFs get a useful error',async()=>{
 const small=new File(['test'],'guide.png',{type:'image/png'});
 assert.equal(await prepareInfographic(small),small);
 const pdf=new File([new Uint8Array(MAX_BYTES+1)],'guide.pdf',{type:'application/pdf'});
 await assert.rejects(prepareInfographic(pdf),/Compress the PDF/);
});

test('large images are converted without changing resolution when compression fits',async()=>{
 const file=new File([new Uint8Array(MAX_BYTES+1)],'guide.png',{type:'image/png'});
 const oldBitmap=globalThis.createImageBitmap,oldDocument=globalThis.document;
 let drawn,closed=false;
 const canvas={getContext:()=>({drawImage:(_image,x,y,width,height)=>{drawn=[x,y,width,height];}}),toBlob:cb=>cb(new Blob(['compressed'],{type:'image/webp'}))};
 globalThis.createImageBitmap=async()=>({width:2400,height:3200,close:()=>{closed=true;}});
 globalThis.document={createElement:()=>canvas};
 try{
  const result=await prepareInfographic(file);
  assert.equal(result.name,'guide.webp');assert.equal(result.type,'image/webp');
  assert.ok(result.size<MAX_BYTES);assert.deepEqual(drawn,[0,0,2400,3200]);assert.equal(closed,true);
 }finally{globalThis.createImageBitmap=oldBitmap;globalThis.document=oldDocument;}
});
