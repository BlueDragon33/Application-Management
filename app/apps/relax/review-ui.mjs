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


// Views share the same source; these helpers affect display only.
/** @template {Record<string, unknown>} T @param {T[]} rows */
export function recentPending(rows){return rows.filter(row=>row.status==="pending").slice(0,4);}
/** @param {unknown} value */
export function deviceKindLabel(value){
 switch(value){case "desktop":return "Máy tính";case "phone":return "Điện thoại";case "tablet":return "Máy tính bảng";default:return "Không xác định";}
}
/** @param {unknown} value */
export function auditActionLabel(value){
 switch(value){case "account-grant":return "Cấp quyền / gia hạn";case "account-block":return "Khóa tài khoản";default:return typeof value==="string"&&value?value:"Không xác định";}
}


// The Worker challenges before routing any mutation. Retry only an
// explicitly unapplied command, once, and only after server-verified MFA.
/** @template T @param {() => Promise<T>} send @param {(setupRequired: boolean) => Promise<boolean>} authenticate
 * @returns {Promise<{kind:"complete",value:T}|{kind:"cancelled"}>}
 */
export async function runRelaxCommand(send,authenticate){
 try{return {kind:"complete",value:await send()};}
 catch(error){
  if(!(error instanceof Error)||!("data" in error)||!error.data||typeof error.data!=="object"
    ||!("code" in error.data)||error.data.code!=="STEP_UP_REQUIRED"
    ||!("applied" in error.data)||error.data.applied!==false)throw error;
  const setup="authenticatorSetupRequired" in error.data&&error.data.authenticatorSetupRequired===true;
  if(!await authenticate(setup))return {kind:"cancelled"};
  return {kind:"complete",value:await send()};
 }
}
