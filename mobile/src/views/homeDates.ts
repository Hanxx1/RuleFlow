const locale='zh-CN';
const dateOnly=/^\d{4}-\d{2}-\d{2}$/;
const offset=/(?:Z|[+-]\d{2}:\d{2})$/i;

function displayDate(day:string){
  const [year,month,date]=day.split('-').map(Number);
  return `${year}年${month}月${date}日`;
}

function localInstant(value:string,timeZone:string){
  if(!offset.test(value))return null;
  const date=new Date(value);
  if(!Number.isFinite(date.getTime()))return null;

  const parts=new Intl.DateTimeFormat(locale,{
    timeZone,year:'numeric',month:'2-digit',day:'2-digit',
    hour:'2-digit',minute:'2-digit',hourCycle:'h23',
  }).formatToParts(date);
  const fields=Object.fromEntries(parts.map(({type,value})=>[type,value]));
  return {day:`${fields.year}-${fields.month}-${fields.day}`,time:`${fields.hour}:${fields.minute}`};
}

export function displayDeadline(value:string|null|undefined,timeZone:string){
  if(!value)return '截止时间待核对';
  if(dateOnly.test(value)){
    const date=new Date(value);
    return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value
      ? `截止 ${displayDate(value)}` : '截止时间待核对';
  }
  const instant=localInstant(value,timeZone);
  return instant ? `截止 ${displayDate(instant.day)} ${instant.time}` : '截止时间待核对';
}

export function displayScheduledTime(value:string|null|undefined,timeZone:string,today:string){
  const instant=value?localInstant(value,timeZone):null;
  if(!instant)return null;
  const day=instant.day===today?'今日':displayDate(instant.day);
  return `${day} ${instant.time}`;
}
