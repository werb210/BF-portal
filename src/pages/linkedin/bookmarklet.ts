// BF_PORTAL_LINKEDIN_CAPTURE_v1 - the "Save to Boreal CRM" bookmark. Todd opens a LinkedIn profile himself and
// clicks it; it reads only the page he is looking at and opens the portal's save window with what it found.
// It never opens other pages or runs in the background.
export function captureScript(): string {
  return `(()=>{try{
const T=s=>(s||'').replace(/\\s+/g,' ').trim();
if(!/linkedin\\.com\\/in\\//.test(location.href)){alert('Open a LinkedIn profile first, then click Save to Boreal CRM.');return;}
const h=document.querySelector('main h1')||document.querySelector('h1');
const top=h?h.closest('section')||h.parentElement:null;
const name=T(h&&h.innerText);
const headline=T(top&&(top.querySelector('.text-body-medium')||{}).innerText);
let loc='';if(top){for(const e of top.querySelectorAll('span.text-body-small, .text-body-small')){const x=T(e.innerText);if(/,/.test(x)&&!/connection|follower|contact info/i.test(x)){loc=x;break;}}}
let company='';const b=document.querySelector('button[aria-label^="Current company"],a[aria-label^="Current company"]');
if(b)company=T(b.getAttribute('aria-label').replace(/^Current company:\\s*/i,'').replace(/\\.?\\s*Click.*$/i,''));
let title='';const ex=document.getElementById('experience');const sec=ex?ex.closest('section'):null;
if(sec){const li=sec.querySelector('li');if(li){const sp=[...li.querySelectorAll('span[aria-hidden="true"]')].map(e=>T(e.innerText)).filter(Boolean);
if(sp.length){if(sp[1]&&/\\b(yrs?|mos?)\\b/.test(sp[1])&&!/·.*(Full|Part|Self|Contract)/i.test(sp[1])){if(!company)company=sp[0];const n=li.querySelector('li span[aria-hidden="true"]');title=T(n&&n.innerText);}
else{title=sp[0];if(!company&&sp[1])company=T(sp[1].split(' · ')[0]);}}}}
const d={url:location.href.split('?')[0],name,headline,location:loc,company,title};
window.open('ORIGIN/linkedin-capture#'+encodeURIComponent(JSON.stringify(d)),'borealcapture','width=560,height=720');
}catch(e){alert('Save to Boreal CRM could not read this page: '+e.message);}})()`;
}

export function bookmarkletHref(origin: string): string {
  return "javascript:" + encodeURIComponent(captureScript().replace("ORIGIN", origin));
}
