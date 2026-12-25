// Codes that carry a career to another device. The code never leaves the two
// browsers: the server receives one hash to find it and the key sealed with
// another. Letters that look like digits are accepted as those digits.
const ALPHABET='0123456789ABCDEFGHJKMNPQRSTVWXYZ',LENGTH=12;
const ERRORS={
 'no-career':'Aún no hay progreso que llevar. Juega un vuelo primero.',
 code:'El código no es válido, ya se usó o caducó. Crea otro en el dispositivo donde tienes tu progreso.',
};
export function makeCode(random=crypto.getRandomValues(new Uint8Array(LENGTH))){
 return Array.from(random,n=>ALPHABET[n%32]).join('').replace(/(.{4})(?=.)/g,'$1-');
}
export function readCode(text){
 const code=String(text).toUpperCase().replace(/[\s-]/g,'').replace(/O/g,'0').replace(/[IL]/g,'1');
 return code.length===LENGTH&&[...code].every(c=>ALPHABET.includes(c))?code:null;
}
const digest=async text=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)));
const hex=bytes=>Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join('');
const lookupOf=async code=>hex(await digest('orbita:career-code:'+code));
// The key has the same size as the hash, and each code is used once.
async function seal(key,code){
 const pad=await digest('orbita:career-seal:'+code);
 return hex(pad.map((n,i)=>n^parseInt(key.slice(i*2,i*2+2),16)));
}
async function call(body,request){
 let res;
 try{res=await request('/api/career',{method:'POST',mode:'same-origin',cache:'no-store',headers:{'content-type':'application/json'},body:JSON.stringify(body)});}
 catch{throw Error('No se pudo conectar. Inténtalo de nuevo.');}
 if(res.ok)return res.json();
 const {error}=await res.json().catch(()=>({}));
 throw Error(ERRORS[error]??'No se pudo completar. Inténtalo de nuevo.');
}
export async function shareCareer({id,key},request=fetch){
 const shown=makeCode(),code=readCode(shown);
 await call({op:'share',id,key,lookup:await lookupOf(code),sealed:await seal(key,code)},request);
 return shown;
}
export async function redeemCareer(text,request=fetch){
 const code=readCode(text);
 if(!code)throw Error('El código tiene 12 letras y números. Revísalo.');
 const {id,sealed,name}=await call({op:'redeem',lookup:await lookupOf(code)},request);
 return {career:{id,key:await seal(sealed,code)},name};
}
