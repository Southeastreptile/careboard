/* FICTIONAL example of the prepared "current walkthrough" checklist.
   The real roster lives in private/current-roster.js, which is git-ignored.
   `npm run setup` copies this file there when no private copy exists. */
const entries=[
 ['Example Clover','Eastern box turtle',1,'Individual','Permanent Ambassador','Turtle room · Bin 1'],
 ['Example Pip','Eastern box turtle',1,'Individual','Rehabilitation','Turtle room · Bin 2'],
 ['Example Moss','Red-eared slider',1,'Individual','Rehabilitation','Aquatic room · Tank 1'],
 ['Example hatchlings 1-3','Eastern box turtle hatchlings',3,'Hatchling group','Rehabilitation','Turtle room · Hatchling bin','Fictional group for testing.']
];
const redNames=new Set(['Example Pip']);
const yellowNames=new Set(['Example Moss']);
export function currentRoster(){return {
 source:'Example walkthrough (fictional)',
 notice:'Fictional example data. Replace private/current-roster.js with a reviewed roster to use this import source.',
 rows:entries.map(([name,species,quantity=1,record_type='Individual',classification='Rehabilitation',housing='Turtle room',review_note=''],i)=>({source_row:i+1,review_note,animal:{name,species,quantity,record_type,classification,housing,care_level:redNames.has(name)?'Red':yellowNames.has(name)?'Yellow':'Green'}}))
};}
