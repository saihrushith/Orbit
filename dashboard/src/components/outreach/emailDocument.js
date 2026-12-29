import DOMPurify from 'dompurify';

// Parsing in a template keeps images inert until the sandbox's policy is active.
export function emailDocument(html,images){
 const template=document.createElement('template');
 template.innerHTML=html;
 const fragment=DOMPurify.sanitize(template.content,{
   RETURN_DOM_FRAGMENT:true,
   ALLOWED_TAGS:'style div section article header footer main aside address p span b strong i em u ins del s small big sup sub a img blockquote pre code br hr center font h1 h2 h3 h4 h5 h6 table caption colgroup col thead tbody tfoot tr th td ul ol li dl dt dd'.split(' '),
   ALLOWED_ATTR:'href src alt title width height align valign bgcolor background border cellspacing cellpadding colspan rowspan style class id color face size dir lang role'.split(' '),
   ALLOW_DATA_ATTR:false
 });
 let remote=false;
 for(const el of fragment.querySelectorAll('*')){
   if(el.tagName==='A'){
     const href=(el.getAttribute('href')||'').trim();
     if(/^(https?:\/\/|mailto:|tel:)/i.test(href)){
       el.setAttribute('target','_blank');
       el.setAttribute('rel','noopener noreferrer')
     }else el.removeAttribute('href')
   }else el.removeAttribute('href');
   for(const attr of ['src','background']){
     if(!el.hasAttribute(attr))continue;
     const url=el.getAttribute(attr).trim();
     if(/^data:image\/(png|jpe?g|gif|webp|avif);base64,/i.test(url))continue;
     if(/^https:\/\//i.test(url)){
       remote=true;
       if(images)continue
     }
     el.removeAttribute(attr)
   }
   if(/url\s*\(/i.test(el.getAttribute('style')||'')||el.tagName==='STYLE'&&/url\s*\(/i.test(el.textContent))remote=true
 }
 template.content.replaceChildren(fragment);
 const policy="default-src 'none'; base-uri 'none'; form-action 'none'; style-src 'unsafe-inline'; img-src data:"+(images?' https:':'');
 const source=`<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}"><meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width, initial-scale=1"><style>
 body{margin:0;padding:12px;background:#fff;color:#192736;font:15px/1.5 Arial,sans-serif;overflow-wrap:anywhere}
 img,table{max-width:100%}img{height:auto}img:not([src]){display:none}
 @media(max-width:640px){body{padding:4px}table,td,div{max-width:100%!important}table[width]{width:100%!important}img{max-width:100%!important;height:auto!important}}
 </style></head><body>${template.innerHTML}</body></html>`;
 return {remote,source}
}
