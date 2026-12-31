(async()=>{
 const fail=s=>{document.title='FAIL '+s;document.querySelector('h1').textContent=document.title;document.body.dataset.test='failed'};
 let assertions=0;
 const check=(ok,s)=>{if(!ok)throw Error(s);++assertions};
 try{
   check(job.arcs.length>0&&job.arcs.length===job.table.length,'turn count');
   check(job.table.every(t=>!t||t.parts.length>0),'segment count');
   check(!$('seamWarning').hidden&&$('seamWarning').textContent.includes('30'),'transition check visible');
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
     if(k==='wall')check($('seamWarning').hidden,'clear unrelated transition notice');
   }
   check(parse(samples[0].replace('; CoilPath ', '; SiltPath ')).pts.length>50,'legacy');
   for(const profile of [1,2]){
     // Keep the former synthetic edit and require rejection. Its effective
     // area, pairing data and checksum still describe an ellipse.
     const current=job;
     let refused=false;
     try{load(samples[0].replace('G21','; PROFILE '+profile+'\nG21'),4,'profile')}
     catch(e){refused=e.message==='point'}
     check(refused&&job===current,'reject edited profile and retain current job');
     load(profileExports[profile],4,'profile');
     check(Math.abs(job.area-(profile===1?4+Math.PI:8))<1e-7,'matching exported area');
     check(job.profile===profile,'profile');
   }
   const upload=(...files)=>$('input').onchange({target:{files}});
   function fixture(txt,name){return {name,size:txt.length,text:async()=>txt}}
   const motion=fixture(samples[3],'path.gcode'),csv=fixture(sampleFlow,'path.flow.csv');
   await upload(csv);check(problem==='flow','reject unrelated');
   await upload(fixture('invalid','test.gcode'));check(problem==='format','reject input');
   await upload(motion);check(job.arcs.length===count&&!job.table,'motion import');
   check($('error').textContent.includes('.flow.csv'),'motion alone shows a pairing reminder');
   await upload(csv);check(job.table?.length===count,'CSV import');
   check(!$('error').textContent.includes('.flow.csv'),'paired reminder cleared');
   await upload(motion,csv);check(job.table?.length===count&&!problem,'pair import');
   const stable=job;
   await upload(motion,fixture(sampleFlow.replace(/\n(\d+),1,[^,]+,/,'\n$1,1,99999,'),'bad.csv'));
   check(problem==='flow'&&job===stable,'reject mismatch and keep previous');
   const previousTable=stable.table;
   await upload(fixture(samples[0].split('; LAYER 2 ')[0],'cut.gcode'));
   check(problem==='point'&&job===stable&&job.table===previousTable,'reject incomplete job');
   const badVolume=sampleFlow.split('\n'),row=badVolume[1].split(',');
   row[badVolume[0].split(',').indexOf('target_mm3')]='1000000';
   badVolume[1]=row.join(',');
   await upload(fixture(badVolume.join('\n'),'wrong-volume.flow.csv'));
   check(problem==='flow'&&job===stable&&job.table===previousTable,'reject changed volume');
   await upload(fixture(samples[0].replace(/^; CoilPath \S+ /,'; SiltPath 0.1 ').replace(/^; JOB .*\n/m,''),'legacy.gcode'));
   check(!job.jobId&&$('error').textContent.includes('Legacy export'),'legacy ID notice');
   await upload(motion,motion);check(problem==='select','reject multiple');
   $('inclined').click();$('zoom').click();
   check(document.body.scrollWidth<=innerWidth+1,'mobile EN');
   if(gl)check(!gl.getError(),'WebGL');
   document.body.dataset.test='passed';
   document.querySelector('h1').textContent='PASS '+assertions;
 }catch(e){fail(e.message)}
})();
