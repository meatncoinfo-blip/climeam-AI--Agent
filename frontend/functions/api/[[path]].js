export async function onRequest(context){
 const url=new URL(context.request.url);
 const target='https://omfbfzliwmkguhdbuwtc.supabase.co/functions/v1/climeam-api'+url.pathname+url.search;
 const headers=new Headers(context.request.headers); headers.delete('host');
 const init={method:context.request.method,headers,redirect:'manual'};
 if(!['GET','HEAD'].includes(context.request.method)) init.body=await context.request.arrayBuffer();
 const r=await fetch(target,init);
 const h=new Headers(r.headers); h.delete('content-encoding'); h.delete('content-length');
 return new Response(r.body,{status:r.status,headers:h});
}
