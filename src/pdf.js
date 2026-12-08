// Lightweight PDF export built for Cloudflare Workers, without external dependencies.
// Uses standard Helvetica and ASCII-safe substitutions for reliable text rendering.
const ascii = x => String(x ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^\x20-\x7e\n]/g,'?');
const esc = x => ascii(x).replace(/\\/g,'\\\\').replace(/\(/g,'\\(').replace(/\)/g,'\\)');
function wrap(s, max=95) {
  const result=[];
  for (const part of ascii(s).split('\n')) {
    if (!part) { result.push(''); continue; }
    let line='';
    for (const word of part.split(/\s+/)) {
      if (!word) continue;
      if (line && (line.length + word.length + 1) > max) { result.push(line); line=''; }
      if (word.length>max) { if (line){result.push(line);line='';} for(let i=0;i<word.length;i+=max)result.push(word.slice(i,i+max)); }
      else line += (line?' ':'')+word;
    }
    if(line)result.push(line);
  }
  return result;
}
export function closingPdf(animal, closing, events) {
  const lines=[];
  const add=(label,value)=>{ for(const line of wrap(`${label}: ${value||'Not recorded'}`)) lines.push(line); };
  lines.push('SERC CAREBOARD - ACTIVE CARE CLOSING REPORT','For manual WRMD entry','');
  add('Animal',animal.name);add('Species',animal.species);add('Quantity',animal.quantity);
  add('WRMD case',animal.wrmd_case);add('Intake date',animal.intake_date);
  add('Final disposition',closing.disposition);add('Disposition date',closing.disposition_date);
  lines.push('','CLOSING NOTES');
  lines.push(...wrap(closing.closing_notes||'No closing notes recorded.'));
  lines.push('','CARE EVENTS ('+events.length+')');
  for (const ev of events) {
    lines.push('');
    lines.push(...wrap(`${ev.occurred_at} | ${ev.category} | ${ev.recorded_by} | ${ev.source}`));
    lines.push(...wrap(ev.detail));
  }
  if (!events.length) lines.push('No Careboard care events recorded.');
  lines.push('','WRMD is the permanent record. No collection or release location is stored in Careboard.');
  return textPdf(lines);
}
// Plain text lines to a paged Courier PDF.
export function textPdf(lines, footer='SERC Careboard') {
  const pageLength=52;
  const pages=[];
  for(let i=0;i<lines.length;i+=pageLength) pages.push(lines.slice(i,i+pageLength));
  if(!pages.length) pages.push([]);
  const objects=[];
  const addObject=s=>{objects.push(s);return objects.length;};
  const catalogId=addObject('');
  const pagesId=addObject('');
  const fontId=addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>');
  const pageIds=[];
  for(let index=0; index<pages.length; index++){
    const content=['BT','/F1 9 Tf','46 748 Td','12 TL'];
    for(const text of pages[index]) content.push(`(${esc(text)}) Tj`, 'T*');
    content.push('ET','BT','/F1 8 Tf','46 30 Td',`(${esc(footer)}  -  Page ${index+1} of ${pages.length}) Tj`,'ET');
    const stream=content.join('\n')+'\n';
    const streamId=addObject(`<< /Length ${new TextEncoder().encode(stream).length} >>\nstream\n${stream}endstream`);
    const pageId=addObject(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${streamId} 0 R >>`);
    pageIds.push(pageId);
  }
  objects[catalogId-1]=`<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId-1]=`<< /Type /Pages /Kids [${pageIds.map(x=>x+' 0 R').join(' ')}] /Count ${pageIds.length} >>`;
  let pdf='%PDF-1.4\n';const positions=[0];
  for(let i=0;i<objects.length;i++){positions.push(pdf.length);pdf+=`${i+1} 0 obj\n${objects[i]}\nendobj\n`;}
  const xref=pdf.length;
  pdf+=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n`;
  for (const pos of positions.slice(1)) pdf+=String(pos).padStart(10,'0')+' 00000 n \n';
  pdf+=`trailer\n<< /Size ${objects.length+1} /Root ${catalogId} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}
export { wrap };
