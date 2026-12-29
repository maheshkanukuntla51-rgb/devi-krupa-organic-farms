// File selection checks complement the private bucket's server MIME/size restrictions.
export const documentBucket="business-documents";
export const documentKinds={organic:"Organic product certificate",fssai:"FSSAI certificate",registration:"Business registration",licence:"Other licence or permit",tax:"Tax records",insurance:"Insurance",farm_photo:"Farm photo",other:"Other business document"};
export const documentTypes={pdf:"application/pdf",jpg:"image/jpeg",png:"image/png",webp:"image/webp"};
export const documentLimit=10*1024*1024;
export function daysToExpiry(date,today){
 if(!date)return null;
 const end=Date.parse(date+"T00:00:00Z"),start=Date.parse(today+"T00:00:00Z");
 return Number.isFinite(end)&&Number.isFinite(start)?Math.round((end-start)/86400000):null;
}
export function documentStatus(doc,today){
 if(doc.archived_at)return {label:"Archived",tone:"neutral"};
 const days=daysToExpiry(doc.expires_on,today);
 if(days===null)return {label:"No expiry recorded",tone:doc.kind==="fssai"?"warn":"neutral"};
 if(days<0)return {label:"Expired "+Math.abs(days)+" day"+(days===-1?"":"s")+" ago",tone:"danger"};
 if(days===0)return {label:"Expires today",tone:"danger"};
 if(days<=7)return {label:"Expires in "+days+" day"+(days===1?"":"s"),tone:"danger"};
 if(days<=30)return {label:"Renew within 30 days · "+days+" days left",tone:"warn"};
 if(days<=60)return {label:"Renewal due in "+days+" days",tone:"warn"};
 return {label:"Expiry recorded · "+days+" days remaining",tone:"good"};
}
export function canPublish(d,today){
 return d?.kind==="fssai"&&!d.archived_at&&/^[0-9]{14}$/.test(d.reference_number||"")&&
  !!d.issued_on&&!!d.expires_on&&d.issued_on<=today&&d.expires_on>=today;
}
export function publicCertificate(row,today){
 if(!row?.visible||!/^\d{14}$/.test(row.license_number||"")||
   !/^\d{4}-\d{2}-\d{2}$/.test(row.issued_on||"")||!/^\d{4}-\d{2}-\d{2}$/.test(row.expires_on||"")||
   row.issued_on>today||row.expires_on<today)return null;
 const id=row.document_id;
 const validCopy=typeof id==="string"&&/^[0-9a-f-]{36}$/.test(id)&&typeof row.copy_path==="string"&&
  row.copy_path.startsWith("certificate-copy/"+id+"/")&&/^[0-9a-f-]{36}\.(pdf|jpg|png|webp)$/.test(row.copy_path.split("/").at(-1))&&
  row.copy_path.split("/").length===3;
 return {number:row.license_number,issued:row.issued_on,expires:row.expires_on,copy:validCopy?row.copy_path:null};
}
export async function inspectDocument(file){
 if(!file||file.size<5||file.size>documentLimit)throw Error("Select a PDF, JPEG, PNG or WebP file up to 10 MB.");
 const bytes=new Uint8Array(await file.slice(0,16).arrayBuffer());
 const starts=(...values)=>values.every((n,i)=>bytes[i]===n);
 const ascii=(pos,str)=>[...str].every((c,i)=>bytes[pos+i]===c.charCodeAt(0));
 let ext=starts(0xff,0xd8,0xff)?"jpg":starts(137,80,78,71,13,10,26,10)?"png":
  ascii(0,"RIFF")&&ascii(8,"WEBP")?"webp":ascii(0,"%PDF-")?"pdf":null;
 if(!ext||file.type&&file.type!=="application/octet-stream"&&file.type!==documentTypes[ext])
  throw Error("File content or format is unsupported. Use a genuine PDF, JPEG, PNG or WebP file.");
 return {ext,mime:documentTypes[ext]};
}
export function saveDocumentBlob(blob,filename){
 const url=URL.createObjectURL(blob),a=document.createElement("a");
 a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),30000);
}
