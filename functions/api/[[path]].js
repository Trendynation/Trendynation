
const districts = ["ঢাকা", "ফরিদপুর", "গাজীপুর", "গোপালগঞ্জ", "কিশোরগঞ্জ", "মাদারীপুর", "মানিকগঞ্জ", "মুন্সিগঞ্জ", "নারায়ণগঞ্জ", "নরসিংদী", "রাজবাড়ী", "শরীয়তপুর", "টাঙ্গাইল", "জামালপুর", "ময়মনসিংহ", "নেত্রকোনা", "শেরপুর", "বগুড়া", "জয়পুরহাট", "নওগাঁ", "নাটোর", "চাঁপাইনবাবগঞ্জ", "পাবনা", "রাজশাহী", "সিরাজগঞ্জ", "দিনাজপুর", "গাইবান্ধা", "কুড়িগ্রাম", "লালমনিরহাট", "নীলফামারী", "পঞ্চগড়", "রংপুর", "ঠাকুরগাঁও", "বরগুনা", "বরিশাল", "ভোলা", "ঝালকাঠি", "পটুয়াখালী", "পিরোজপুর", "বান্দরবান", "ব্রাহ্মণবাড়িয়া", "চাঁদপুর", "চট্টগ্রাম", "কক্সবাজার", "কুমিল্লা", "ফেনী", "খাগড়াছড়ি", "লক্ষ্মীপুর", "নোয়াখালী", "রাঙামাটি", "হবিগঞ্জ", "মৌলভীবাজার", "সুনামগঞ্জ", "সিলেট", "বাগেরহাট", "চুয়াডাঙ্গা", "যশোর", "ঝিনাইদহ", "খুলনা", "কুষ্টিয়া", "মাগুরা", "মেহেরপুর", "নড়াইল", "সাতক্ষীরা"];
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const clean=(s,n=200)=>String(s??'').trim().slice(0,n);
const integer=n=>Number.isSafeInteger(Number(n))&&Number(n)>=0&&Number(n)<=1000000;
const statuses=['অপেক্ষমাণ','নিশ্চিত','ShopBase-এ পাঠানো হয়েছে','ডেলিভারি চলছে','সম্পন্ন','বাতিল'];
async function authorized(request,env){
 if(!env.ADMIN_TOKEN || env.ADMIN_TOKEN.length<24)return false;
 const given=request.headers.get('Authorization')?.replace(/^Bearer /,'')||'';
 const hash=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
 const a=await hash(given),b=await hash(env.ADMIN_TOKEN);let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];return diff===0;
}
export async function onRequest({request,env,params}){
 try{
 if(!env.DB)return reply({error:'ডেটাবেস কনফিগার করা হয়নি'},503);
 const url=new URL(request.url),path=(params.path||[]).join('/'),method=request.method;
 if(!['GET','POST','PUT','DELETE'].includes(method))return reply({error:'Method not allowed'},405);
 if(method!=='GET' && request.headers.get('Origin') && request.headers.get('Origin')!==url.origin)return reply({error:'অননুমোদিত উৎস'},403);
 const db=env.DB;
 if(method==='GET'&&path==='products'){
 const {results}=await db.prepare('SELECT id,name,category,description,price,image,sizes,colors FROM products WHERE active=1 ORDER BY id DESC').all();return reply(results);
 }
 if(method==='GET'&&path==='settings'){const s=await db.prepare("SELECT value FROM settings WHERE key='shop'").first();return reply(s?JSON.parse(s.value):{});}
 if(method==='POST'&&path==='track'){const b=await request.json();if(!Number.isSafeInteger(Number(b.id))||!/^[-a-f0-9]{36}$/.test(String(b.tracking||'')))return reply({error:'ট্র্যাকিং তথ্য ভুল'},400);const o=await db.prepare('SELECT status,created FROM orders WHERE id=? AND tracking=?').bind(Number(b.id),b.tracking).first();return o?reply(o):reply({error:'অর্ডার পাওয়া যায়নি'},404);}
 if(method==='POST'&&path==='orders'){
 const b=await request.json();if(!districts.includes(b.district)||!/^01[3-9][0-9]{8}$/.test(clean(b.phone,20))||!clean(b.customer)||!clean(b.upazila)||!clean(b.address)||!Array.isArray(b.items)||b.items.length<1||b.items.length>30)return reply({error:'নাম, বৈধ মোবাইল, জেলা, ঠিকানা ও পণ্য দিন।'},400);
 const ids=[...new Set(b.items.map(x=>Number(x.id)))];if(ids.some(x=>!Number.isSafeInteger(x)||x<1))return reply({error:'পণ্য সঠিক নয়'},400);
 const {results}=await db.prepare(`SELECT id,name,price,sizes,colors FROM products WHERE active=1 AND id IN (${ids.map(()=>'?').join(',')})`).bind(...ids).all();let total=0,items=[];
 for(const x of b.items){const p=results.find(p=>p.id===Number(x.id)),q=Number(x.quantity),size=clean(x.size,50),color=clean(x.color,50);if(!p||!Number.isInteger(q)||q<1||q>10||(p.sizes&&!p.sizes.split(',').includes(size))||(p.colors&&!p.colors.split(',').includes(color)))return reply({error:'পণ্য, সাইজ বা পরিমাণ সঠিক নয়'},400);total+=p.price*q;items.push({id:p.id,name:p.name,price:p.price,quantity:q,size,color});}
 const row=await db.prepare("SELECT value FROM settings WHERE key='shop'").first(),s=JSON.parse(row.value),delivery=b.district==='ঢাকা'?s.dhaka:s.outside;
 const tracking=crypto.randomUUID();const result=await db.prepare('INSERT INTO orders(tracking,customer,phone,district,upazila,address,items,total,delivery) VALUES(?,?,?,?,?,?,?,?,?)').bind(tracking,clean(b.customer,100),clean(b.phone,20),b.district,clean(b.upazila,100),clean(b.address,500),JSON.stringify(items),total,delivery).run();return reply({id:result.meta.last_row_id,tracking,total,delivery},201);
 }
 if(!path.startsWith('admin/')||!await authorized(request,env))return reply({error:'অননুমোদিত বা অজানা অনুরোধ'},401);
 const sub=path.slice(6);
 if(method==='GET'&&sub==='check')return reply({ok:true});
 if(method==='GET'&&sub==='orders'){const {results}=await db.prepare('SELECT * FROM orders ORDER BY id DESC LIMIT 200').all();return reply(results);}
 if(method==='GET'&&sub==='products'){const {results}=await db.prepare('SELECT * FROM products ORDER BY id DESC').all();return reply(results);}
 if(method==='PUT'&&sub.startsWith('orders/')){const id=Number(sub.split('/')[1]),b=await request.json();if(!Number.isSafeInteger(id)||!statuses.includes(b.status))return reply({error:'অবস্থা সঠিক নয়'},400);await db.prepare('UPDATE orders SET status=? WHERE id=?').bind(b.status,id).run();return reply({ok:true});}
 if(sub==='products'&&(method==='POST'||method==='PUT')){
 const b=await request.json();if(!clean(b.name,150)||!integer(b.price)||!integer(b.cost)||Number(b.price)<1)return reply({error:'পণ্যের নাম ও বৈধ মূল্য দিন'},400);
 const image=clean(b.image,1000);if(image){try{if(new URL(image).protocol!=='https:')throw Error()}catch{return reply({error:'বৈধ HTTPS ছবির লিংক দিন'},400);}}
 const vals=[clean(b.name,150),clean(b.category,80)||'অন্যান্য',clean(b.description,2000),Number(b.cost),Number(b.price),image,clean(b.sizes,250),clean(b.colors,250),b.active===false?0:1];
 if(method==='POST')await db.prepare('INSERT INTO products(name,category,description,cost,price,image,sizes,colors,active) VALUES(?,?,?,?,?,?,?,?,?)').bind(...vals).run();
 else {const id=Number(b.id);if(!Number.isSafeInteger(id)||id<1)return reply({error:'ID ভুল'},400);await db.prepare('UPDATE products SET name=?,category=?,description=?,cost=?,price=?,image=?,sizes=?,colors=?,active=? WHERE id=?').bind(...vals,id).run();}
 return reply({ok:true});
 }
 if(method==='DELETE'&&sub.startsWith('products/')){const id=Number(sub.split('/')[1]);if(!Number.isSafeInteger(id)||id<1)return reply({error:'ID ভুল'},400);await db.prepare('UPDATE products SET active=0 WHERE id=?').bind(id).run();return reply({ok:true});}
 if(method==='PUT'&&sub==='settings'){const b=await request.json();if(!clean(b.name,100)||!integer(b.dhaka)||!integer(b.outside))return reply({error:'সেটিংস সঠিক নয়'},400);const s={name:clean(b.name,100),banner:clean(b.banner,300),dhaka:Number(b.dhaka),outside:Number(b.outside),contact:clean(b.contact,200)};await db.prepare("UPDATE settings SET value=? WHERE key='shop'").bind(JSON.stringify(s)).run();return reply({ok:true});}
 return reply({error:'পথ পাওয়া যায়নি'},404);
 }catch(e){return reply({error:'অনুরোধ সম্পন্ন হয়নি। ডেটাবেস ও কনফিগারেশন যাচাই করুন।'},500);}
}
