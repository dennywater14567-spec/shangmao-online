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
 db.users??={};db.sessions??={};db.chat??=[];db.listings??=[];db.recipes??={};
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
const RANKS=[["小販",0,0],["商人",1000,0.1],["富商",5000,0.25],["豪商",15000,0.45],["商會會長",40000,0.7],["天下首富",100000,1]];
function rankOf(u){let r=RANKS[0];for(const x of RANKS)if((u.totalSold||0)>=x[1])r=x;return{name:r[0],bonus:r[2],next:RANKS[RANKS.indexOf(r)+1]?{name:RANKS[RANKS.indexOf(r)+1][0],need:RANKS[RANKS.indexOf(r)+1][1]}:null}}
const POLICIES=[
 {name:"開海通商",desc:"朝廷開放海禁，海外商船雲集",sell:0.3,buy:-0.1,tax:0},
 {name:"海禁令",desc:"朝廷嚴禁出海，貨物稀缺但交易受限",sell:0.5,buy:0.3,tax:0.1},
 {name:"重農抑商",desc:"朝廷打壓商人，商稅加重",sell:0,buy:0.1,tax:0.2},
 {name:"鄭和下西洋",desc:"寶船隊歸來，異域珍寶湧入市場",sell:0.2,buy:-0.2,tax:0},
 {name:"鹽鐵專營",desc:"鹽鐵收歸官營，民間材料漲價",sell:0.15,buy:0.25,tax:0},
 {name:"一條鞭法",desc:"稅制改革，商稅減輕，市場活絡",sell:0.1,buy:-0.05,tax:-0.05},
 {name:"倭寇侵擾",desc:"沿海倭寇作亂，商路危險但貨價飛漲",sell:0.6,buy:0.2,tax:0},
 {name:"寶鈔貶值",desc:"大明寶鈔貶值，物價全面上漲",sell:0.4,buy:0.4,tax:0},
 {name:"市舶司擴建",desc:"市舶司擴大貿易，商人獲利增加",sell:0.25,buy:-0.1,tax:0},
 {name:"礦稅之禍",desc:"礦監四出徵稅，商人苦不堪言",sell:-0.1,buy:0.15,tax:0.25}];
function policy(){return POLICIES[daySeed()%POLICIES.length]}
function branchRate(u){return (u.branches||0)*60}
function pendingIncome(u){if(!u.branches)return 0;const hrs=Math.min(24,(Date.now()-(u.lastClaim||Date.now()))/3600e3);return Math.floor(hrs*branchRate(u))}
function ordersFor(recipes,u){
 const entries=Object.entries(recipes||{}).filter((e)=>e[1].value);
 if(!entries.length)return[];
 const seed=daySeed();const out=[];
 for(let i=0;i<Math.min(3,entries.length);i++){
  const e=entries[(seed+i*7)%entries.length];const qty=1+((seed+i)%2);
  out.push({index:i,name:e[1].name,emoji:e[1].emoji,qty,reward:Math.round(e[1].value*qty*2.5),
   done:(u.ordersDone||[]).includes(seed+"_"+i),
   have:(u.products||[]).filter((p)=>p.name===e[1].name).length});
 }
 return out;
}
function pub(u){return{username:u.username,shopName:u.shopName,theme:u.theme,money:u.money,guest:!!u.guest,
 materials:u.materials.map(m=>({...m,price:price(m)})),inv:u.inv,products:u.products,totalSold:u.totalSold||0,rank:rankOf(u),policy:policy(),branches:u.branches||0,branchCost:2000*((u.branches||0)+1),pendingIncome:pendingIncome(u),groups:u.groups||[],discovered:(u.discovered||[]).length}}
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
   return send(res,200,{me:me?{...pub(me),recipes:db.recipes,orders:ordersFor(db.recipes,me)}:null,chat:db.chat.slice(-60),
    players:Object.values(db.users).map(u=>({shopName:u.shopName,money:u.money,theme:u.theme,guest:!!u.guest}))
     .sort((a,b)=>b.money-a.money),
    policy:policy(),listings:[...npcListings(),...db.listings.filter(l=>!l.sold).slice(-50).reverse()]});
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
  if(url.pathname==="/api/claim"){
    const un=String(body.username||"").toLowerCase();
    if(!/^[a-z0-9_]{3,20}$/.test(un))return send(res,400,{error:"帳號要 3–20 個英文小寫/數字/底線"});
    if(String(body.password||"").length<6)return send(res,400,{error:"密碼至少 6 碼"});
    if(db.users[un])return send(res,400,{error:"帳號已被使用"});
    const old=me.username;delete db.users[old];me.username=un;me.guest=false;
    me.salt=crypto.randomBytes(8).toString("hex");me.pass=hash(body.password,me.salt);
    db.users[un]=me;
    for(const k in db.sessions)if(db.sessions[k]===old)db.sessions[k]=un;
    db.listings.forEach(l=>{if(l.seller===old)l.seller=un});
    saveDb();return send(res,200,{me:pub(me)});
  }
  if(url.pathname==="/api/chat"){
   const text=String(body.text||"").trim().slice(0,200);
   if(!text)return send(res,400,{error:"訊息不能空"});
   db.chat.push({who:me.shopName,emoji:"🏪",text,at:Date.now()});db.chat=db.chat.slice(-200);
   saveDb();return send(res,200,{ok:true});
  }
  if(url.pathname==="/api/buy"||url.pathname==="/api/sellRaw"){
   const m=me.materials[body.id];if(!m)return send(res,400,{error:"沒有這種材料"});
   const q=Math.max(1,Math.min(20,+body.qty||1)),p=Math.max(1,Math.round(price(m)*(1+policy().buy)));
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
   const key=ids.map(id=>me.materials[id].name).sort().join("+");
   db.recipes??={};let tpl=db.recipes[key];
   if(!tpl){tpl={name:String(body.name||"加工品").slice(0,12),emoji:String(body.emoji||"🎁").slice(0,2),
    desc:String(body.desc||"").slice(0,40),multiplier:Math.max(2,Math.min(4.5,(+body.multiplier||2)*1.5))};db.recipes[key]=tpl}
   if(!tpl.value)tpl.value=Math.round(ids.reduce((a,id)=>a+price(me.materials[id]),0)*tpl.multiplier);
   const value=tpl.value;
   ids.forEach(id=>me.inv[id]--);
   const prod={name:tpl.name,emoji:tpl.emoji,desc:tpl.desc,value};
   me.products.push(prod);
      me.discovered = me.discovered || [];
      if (!me.discovered.includes(key)) {
        me.discovered.push(key);
        for (const [need, prize] of [[5, 500], [10, 1500], [20, 4000]]) {
          if (me.discovered.length === need) { me.money += prize;
            db.chat.push({ who: "系統", emoji: "📖", text: `${me.shopName} 配方圖鑑集滿 ${need} 種，獎勵 ${prize} 金幣！`, at: Date.now() }); }
        }
      }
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
   const pol=policy();const price=Math.max(1,Math.round(prod.value*(1.2+Math.random()*0.6)*(1+rankOf(me).bonus+pol.sell)*(1-Math.max(0,pol.tax))));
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
    if (url.pathname=== "/api/deliverOrder") {
      const orders = ordersFor(db.recipes, me); const o = orders[+body.index];
      if (!o) return send(res,400, { error: "沒有這張訂單" });
      if (o.done) return send(res,400, { error: "這張訂單今天交過了" });
      const idxs = me.products.map((p, i) => p.name === o.name ? i : -1).filter((i) => i >= 0);
      if (idxs.length < o.qty) return send(res,400, { error: `還差 ${o.qty - idxs.length} 件「${o.name}」` });
      idxs.slice(0, o.qty).sort((a, b) => b - a).forEach((i) => me.products.splice(i, 1));
      me.money += o.reward; me.totalSold = (me.totalSold || 0) + o.reward;
      me.ordersDone = [...(me.ordersDone || []), daySeed() + "_" + o.index].slice(-30);
      db.chat.push({ who: "系統", emoji: "📜", text: `${me.shopName} 完成朝廷訂單「${o.name}×${o.qty}」，賞金 ${o.reward} 金幣！`, at: Date.now() });
      saveDb(); return send(res,200, { me: pub(me), reward: o.reward });
    }
    if (url.pathname=== "/api/buyBranch") {
      const cost = 2000 * ((me.branches || 0) + 1);
      if (me.money < cost) return send(res,400, { error: `金幣不夠，開分店要 ${cost}` });
      if (!me.branches) me.lastClaim = Date.now();
      me.money -= cost; me.branches = (me.branches || 0) + 1;
      db.chat.push({ who: "系統", emoji: "🏬", text: `${me.shopName} 開了第 ${me.branches} 家分店！`, at: Date.now() });
      saveDb(); return send(res,200, { me: pub(me) });
    }
    if (url.pathname=== "/api/claimIncome") {
      const amt = pendingIncome(me);
      if (amt <= 0) return send(res,400, { error: "還沒有累積收入，等一會兒再來" });
      me.money += amt; me.lastClaim = Date.now();
      saveDb(); return send(res,200, { me: pub(me), amount: amt });
    }
    if (url.pathname=== "/api/createGroup") {
      if (me.money < 2500) return send(res,400, { error: "金幣不夠，創建集團要 2500" });
      const gname = String(body.name || "").slice(0, 12);
      if (!gname) return send(res,400, { error: "先填集團名" });
      const mats = cleanMats(body.materials);
      if (!mats.length) return send(res,400, { error: "材料生成失敗" });
      me.money -= 2500; me.groups = me.groups || [];
      const added = [];
      for (const m of mats) {
        if (me.materials.some((x) => x.name === m.name)) continue;
        m.id = me.materials.length; m.group = gname; me.materials.push(m); me.inv[m.id] = 3; added.push(m);
      }
      me.groups.push({ name: gname, theme: String(body.theme || "").slice(0, 30), materials: added.map((m) => m.name), at: Date.now() });
      db.chat.push({ who: "系統", emoji: "🏢", text: `${me.shopName} 創建了集團「${gname}」，進軍新主題：${String(body.theme || "").slice(0, 20)}！`, at: Date.now() });
      saveDb(); return send(res,200, { me: pub(me), added: added.length });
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
