export const MAX_BYTES=3*1024*1024;
export const MAX_BATCH=10;
export function titleFromFilename(name){
 const stem=String(name||'').replace(/\.[^.]+$/,'').replace(/[_-]+/g,' ').replace(/\s+/g,' ').trim().slice(0,80);
 return stem||'Infographic';
}
const encode=(canvas,quality)=>new Promise(resolve=>canvas.toBlob(resolve,'image/webp',quality));
async function decodeImage(file){
 if(typeof createImageBitmap==='function'){try{return await createImageBitmap(file);}catch{}}
 const url=URL.createObjectURL(file);
 try{const image=new Image();image.src=url;await image.decode();return image;}finally{URL.revokeObjectURL(url);}
}
export async function prepareInfographic(file){
 if(!file||!file.size)throw Error('Choose a non-empty file.');
 if(file.size<=MAX_BYTES)return file;
 if(file.type==='application/pdf'||/\.pdf$/i.test(file.name))throw Error('PDF is larger than 3 MB. Compress the PDF before uploading.');
 if(!/^image\/(png|jpeg|webp)$/.test(file.type)&&!/\.(png|jpe?g|webp)$/i.test(file.name))throw Error('Choose a PNG, JPG, WebP or PDF.');
 let bitmap;
 try{
  bitmap=await decodeImage(file);
  const canvas=document.createElement('canvas');
  const context=canvas.getContext('2d');
  if(!context)throw Error();
  const initial=Math.min(1,6000/Math.max(bitmap.width,bitmap.height));
  // Preserve the image dimensions first; reduce resolution only if required.
  for(const scale of [initial,initial*.85,initial*.7,initial*.55]){
   canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
   context.drawImage(bitmap,0,0,canvas.width,canvas.height);
   for(const quality of [.96,.9,.84,.76]){
    const blob=await encode(canvas,quality);
    if(blob?.type==='image/webp'&&blob.size<=MAX_BYTES)return new File([blob],file.name.replace(/\.[^.]+$/,'')+'.webp',{type:'image/webp'});
   }
  }
 }catch{}finally{bitmap?.close?.();}
 throw Error('Could not compress this image under 3 MB. Try a smaller copy.');
}
