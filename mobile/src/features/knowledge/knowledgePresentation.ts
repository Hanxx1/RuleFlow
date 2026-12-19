export function documentTone(item:{id:string;reference?:{document_id?:string}}){
  // Keep different fragments of one document visually consistent.
  const id=item.reference?.document_id||item.id;
  let hash=0;
  for(const char of id) hash=(Math.imul(hash,31)+char.charCodeAt(0))>>>0;
  return ['teal','blue','purple'][hash%3];
}

export function highlightedText(text:string,query:string){
  const tokens=[...new Set(query.trim().split(/\s+/).filter(Boolean))];
  if(!tokens.length) return [{text,hit:false}];
  // Only mark literal matches. The search service can also return related text.
  const hits=new Uint8Array(text.length);
  for(const token of tokens){
    let start=text.indexOf(token);
    while(start!==-1){
      hits.fill(1,start,start+token.length);
      start=text.indexOf(token,start+token.length);
    }
  }
  const parts=[];
  let start=0;
  for(let i=1;i<=text.length;i++){
    if(hits[i]!==hits[start]){
      parts.push({text:text.slice(start,i),hit:Boolean(hits[start])});
      start=i;
    }
  }
  return parts;
}
