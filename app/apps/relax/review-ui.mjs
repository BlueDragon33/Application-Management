export const accountStatuses = {pending:"Chờ duyệt", active:"Đang hiệu lực", expired:"Hết hạn", blocked:"Đã khóa"};

/** @template {Record<string, unknown>} T @param {T[]} rows @param {string} query @param {string} filter */
export function reviewRows(rows, query, filter){
 const term=query.trim().toLocaleLowerCase("vi");
 const matches=rows.filter(row=>{
  const status=String(row.status??"");
  return (!filter||status===filter)&&[row.email,row.subject,status,accountStatuses[status]]
   .some(v=>typeof v==="string"&&v.toLocaleLowerCase("vi").includes(term));
 });
 return [...matches.filter(row=>row.status==="pending"),...matches.filter(row=>row.status!=="pending")];
}

/** @param {string} days @param {Date} [now] */
export function presetExpiry(days,now=new Date()){
 if(days!=="7"&&days!=="30")return "";
 const d=new Date(now.getTime());
 d.setDate(d.getDate()+Number(days));
 const pad=n=>String(n).padStart(2,"0");
 return d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate())+"T"+pad(d.getHours())+":"+pad(d.getMinutes());
}
