/* CSV is reduced to this allowlist in the browser before a preview request.
   Free-text care notes, treatment schedules, and origin/release fields never travel. */
export const IMPORT_FIELDS = ['name','species','quantity','classification','record_type','wrmd_case','intake_date','housing','care_level'];
export const CLASSIFICATIONS = ['Rehabilitation','Permanent Ambassador'];
export const CARE_LEVELS = ['Unassigned','Green','Yellow','Red'];
export const CARE_LEVEL_LABELS = {Unassigned:'Needs review',Green:'Routine care',Yellow:'Extra checks',Red:'Close monitoring'};
export const RECORD_TYPES = ['Individual','Hatchling group','Group'];
export const MAX_IMPORT_ROWS = 200;
export const MAX_CSV_LENGTH = 80000;
const aliases = {
 name:'name', animal:'name', animal_name:'name', group_name:'name',
 species:'species', type:'species', quantity:'quantity', count:'quantity', number_of_animals:'quantity',
 care_level:'care_level', monitoring_level:'care_level', classification:'classification', care_classification:'classification', record_type:'record_type',
 wrmd_case:'wrmd_case', wrmd_case_number:'wrmd_case', intake_date:'intake_date',
 housing:'housing', current_housing:'housing', current_enclosure:'housing'
};
export function parseImportCSV(text) {
 if(typeof text!=='string'||text.length>MAX_CSV_LENGTH)throw Error('CSV must contain at most 80,000 characters.');
 text=text.replace(/^\uFEFF/,'');
 const records=[];let row=[],cell='',quoted=false,closed=false;
 const field=()=>{row.push(cell);cell='';closed=false;if(row.length>40)throw Error('CSV has more than 40 columns.');};
 const record=()=>{field();if(row.some(v=>v.trim()))records.push(row);row=[];if(records.length>MAX_IMPORT_ROWS+1)throw Error('Import at most 200 rows at a time.');};
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(quoted){if(c==='"'){if(text[i+1]==='"'){cell+='"';i++;}else{quoted=false;closed=true;}}else cell+=c;continue;}
  if(c==='"'){if(cell||closed)throw Error('Malformed CSV quote.');quoted=true;}
  else if(c===',')field();
  else if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;record();}
  else {if(closed)throw Error('Unexpected text after a quoted CSV field.');cell+=c;}
 }
 if(quoted)throw Error('CSV has an unclosed quoted field.');
 if(cell||row.length||closed)record();
 if(records.length<2)throw Error('CSV needs a header and at least one animal row.');
 const headers=records.shift().map(v=>v.trim().toLowerCase().replace(/[\s-]+/g,'_'));
 if(new Set(headers).size!==headers.length||headers.some(h=>!h))throw Error('CSV headers must be unique and nonempty.');
 const mapped=headers.map(h=>Object.hasOwn(aliases,h)?aliases[h]:null),used=mapped.filter(Boolean);
 if(new Set(used).size!==used.length)throw Error('Two CSV columns map to the same animal field.');
 if(!used.includes('name')||!used.includes('species'))throw Error('CSV requires name and species columns.');
 const rows=records.map((values,index)=>{
  if(values.length!==headers.length)throw Error('CSV row '+(index+2)+' has the wrong number of columns.');
  const animal={};mapped.forEach((key,i)=>{if(key)animal[key]=values[i].trim();});
  // No raw row or discarded column value is retained in the result.
  return {animal,source_row:index+2};
 });
 return {rows,ignored_columns:mapped.filter(k=>!k).length};
}
