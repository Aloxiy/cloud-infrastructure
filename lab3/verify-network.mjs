// Model of the subnet, egress and ALB rule tables in Lab 3. No network connections.
function checkNetwork() {
 const zones=["a","b","c"], kinds=["public","private","data"];
 const subnets=zones.flatMap((z,i)=>kinds.map((k,j)=>({name:`${k}-${z}`,cidr:`10.250.${(i*3+j)*16}.0/20`,route:k==="public"?"igw":`nat-${z}`})));
 const ipv4=s=>s.split(".").map(Number).reduce((a,n)=>a*256+n,0);
 function span(s){const [ip,p]=s.split("/");const count=2**(32-Number(p));const start=ipv4(ip);if(start%count)throw Error(`unaligned ${s}`);return [start,start+count-1];}
 const overlap=(a,b)=>a[0]<=b[1]&&b[0]<=a[1];
 const within=(a,b)=>a[0]>=b[0]&&a[1]<=b[1];
 const tests=[];
 const test=(name,expected,actual)=>{tests.push({name,expected,actual,pass:JSON.stringify(expected)===JSON.stringify(actual)});};
 const vpc=span("10.250.0.0/16");
 test("all nine subnets lie inside primary VPC",true,subnets.every(s=>within(span(s.cidr),vpc)));
 test("subnets do not overlap",true,subnets.every((s,i)=>subnets.slice(i+1).every(t=>!overlap(span(s.cidr),span(t.cidr)))));
 test("office, VPN and secondary VPC do not overlap",true,["10.10.0.0/16","10.67.0.0/24","10.251.0.0/16"].every(s=>!overlap(vpc,span(s))));
 test("free addresses in VPC",28672,65536-subnets.length*4096);
 // Model only the destination classes specified in the report, not AWS route lookups.
 function route(subnet,dest){if(dest==="vpc")return"local";if(dest==="s3"&&!subnet.name.startsWith("public"))return"vpce-s3";return subnet.route}
 for(const z of zones){for(const k of kinds){const s=subnets.find(x=>x.name===`${k}-${z}`);test(`${s.name}: internet`,k==="public"?"igw":`nat-${z}`,route(s,"internet"));if(k!=="public")test(`${s.name}: S3`,"vpce-s3",route(s,"s3"));}}
 const pub=["technomarket.ru","api.technomarket.ru"];
 const rules=[
 {p:10,hosts:["api.technomarket.ru"],paths:["/api/v1/payments/webhook","/api/v1/payments/webhook/*"],target:"payments"},
 {p:11,hosts:["technomarket.ru"],paths:["/api/v1/payments/webhook","/api/v1/payments/webhook/*"],target:"404"},
 {p:20,hosts:pub,paths:["/api/*","/orders/*"],target:"gateway"},
 {p:21,hosts:pub,paths:["/api","/orders"],target:"gateway"},
 {p:30,hosts:["technomarket.ru"],paths:["/*"],target:"web"}
 ];
 const ir=[
 {p:10,hosts:["admin.technomarket.ru"],paths:["/api/v1/*","/api/v1"],target:"admin"},
 {p:20,hosts:["admin.technomarket.ru"],paths:["/*"],target:"backoffice"}];
 const match=(pattern,path)=>pattern.endsWith("*")?path.startsWith(pattern.slice(0,-1)):path===pattern;
 const pick=(list,host,path)=>[...list].sort((a,b)=>a.p-b.p).find(r=>r.hosts.includes(host)&&r.paths.some(p=>match(p,path)))?.target??"404";
 const external=(host,path)=>pick(rules,host,path);
 test("public rule matching condition limits (<=5 values per rule)",true,rules.every(r=>r.hosts.length+r.paths.length<=5));
 for(const [host,path,want] of [
 ["technomarket.ru","/","web"],["technomarket.ru","/img/tv.webp","web"],
 ["technomarket.ru","/api/catalog","gateway"],["api.technomarket.ru","/api/v1/orders/42","gateway"],
 ["technomarket.ru","/orders","gateway"],["technomarket.ru","/orders/42","gateway"],
 ["api.technomarket.ru","/api/v1/payments/webhook","payments"],["api.technomarket.ru","/api/v1/payments/webhook/event","payments"],
 ["technomarket.ru","/api/v1/payments/webhook/event","404"],["api.technomarket.ru","/api/v1/ws","gateway"],
 ["admin.technomarket.ru","/api/v1/orders","404"],["unknown.example","/","404"]
 ])test(`public ${host}${path}`,want,external(host,path));
 test("private admin API","admin",pick(ir,"admin.technomarket.ru","/api/v1/orders"));
 test("private admin UI","backoffice",pick(ir,"admin.technomarket.ru","/"));
 return{mode:"static address and host/path rule model; no AWS deployment",tests:tests.length,passed:tests.filter(t=>t.pass).length,failed:tests.filter(t=>!t.pass).length,details:tests};
}
const result = checkNetwork();
console.log(JSON.stringify(result, null, 2));
if (result.failed) process.exitCode = 1;
