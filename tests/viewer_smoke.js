(async()=>{
 const fail=s=>{document.title='FAIL '+s;document.querySelector('h1').textContent=document.title;document.body.dataset.test='failed'};
 let assertions=0;
 const check=(ok,s)=>{if(!ok)throw Error(s);++assertions};
 try{
   check(job.arcs.length>0&&job.arcs.length===job.table.length,'turn count');
   check(job.table.every(t=>!t||t.parts.length>0),'segment count');
   check(document.body.scrollWidth<=innerWidth+1,'responsive width');
   const old=job, count=job.arcs.length;
   $('zoom').click();check(inspecting&&zoom>1,'inspect');
   $('prev').click();check(arcIndex===Math.floor(count/2)-1,'prev');
   $('next').click();check(arcIndex===Math.floor(count/2),'next');
   $('turn').value=0;$('turn').onchange();check(arcIndex===0&&$('prev').disabled,'first');
   $('turn').value=count-1;$('turn').onchange();check(arcIndex===count-1&&$('next').disabled,'last');
   $('gain').value=0;$('gain').oninput();check($('readout').textContent.includes('0.00%'),'zero gain');
   $('restore').click();check(+$('gain').value===job.table[arcIndex].gain,'restore');
   $('lang').click();check(en&&$('plot').textContent.includes('Base'),'language');
   $('toggle').click();check(line,'centerline');
   $('zoom').click();check(!inspecting,'overview');
   $('play').click();check(active,'play');$('play').click();check(!active,'pause');
   $('slide').value=10;$('slide').oninput();check($('commands').textContent.includes(job.cmd[9]),'scrub');
   $('reset').click();check(zoom===1,'reset');
   for(const k of ['vase','wall','slot']){
     $(k).click();
     check(job.index===names.indexOf(k)&&$('turnBox').hidden&&job.pts.length>50,k);
   }
   check(parse(samples[0].replace('; CoilPath ', '; SiltPath ')).pts.length>50,'legacy');
   for(const profile of [1,2]){
     load(samples[0].replace('G21','; PROFILE '+profile+'\nG21'),4,'profile');
     check(job.profile===profile,'profile');
   }
   const upload=(...files)=>$('input').onchange({target:{files}});
   function fixture(txt,name){return {name,size:txt.length,text:async()=>txt}}
   const motion=fixture(samples[3],'path.gcode'),csv=fixture(sampleFlow,'path.flow.csv');
   await upload(csv);check(problem==='flow','reject unrelated');
   await upload(fixture('invalid','test.gcode'));check(problem==='format','reject input');
   await upload(motion);check(job.arcs.length===count&&!job.table,'motion import');
   await upload(csv);check(job.table?.length===count,'CSV import');
   await upload(motion,csv);check(job.table?.length===count&&!problem,'pair import');
   const stable=job;
   await upload(motion,fixture(sampleFlow.replace(/\n(\d+),1,[^,]+,/,'\n$1,1,99999,'),'bad.csv'));
   check(problem==='flow'&&job===stable,'reject mismatch and keep previous');
   await upload(motion,motion);check(problem==='select','reject multiple');
   $('inclined').click();$('zoom').click();
   check(document.body.scrollWidth<=innerWidth+1,'mobile EN');
   if(gl)check(!gl.getError(),'WebGL');
   document.body.dataset.test='passed';
   document.querySelector('h1').textContent='PASS '+assertions;
 }catch(e){fail(e.message)}
})();
