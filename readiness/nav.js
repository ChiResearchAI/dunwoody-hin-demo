// Shared banner and navigation for the readiness pages.
(function(){
  var pages=[["index.html","Readiness hub"],["profiles.html","Corridor profiles"],["countermeasures.html","Countermeasures and B/C"],["rsa-toolkit.html","RSA toolkit"],["deliverables.html","Sample deliverables"],["validation.html","Validation report"],["evidence.html","Evidence index"],["../index.html","Public comment map"]];
  var here=location.pathname.split("/").pop()||"index.html";
  var b=document.createElement("div");b.className="demo-banner";b.setAttribute("role","note");
  b.innerHTML='<b>DEMONSTRATION</b><span>Built by ChiResearch Technologies, LLC for City of Dunwoody RFP 26-08 from public data. Not an official City of Dunwoody site, and not a formal road safety audit or engineering review.</span>';
  var n=document.createElement("nav");n.className="top";n.setAttribute("aria-label","Readiness pages");
  pages.forEach(function(p){var a=document.createElement("a");a.href=p[0];a.textContent=p[1];if(p[0]===here)a.setAttribute("aria-current","page");n.appendChild(a);});
  document.body.insertBefore(n,document.body.firstChild);document.body.insertBefore(b,document.body.firstChild);
})();
window.esc=function(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});};
window.downloadText=function(name,text,type){var a=document.createElement("a");a.href=URL.createObjectURL(new Blob([text],{type:type||"text/csv"}));a.download=name;document.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(a.href);a.remove();},500);};
window.csvRow=function(arr){return arr.map(function(v){v=String(v==null?"":v);return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;}).join(",");};
