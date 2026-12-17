const http=require("http"),fs=require("fs"),path=require("path"),crypto=require("crypto");
const PORT=process.env.PORT||3000;
const SUPA_URL=process.env.SUPABASE_URL,SUPA_KEY=process.env.SUPABASE_SERVICE_KEY;
let db={users:{},sessions:{},chat:[],listings:[]};
const hash=(s,salt)=>crypto.scryptSync(s,salt,32).toString("hex");
const tokHash=t=>crypto.createHash("sha256").update(t).digest("hex");
async function loadDb(){
 if(SUPA_URL&&SUPA_KEY){
  const r=await fetch(`${SUPA_URL}/rest/v1/shangmao_store?id=eq.main&select=data`,{headers:supaHeaders()});
  const rows=await r.json(); if(rows[0])db=rows[0].data;
 }else if(fs.existsSync("db.json"))db=JSON.parse(fs.readFileSync("db.json","utf8"));
 db.users??={};db.sessions??={};db.chat??=[];db.listings??=[];
}
function supaHeaders(){const h={apikey:SUPA_KEY,"Content-Type":"application/json",Prefer:"resolution=merge-duplicates"};
 if(!SUPA_KEY.startsWith("sb_secret_"))h.Authorization=`Bearer ${SUPA_KEY}`;return h}
let saveTimer=null;
function saveDb(){clearTimeout(saveTimer);saveTimer=setTimeout(async()=>{
 if(SUPA_URL&&SUPA_KEY){await fetch(`${SUPA_URL}/rest/v1/shangmao_store`,{method:"POST",headers:supaHeaders(),
  body:JSON.stringify({id:"main",data:db,updated_at:new Date().toISOString()})}).catch(()=>{})}
 else fs.writeFileSync("db.json",JSON.stringify(db));
},300)}
function daySeed(){const d=new Date(Date.now()+8*3600e3);return d.getUTCFullYear()*372+d.getUTCMonth()*31+d.getUTCDate()}
function price(m){let h=daySeed();for(const c of m.name)h=(h*31+c.charCodeAt(0))%9973;
 return Math.max(3,Math.round(m.basePrice*(0.7+(h%100)/100)))}
const NPCS=[{name:"沈萬三",emoji:"🧔"},{name:"胡雪巖",emoji:"🎩"},{name:"阿依莎",emoji:"🧕"},{name:"老掌櫃",emoji:"👴"}];
const NPC_GOODS=[["聚寶盆","🏺","招財進寶的寶盆"],["夜明珠","🔮","夜裡發光的寶珠"],["千里馬鞍","🐎","日行千里的馬鞍"],["絲綢錦袍","👘","織工精美的錦袍"],["靈丹妙藥","💊","包治百病的靈丹"],["黃金算盤","🧮","商人夢寐以求的算盤"],["異域香水","🌸","遠方運來的香水"],["玄鐵寶劍","⚔️","削鐵如泥的寶劍"]];
function npcListings(){
 const seed=Math.floor(Date.now()/3600e3);
 return NPCS.map((n,i)=>{
  const g=NPC_GOODS[(seed+i*3)%NPC_GOODS.length];
  const value=80+((seed*(i+7))%160);
  return {id:"npc_"+seed+"_"+i,npc:true,shopName:n.name+"（NPC）",emoji:n.emoji,
   product:{name:g[0],emoji:g[1],desc:g[2],value},price:Math.round(value*0.9)};
 });
}
function pub(u){return{username:u.username,shopName:u.shopName,theme:u.theme,money:u.money,guest:!!u.guest,
 materials:u.materials.map(m=>({...m,price:price(m)})),inv:u.inv,products:u.products,totalSold:u.totalSold||0}}
function auth(req){const t=(req.headers.authorization||"").replace("Bearer ","");
 const un=db.sessions[tokHash(t)];return un?db.users[un]:null}
function newSession(u){const t=crypto.randomBytes(24).toString("hex");db.sessions[tokHash(t)]=u.username;return t}
function cleanMats(mats){return (mats||[]).slice(0,5).map((m,i)=>({id:i,name:String(m.name||"材料").slice(0,10),
 emoji:String(m.emoji||"📦").slice(0,2),desc:String(m.desc||"").slice(0,30),
 basePrice:Math.max(5,Math.min(150,+m.basePrice||30)),rarity:String(m.rarity||"普通").slice(0,4)}))}
function makeUser(username,shopName,theme,mats,guest){
 const u={username,shopName:String(shopName).slice(0,12),theme:String(theme||"").slice(0,30),money:500,
 materials:cleanMats(mats),inv:{},products:[],guest:!!guest,totalSold:0,created:Date.now()};
 u.materials.forEach(m=>u.inv[m.id]=3);db.users[username]=u;
 db.chat.push({who:"系統",emoji:"📣",text:`🎉 「${u.shopName}」開張了！主題：${u.theme}`,at:Date.now()});
 return u;
}
function send(res,code,obj){res.writeHead(code,{"Content-Type":"application/json","Access-Control-Allow-Origin":"*",
 "Access-Control-Allow-Headers":"Content-Type,Authorization","Access-Control-Allow-Methods":"GET,POST,OPTIONS"});
 res.end(JSON.stringify(obj))}
const server=http.createServer(async(req,res)=>{
 if(req.method==="OPTIONS")return send(res,200,{});
 const url=new URL(req.url,"http://x");
 if(!url.pathname.startsWith("/api/")){
  const f=url.pathname==="/"?"docs/index.html":"docs"+url.pathname;
  if(fs.existsSync(f)&&fs.statSync(f).isFile()){
   res.writeHead(200,{"Content-Type":f.endsWith(".js")?"text/javascript":"text/html; charset=utf-8"});
   return res.end(fs.readFileSync(f));}
  res.writeHead(404);return res.end("not found");
 }
 let body={};if(req.method==="POST"){const chunks=[];for await(const c of req)chunks.push(c);
  try{body=JSON.parse(Buffer.concat(chunks)||"{}")}catch{}}
 const me=auth(req);
 try{
  if(url.pathname==="/api/state"){
   return send(res,200,{me:me?pub(me):null,chat:db.chat.slice(-60),
    players:Object.values(db.users).map(u=>({shopName:u.shopName,money:u.money,theme:u.theme,guest:!!u.guest}))
     .sort((a,b)=>b.money-a.money),
    listings:[...npcListings(),...db.listings.filter(l=>!l.sold).slice(-50).reverse()]});
  }
  if(url.pathname==="/api/guest"){
   if(!body.shopName||!body.materials?.length)return send(res,400,{error:"先填商號名並生成材料"});
   const un="guest_"+crypto.randomBytes(4).toString("hex");
   const u=makeUser(un,body.shopName,body.theme,body.materials,true);
   const token=newSession(u);saveDb();return send(res,200,{token,me:pub(u)});
  }
  if(url.pathname==="/api/register"){
   const un=String(body.username||"").toLowerCase();
   if(!/^[a-z0-9_]{3,20}$/.test(un))return send(res,400,{error:"帳號要 3–20 個英文小寫/數字/底線"});
   if(String(body.password||"").length<6)return send(res,400,{error:"密碼至少 6 碼"});
   if(db.users[un])return send(res,400,{error:"帳號已被使用"});
   const u=makeUser(un,body.shopName,body.theme,body.materials,false);
   u.salt=crypto.randomBytes(8).toString("hex");u.pass=hash(body.password,u.salt);
   const token=newSession(u);saveDb();return send(res,200,{token,me:pub(u)});
  }
  if(url.pathname==="/api/login"){
   const u=db.users[String(body.username||"").toLowerCase()];
   if(!u||!u.pass||hash(String(body.password||""),u.salt)!==u.pass)return send(res,401,{error:"帳號或密碼錯誤"});
   const token=newSession(u);saveDb();return send(res,200,{token,me:pub(u)});
  }
  if(!me)return send(res,401,{error:"先開商號"});
  if(url.pathname==="/api/chat"){
   const text=String(body.text||"").trim().slice(0,200);
   if(!text)return send(res,400,{error:"訊息不能空"});
   db.chat.push({who:me.shopName,emoji:"🏪",text,at:Date.now()});db.chat=db.chat.slice(-200);
   saveDb();return send(res,200,{ok:true});
  }
  if(url.pathname==="/api/buy"||url.pathname==="/api/sellRaw"){
   const m=me.materials[body.id];if(!m)return send(res,400,{error:"沒有這種材料"});
   const q=Math.max(1,Math.min(20,+body.qty||1)),p=price(m);
   if(url.pathname==="/api/buy"){if(me.money<p*q)return send(res,400,{error:"金幣不夠"});
    me.money-=p*q;me.inv[m.id]=(me.inv[m.id]||0)+q;}
   else{if((me.inv[m.id]||0)<q)return send(res,400,{error:"庫存不夠"});
    me.inv[m.id]-=q;me.money+=p*q;me.totalSold=(me.totalSold||0)+p*q;}
   saveDb();return send(res,200,{me:pub(me)});
  }
  if(url.pathname==="/api/craft"){
   const ids=[...new Set(body.ids||[])].slice(0,3);
   if(ids.length<2)return send(res,400,{error:"至少選 2 種材料"});
   for(const id of ids)if(!(me.inv[id]>0))return send(res,400,{error:"材料庫存不夠"});
   const base=ids.reduce((a,id)=>a+price(me.materials[id]),0);
   const value=Math.round(base*Math.max(1.3,Math.min(3.2,+body.multiplier||2)));
   ids.forEach(id=>me.inv[id]--);
   const prod={name:String(body.name||"加工品").slice(0,12),emoji:String(body.emoji||"🎁").slice(0,2),
    desc:String(body.desc||"").slice(0,40),value};
   me.products.push(prod);
   db.chat.push({who:"系統",emoji:"🔨",text:`${me.shopName} 合成了「${prod.name}」，估值 ${value} 金幣！`,at:Date.now()});
   saveDb();return send(res,200,{me:pub(me),prod});
  }
  if(url.pathname==="/api/list"){
   const i=+body.index,p=me.products[i];if(!p)return send(res,400,{error:"沒有這件加工品"});
   const ask=Math.max(1,Math.min(p.value*3,+body.price||p.value));
   me.products.splice(i,1);
   db.listings.push({id:Date.now()+"_"+crypto.randomBytes(2).toString("hex"),seller:me.username,
    shopName:me.shopName,product:p,price:ask,sold:false,at:Date.now()});
   db.chat.push({who:"系統",emoji:"🛒",text:`${me.shopName} 上架「${p.name}」，售價 ${ask} 金幣！`,at:Date.now()});
   saveDb();return send(res,200,{me:pub(me)});
  }
  if(url.pathname==="/api/buyListing"){
   const l=db.listings.find(x=>x.id===body.id&&!x.sold);
   if(!l)return send(res,400,{error:"這件商品已賣出"});
   if(l.seller===me.username)return send(res,400,{error:"不能買自己的商品"});
   if(me.money<l.price)return send(res,400,{error:"金幣不夠"});
   const seller=db.users[l.seller];
   me.money-=l.price;me.products.push(l.product);
   if(seller){seller.money+=l.price;seller.totalSold=(seller.totalSold||0)+l.price}
   l.sold=true;
   db.chat.push({who:"系統",emoji:"🤝",text:`${me.shopName} 買下了 ${l.shopName} 的「${l.product.name}」，成交 ${l.price} 金幣！`,at:Date.now()});
   saveDb();return send(res,200,{me:pub(me)});
  }
  if(url.pathname==="/api/sellNpc"){
   const i=+body.index,prod=me.products[i];if(!prod)return send(res,400,{error:"沒有這件加工品"});
   const npc=NPCS[Math.floor(Math.random()*NPCS.length)];
   const price=Math.round(prod.value*(0.9+Math.random()*0.4));
   me.products.splice(i,1);me.money+=price;me.totalSold=(me.totalSold||0)+price;
   db.chat.push({who:npc.name+"（NPC）",emoji:npc.emoji,text:`「${prod.name}」我收了，${price} 金幣成交！`,at:Date.now()});
   saveDb();return send(res,200,{me:pub(me),price,npc:npc.name});
  }
  if(url.pathname==="/api/buyNpc"){
   const l=npcListings().find(x=>x.id===body.id);
   if(!l)return send(res,400,{error:"這件商品已下架，重新整理看看"});
   if(me.money<l.price)return send(res,400,{error:"金幣不夠"});
   me.money-=l.price;me.products.push(l.product);
   db.chat.push({who:"系統",emoji:"🤝",text:`${me.shopName} 向 ${l.shopName} 買下「${l.product.name}」，成交 ${l.price} 金幣！`,at:Date.now()});
   saveDb();return send(res,200,{me:pub(me)});
  }
  if(url.pathname==="/api/addMaterial"){
   if(me.money<750)return send(res,400,{error:"金幣不夠，新增材料要 750 金幣"});
   const m=cleanMats([body.material])[0];if(!m||!m.name)return send(res,400,{error:"材料生成失敗"});
   if(me.materials.some(x=>x.name===m.name))return send(res,400,{error:"已經有這種材料了，換個要求試試"});
   me.money-=750;m.id=me.materials.length;me.materials.push(m);me.inv[m.id]=3;
   db.chat.push({who:"系統",emoji:"✨",text:`${me.shopName} 花 750 金幣引進了新材料「${m.name}」！`,at:Date.now()});
   saveDb();return send(res,200,{me:pub(me),material:m});
  }
  if(url.pathname==="/api/gift"){
   const target=Object.values(db.users).find(u=>u.shopName===body.shopName);
   const amt=Math.max(1,Math.min(200,+body.amount||10));
   if(!target||target===me)return send(res,400,{error:"找不到這位玩家"});
   if(me.money<amt)return send(res,400,{error:"金幣不夠"});
   me.money-=amt;target.money+=amt;
   db.chat.push({who:"系統",emoji:"🎁",text:`${me.shopName} 送了 ${amt} 金幣給 ${target.shopName}！`,at:Date.now()});
   saveDb();return send(res,200,{me:pub(me)});
  }
  return send(res,404,{error:"unknown"});
 }catch(e){return send(res,500,{error:"伺服器錯誤"})}
});
loadDb().then(()=>server.listen(PORT,()=>console.log("shangmao on",PORT)));
