/* FICTIONAL example of the prepared historical checklist.
   The real list lives in private/september-roster.js, which is git-ignored.
   `npm run setup` copies this file there when no private copy exists. */
const entries=[
 ['Example Fern','Eastern box turtle'],
 ['Example Basil','Slider'],
 ['Example ambassador','Eastern box turtle',1,'Individual','Fictional ambassador for testing.','Permanent Ambassador'],
 ['Example group 1-2','Slider hatchlings',2,'Hatchling group']
];
export function septemberRoster(){return {
 source:'Example historical checklist (fictional)',
 notice:'Fictional example data. Replace private/september-roster.js with a reviewed list to use this import source.',
 rows:entries.map(([name,species,quantity=1,record_type='Individual',review_note='',classification='Rehabilitation'],i)=>({
  source_row:i+1,review_note,animal:{name,species,quantity,record_type,classification}
 }))
};}
