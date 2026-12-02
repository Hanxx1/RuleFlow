import type {Course} from './clientWorkspace';
import {parseTimetableText,validateCourse} from './timetable';

const fields=['weekday','startTime','endTime','startWeek','endWeek','parity'] as const;
function sameRule(a:Course,b:Course){
  return fields.every(field=>a[field]===b[field]);
}
type Kind='added'|'changed'|'unchanged'|'ambiguous'|'missing';
export type ImportRow={kind:Kind; source:Course; before?:Course; draft:Course; options?:Stored[]};
type Stored={course:Course; source:Course};

function matched(source:Course,{course,source:baseline}:Stored):ImportRow {
  const draft={...source,id:course.id,evidence:{...source.evidence,id:course.evidence.id},
    cancelledDates:[...course.cancelledDates]};
  // Keep manually corrected intervals together so a new endpoint cannot invert one.
  if(course.weekday!==baseline.weekday)draft.weekday=course.weekday;
  if(course.startTime!==baseline.startTime || course.endTime!==baseline.endTime){
    draft.startTime=course.startTime;
    draft.endTime=course.endTime;
  }
  if(course.startWeek!==baseline.startWeek || course.endWeek!==baseline.endWeek){
    draft.startWeek=course.startWeek;
    draft.endWeek=course.endWeek;
  }
  if(course.parity!==baseline.parity)draft.parity=course.parity;
  return {kind:sameRule(source,baseline)?'unchanged':'changed',source,before:course,draft};
}

export function previewImport(saved:Course[],incoming:Course[]):ImportRow[]{
  if(!incoming.length)return [];
  const {semesterStart,semesterEnd}=incoming[0];
  const available:Stored[]=[];
  for(const course of saved){
    if(course.semesterStart!==semesterStart || course.semesterEnd!==semesterEnd)continue;
    // Existing imports already retain the original source line, including legacy records.
    const source=parseTimetableText(course.evidence.text,semesterStart,semesterEnd).courses[0];
    available.push({course,source:source?.title===course.title ? source : course});
  }
  const rows:ImportRow[]=[];
  for(const title of new Set([...incoming.map(c=>c.title),...available.map(s=>s.source.title)])){
    const remaining=available.filter(s=>s.source.title===title);
    const distinct:Course[]=[];
    for(const c of incoming.filter(c=>c.title===title)){
      if(!distinct.some(other=>sameRule(c,other)))distinct.push(c);
    }
    const unmatched:Course[]=[];
    for(const c of distinct){
      const matches=remaining.filter(s=>sameRule(c,s.source));
      if(matches.length===1){
        rows.push(matched(c,matches[0]));
        remaining.splice(remaining.indexOf(matches[0]),1);
      }else unmatched.push(c);
    }
    const hasExistingTitle=available.some(item=>item.course.title===title);
    for(const source of unmatched){
      rows.push({
        kind:hasExistingTitle?'ambiguous':'added',
        source, draft:{...source},
        options:hasExistingTitle ? remaining : undefined,
      });
    }
    if(!unmatched.length){
      for(const old of remaining)rows.push({kind:'missing',source:old.source,before:old.course,draft:old.course});
    }
  }
  return rows;
}

// An unresolved row leaves every saved meeting untouched.
export function chooseMeeting(row:ImportRow,choice:string):ImportRow {
  const {source,options}=row;
  if(!options)throw Error('此课次无需选择');
  if(!choice)return {kind:'ambiguous',source,options,draft:{...source}};
  if(choice==='new')return {kind:'added',source,options,draft:{...source}};
  const target=options.find(item=>item.course.id===choice);
  if(!target)throw Error('请重新选择要替换的课次');
  return {...matched(source,target),kind:'changed',options};
}

export function hasImportChange(row:ImportRow){
  return row.kind==='added' || row.kind==='changed' ||
    (row.kind==='unchanged' && !!row.before && !sameRule(row.before,row.draft));
}
export function applyImport(saved:Course[],rows:ImportRow[]){
  const next=[...saved];
  const targets=new Set<string>();
  for(const row of rows.filter(hasImportChange)){
    if(targets.has(row.draft.id))throw Error('同一课次只能替换一次，请重新选择');
    targets.add(row.draft.id);
    validateCourse(row.draft);
    const index=next.findIndex(c=>c.id===row.draft.id);
    if(index<0)next.push(row.draft);
    else next[index]=row.draft;
  }
  return next;
}
