// DR model only: deterministic events, not a cloud experiment.
// Execute: node model.mjs
const scenarios = [
  {id:"frontend", loss:"Web-1", steps:[["detect",30],["route",5],["verify",25]], rpo:0, target:900, activeWeb:2, orders:true},
  {id:"az-primary", loss:"AZ-1 including PG primary", steps:[["detect",60],["fence",60],["promote",120],["switch and reconnect",60],["verify",120]], rpo:0, target:900, activeWeb:2, orders:true},
  {id:"region", loss:"us-east-1", steps:[["detect",90],["fence",120],["promote",180],["scale and route",180],["verify",120]], rpo:180, target:900, activeWeb:3, orders:true},
  {id:"partition-unsafe", loss:"quorum unavailable", steps:[["detect",90],["block writes",30]], rpo:null, target:900, activeWeb:3, orders:false}
];
function run(c){
  let t=0; const history=c.steps.map(([step,seconds])=>({step,at:(t+=seconds)}));
  const safe=c.orders && c.rpo!==null && c.rpo<=300;
  return {id:c.id, loss:c.loss, history, recovery_seconds:c.orders?t:null, rpo_seconds:c.rpo, activeWeb:c.activeWeb, order_write_available:c.orders, meets_order_rto:safe&&t<=c.target};
}
const results=scenarios.map(run);
for(const r of results) if(r.id==="partition-unsafe" && r.order_write_available) throw Error("unsafe dual writer");
console.log(JSON.stringify(results,null,2));
