/* Vet follow-up flags and the Red/Yellow case summary for an apprentice.
   The vet's phone and email stay on this device (localStorage), never in the database.
   Texts and emails open in the caregiver's own Messages or Mail app; Careboard sends nothing. */
export function createFollowUp({api,html,toast,openModal,closeModal,refresh,actor,findAnimal,animals,displayDate}){
 const get=key=>{try{return localStorage.getItem(key)||'';}catch{return '';}};
 const put=(key,value)=>{try{value?localStorage.setItem(key,value):localStorage.removeItem(key);}catch{}};
 const vetPhone=()=>get('serc_careboard_vet_phone'),vetEmail=()=>get('serc_careboard_vet_email');
 let summary=null,summaryDays=14;
 const message=a=>`Hi, this is SERC. ${a.name} (${a.species}${a.quantity>1?`, ${a.quantity} animals`:''}) needs a vet consult: ${a.vet_reason||'please call back'}. Care level: ${a.care_level}.`;
 const flagged=()=>animals().filter(a=>a.vet_status).sort((a,b)=>(a.vet_status==='needed'?0:1)-(b.vet_status==='needed'?0:1)||(a.vet_flagged_on||'').localeCompare(b.vet_flagged_on||''));
 function smsLink(a){return `sms:${encodeURIComponent(vetPhone())}?&body=${encodeURIComponent(message(a))}`;}
 function mailLink(a){return `mailto:${encodeURIComponent(vetEmail())}?subject=${encodeURIComponent('SERC vet consult: '+a.name)}&body=${encodeURIComponent(message(a)+'\n\nThank you,\n'+actor())}`;}
 function vetPill(a){return a.vet_status?`<span class="pill vet-pill ${a.vet_status}">${a.vet_status==='needed'?'⚕ Needs vet':'⚕ Vet contacted'}</span>`:'';}
 function vetCard(){
  const list=flagged();if(!list.length)return '';
  const needed=list.filter(a=>a.vet_status==='needed').length;
  return `<section class="vet-card" aria-labelledby="vet-card-title"><div class="vet-head"><div><h2 id="vet-card-title">⚕ Vet follow-up</h2><p>${needed?`${needed} ${needed===1?'animal needs':'animals need'} the vet contacted.`:'Everyone flagged has been contacted. Close each one once the vet has answered.'}${!vetPhone()&&!vetEmail()?' Add the vet\'s phone or email in Settings to text or email in one tap.':''}</p></div></div><div class="vet-list">${list.map(a=>`<article class="vet-row"><div class="vet-info"><button class="table-link priority-name" data-action="view-animal" data-id="${html(a.id)}">${html(a.name)}</button> ${vetPill(a)}<p>${html(a.vet_reason)}</p><small>${html(a.species)} · flagged ${html(displayDate(a.vet_flagged_on))}${a.vet_contacted_on?` · contacted ${html(displayDate(a.vet_contacted_on))}`:''}</small></div><div class="vet-actions">${vetPhone()?`<a class="btn small" href="${html(smsLink(a))}">Text vet</a>`:''}${vetEmail()?`<a class="btn small" href="${html(mailLink(a))}">Email vet</a>`:''}${!vetPhone()&&!vetEmail()?`<button class="btn small" data-action="vet-copy" data-id="${html(a.id)}">Copy message</button>`:''}${a.vet_status==='needed'?`<button class="btn small primary" data-action="vet-contacted" data-id="${html(a.id)}">Mark contacted</button>`:''}<button class="btn small" data-action="vet-clear" data-id="${html(a.id)}">Done</button></div></article>`).join('')}</div></section>`;
 }
 function vetButton(a){return a.vet_status?`<button class="btn" data-action="vet-flag" data-id="${html(a.id)}">⚕ Edit vet note</button>`:`<button class="btn" data-action="vet-flag" data-id="${html(a.id)}">⚕ Flag for vet</button>`;}
 function flagForm(id){const a=findAnimal(id);if(!a)return;
  openModal(a.vet_status?'Vet follow-up':'Flag for vet',`${a.name} · ${a.species}`,`<form id="vet-form" data-id="${html(id)}"><div class="form-group wide"><label class="form-label" for="vet-reason">WHY THE VET IS NEEDED *</label><textarea class="textarea" id="vet-reason" required maxlength="500" rows="3" placeholder="e.g. Swollen left eye, not eating for 3 days">${html(a.vet_reason||'')}</textarea><p class="field-help">This goes on Today until someone closes it, and into the text or email to the vet. Don't include where the animal was found.</p></div></form>`,
   `<button class="btn" data-action="close-modal">Cancel</button>${a.vet_status?`<button class="btn" data-action="vet-clear" data-id="${html(id)}">Close follow-up</button>`:''}<button class="btn primary" data-action="vet-save" data-id="${html(id)}">${a.vet_status?'Save':'Flag for vet'}</button>`);}
 async function vet(id,action,reason){await api('/animals/'+encodeURIComponent(id)+'/vet',{method:'POST',body:JSON.stringify({action,recorded_by:actor(),...(reason!==undefined?{reason}:{})})});}
 // Summary for an apprentice
 async function loadSummary(){summary=null;drawSummary();try{summary=await api('/summaries/red-yellow?days='+summaryDays);}catch(e){toast(e.message,true);}drawSummary();}
 function drawSummary(){const body=document.querySelector('#summary-body');if(body)body.innerHTML=summaryBody();}
 function summaryBody(){return `<label class="form-label" for="summary-days">CARE HISTORY TO INCLUDE</label><select class="field" id="summary-days" style="max-width:220px">${[7,14,30].map(d=>`<option value="${d}" ${d===summaryDays?'selected':''}>Last ${d} days</option>`).join('')}</select>${summary?`<p class="small-note" style="margin:12px 0 6px">${summary.count} Red and Yellow ${summary.count===1?'case':'cases'}. Contact details and caregiver names are left out.</p><pre class="summary-preview">${html(summary.text)}</pre>`:'<p class="small-note" role="status" style="margin-top:12px">Preparing the summary…</p>'}`;}
 function openSummary(){
  const share=typeof navigator.canShare==='function';
  openModal('Red & Yellow cases summary','A teaching summary of current Red and Yellow animals, their care and what happened recently.',`<div id="summary-body">${summaryBody()}</div><p class="field-help">It leaves Careboard once you send it. Share only with SERC team members.</p>`,
   `<button class="btn" data-action="summary-copy">Copy text</button><button class="btn" data-action="summary-email">✉ Email</button>${share?'<button class="btn" data-action="summary-share">Share PDF…</button>':''}<button class="btn primary" data-action="summary-pdf">↓ Download PDF</button>`);
  loadSummary();
 }
 async function summaryBlob(){const r=await api('/summaries/red-yellow.pdf?days='+summaryDays);return r.blob();}
 const fileName=()=>`SERC_Red_Yellow_Cases_${summary?.today||'today'}.pdf`;
 async function action(name,el){
  const id=el?.dataset?.id;
  switch(name){
   case 'vet-flag':flagForm(id);return true;
   case 'vet-save':{const reason=document.querySelector('#vet-reason')?.value.trim();if(!reason)throw Error('Say briefly why the vet is needed.');await vet(id,'flag',reason);closeModal();toast('Flagged for vet. It shows on Today until closed.');await refresh();return true;}
   case 'vet-contacted':await vet(id,'contacted');toast('Marked as contacted.');await refresh();return true;
   case 'vet-clear':if(!confirm('Close this vet follow-up? It is recorded in care history.'))return true;await vet(id,'clear');closeModal();toast('Vet follow-up closed.');await refresh();return true;
   case 'vet-copy':{const a=findAnimal(id);try{await navigator.clipboard.writeText(message(a));toast('Message copied. Paste it into a text or email to the vet.');}catch{toast('Copy failed.',true);}return true;}
   case 'save-vet-contact':{const phone=document.querySelector('#vet-phone').value.trim(),email=document.querySelector('#vet-email').value.trim();if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw Error('That email address doesn\'t look right.');put('serc_careboard_vet_phone',phone.replace(/[^\d+]/g,''));put('serc_careboard_vet_email',email);toast('Vet contact saved on this device.');return true;}
   case 'open-summary':openSummary();return true;
   case 'summary-copy':if(!summary)return true;try{await navigator.clipboard.writeText(summary.text);toast('Summary copied.');}catch{toast('Copy failed. Select the text and copy it yourself.',true);}return true;
   case 'summary-email':{if(!summary)return true;let text=summary.text;
    // Mail apps cut off very long mailto links; past this, send the PDF instead.
    if(text.length>6000)text=text.slice(0,6000)+'\n\n…The summary is longer than an email link allows. Download the PDF and attach it for the rest.';
    location.href=`mailto:?subject=${encodeURIComponent('SERC Red and Yellow cases, '+summary.today)}&body=${encodeURIComponent(text)}`;return true;}
   case 'summary-pdf':{const blob=await summaryBlob(),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=fileName();document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);toast('Summary PDF downloaded.');return true;}
   case 'summary-share':{const file=new File([await summaryBlob()],fileName(),{type:'application/pdf'});if(!navigator.canShare?.({files:[file]})){toast('This browser can\'t share files. Download the PDF and attach it to an email.',true);return true;}try{await navigator.share({files:[file],title:'SERC Red and Yellow cases'});}catch(e){if(e.name!=='AbortError')toast('Sharing didn\'t work. Download the PDF instead.',true);}return true;}
  }
  return false;
 }
 function change(el){if(el.id==='summary-days'){summaryDays=Number(el.value)||14;loadSummary();return true;}return false;}
 function settingsView(){return `<div class="divider"></div><h2>Vet contact</h2><p>Used for the Text vet and Email vet buttons. Saved on this device only, not in Careboard.</p><div class="form-grid"><div class="form-group"><label class="form-label" for="vet-phone">VET MOBILE NUMBER</label><input class="field" id="vet-phone" type="tel" value="${html(vetPhone())}" maxlength="20"></div><div class="form-group"><label class="form-label" for="vet-email">VET EMAIL</label><input class="field" id="vet-email" type="email" value="${html(vetEmail())}" maxlength="120"></div></div><div class="stack" style="margin-top:12px"><button class="btn primary" data-action="save-vet-contact">Save vet contact</button></div>`;}
 return {vetCard,vetPill,vetButton,action,change,settingsView,message};
}
