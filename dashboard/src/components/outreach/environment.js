// Bound for the lifetime of this page so delayed requests cannot cross workspaces.
export const sandbox=typeof window!=='undefined'&&new URLSearchParams(window.location.search).get('outreachMode')==='test';
export function switchMode(){
 const url=new URL(window.location.href);
 url.searchParams.set('portal','outreach');
 if(sandbox)url.searchParams.delete('outreachMode');
 else url.searchParams.set('outreachMode','test');
 window.location.replace(url)
}
