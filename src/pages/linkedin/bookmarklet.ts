// BF_PORTAL_LINKEDIN_CAPTURE_v1 - the "Save to Boreal CRM" bookmark. Todd opens a LinkedIn profile himself and
// clicks it; it reads only the page he is looking at and opens the portal's save window with what it found.
// It never opens other pages or runs in the background.
// BF_PORTAL_SALESNAV_CAPTURE_v1 (Todd 2026-12-13) - on a Sales Navigator results page it reads the people on that page
// (scrolling the results list so all of them show) and the save window saves them all.
export function captureScript(): string {
  // BF_PORTAL_LINKEDIN_CAPTURE_v2 - LinkedIn's December 2026 layout has no h1 and scrambled class names, so this reads
  // the page title for the name and the lines of the profile's top card (and the Experience section when it is there).
  return `(async()=>{try{
const T=s=>(s||'').replace(/\\s+/g,' ').trim();
if(/linkedin\\.com\\/sales\\/(search\\/people|lists\\/people)/.test(location.href)){
const sc=document.querySelector('#search-results-container')||document.scrollingElement;
for(let i=0;i<10;i++){sc.scrollTop+=sc.clientHeight||800;await new Promise(r=>setTimeout(r,350));}
const seen=new Set(),people=[];
for(const a of document.querySelectorAll('a[href*="/sales/lead/"]')){
const nm=T((a.innerText||'').replace(/\\s*·?\\s*(1st|2nd|3rd\\+?)\\s*$/,''));const u=a.href.split('?')[0];
if(!nm||nm.length>80||seen.has(u))continue;
const li=a.closest('li')||a.parentElement;const co=li.querySelector('a[href*="/sales/company/"]');const company=co?T(co.innerText):'';
const L=li.innerText.split('\\n').map(T).filter(Boolean);const after=L.slice(Math.max(0,L.indexOf(nm))+1).filter(x=>!/^·?\\s*(1st|2nd|3rd\\+?)$/.test(x)&&x!=='·');
const tl=after[0]||'';let title=tl;if(company&&tl.includes(company))title=T(tl.replace(company,'').replace(/[·\\s]+$/,''));
const loc=after.slice(1).find(x=>/,/.test(x)&&x.length<80&&!/year|month|About|mutual|Experience/i.test(x))||'';
seen.add(u);people.push({sales_url:u,name:nm,title,company,location:loc,headline:tl});}
if(!people.length){alert('No people were found on this page.');return;}
window.open('ORIGIN/linkedin-capture#'+encodeURIComponent(JSON.stringify({list:people,page:location.href.slice(0,1500)})),'borealcapture','width=760,height=760');return;}
if(!/linkedin\\.com\\/in\\//.test(location.href)){alert('Open a LinkedIn profile first, then click Save to Boreal CRM.');return;}
const name=T(document.title.replace(/^\\(\\d+\\)\\s*/,'').split(' | ')[0]);
const heads=[...document.querySelectorAll('main h1, main h2')];
const h=heads.find(x=>T(x.innerText)===name)||heads[0];
const top=h?(h.closest('section')||h.parentElement):null;
const lines=top?top.innerText.split('\\n').map(T).filter(Boolean):[];
const skip=x=>/^·/.test(x)||/^[\\d,+]+$/.test(x)||/^(1st|2nd|3rd\\+?)$/.test(x)||x===name||/^(Contact info|Message|Follow|Connect|More|Pending)$/.test(x)||/followers|connections|mutual connection/i.test(x);
const rest=lines.slice(Math.max(0,lines.indexOf(name))+1).filter(x=>!skip(x));
const headline=rest[0]||'';
const loc=rest.slice(1).find(x=>/,/.test(x)&&x.length<80)||'';
const after=loc?rest.slice(rest.indexOf(loc)+1):[];
let company=after.find(x=>!/universit|college|school|institute|academy/i.test(x))||'';
let title='';
const findEx=()=>[...document.querySelectorAll('h2,h3')].find(x=>T(x.textContent)==='Experience');
let ex=findEx();
if(!ex){const y=scrollY;scrollTo(0,1600);await new Promise(r=>setTimeout(r,1800));ex=findEx();scrollTo(0,y);}
if(ex){let c=ex;for(let i=0;i<6&&c.parentElement;i++){c=c.parentElement;if(c.innerText.split('\\n').length>4)break;}
const L=c.innerText.split('\\n').map(T).filter(Boolean);const k=L.indexOf('Experience');const a=L.slice(k+1);
if(a.length){if(a[1]&&/\\b(yrs?|mos?)\\b/.test(a[1])&&!/·\\s*(Full|Part|Self|Contract|Freelance|Intern)/i.test(a[1])){company=a[0];title=a[2]||title;}
else{title=a[0];if(a[1])company=T(a[1].split(' · ')[0]);}}}
if(!company){const m=headline.match(/(?:@| at )\\s*([^|·,]+)/i);if(m)company=T(m[1]);}
if(!title){title=T(headline.split(/\\s[|·•@]\\s?|\\s+at\\s+/i)[0]);}
const d={url:location.href.split('?')[0],name,headline,location:loc,company,title};
window.open('ORIGIN/linkedin-capture#'+encodeURIComponent(JSON.stringify(d)),'borealcapture','width=560,height=720');
}catch(e){alert('Save to Boreal CRM could not read this page: '+e.message);}})()`;
}

export function bookmarkletHref(origin: string): string {
  return "javascript:" + encodeURIComponent(captureScript().replace("ORIGIN", origin));
}
