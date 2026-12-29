/*
 * Reusable renderer for Program by Section, separate from scheduling logic.
 * SPA integration: pass authorized server-produced curriculum DTO to
 * window.renderProgram(data). Do not substitute this preview fixture for DB data.
 * The server remains authoritative for scheduling, permissions and totals.
 * Asset paths can be supplied with data.assets (see README).
 */
'use strict';
const DAYS = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
const $ = id => document.getElementById(id);
function node(tag, className, content) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (content !== undefined) el.textContent = String(content);
  return el;
}
function setText(id, value) { $(id).textContent = value ?? ''; }
function minutes(time) {
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(String(time));
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) throw Error('Invalid meeting time: ' + time);
  return Number(m[1])*60 + Number(m[2]);
}
function hourLabel(min) {
  const h = Math.floor(min/60), m = min%60;
  return (h%12||12) + ':' + String(m).padStart(2,'0');
}
function interval(min) { return hourLabel(min) + '-' + hourLabel(min+60); }
function setVertical(block, a, b, start, end) {
  block.style.top = ((a-start)/(end-start)*100) + '%';
  block.style.height = ((b-a)/(end-start)*100) + '%';
}
function validateMeeting(meeting, start, end) {
  const m = {...meeting, a: minutes(meeting.start), b: minutes(meeting.end)};
  if (!DAYS.includes(m.day) || m.a < start || m.b > end || m.b <= m.a)
    throw Error('Meeting outside valid range: ' + meeting.code);
  return m;
}
function renderProgram(d) {
  const type = String(d.classType).toUpperCase();
  if (!['DAY','NIGHT'].includes(type)) throw Error('Use DAY or NIGHT class type.');
  const [defaultStart,defaultEnd] = type === 'DAY' ? [420,1140] : [960,1260];
  const start = d.startsAt ?? defaultStart, end = d.endsAt ?? defaultEnd;
  const breaks = d.breakPeriods ?? (type === 'DAY' ? [{start:720,end:780}] : []);
  const issues = [];
  const all = (d.meetings || []).map(m => validateMeeting(m,start,end));
  setText('school-name', d.schoolName ?? 'CEBU TECHNOLOGICAL UNIVERSITY');
  setText('campus-heading',d.campus ?? 'ARGAO CAMPUS- GINATILAN EXTENSION');
  setText('campus-location',d.location ?? 'Ginatilan, Cebu');
  setText('program-type', type+' PROGRAM');
  setText('semester-label',d.semester+' '+d.schoolYear);
  setText('curriculum',d.curriculum);
  setText('students',d.students); setText('adviser',d.adviser);
  const program = $('program-title').parentElement;
  program.hidden = !d.programTitle;
  program.parentElement.classList.toggle('with-program', !program.hidden);
  setText('program-title',d.programTitle);
  program.style.fontSize = '';
  for (const size of [8, 7.5, 7, 6.5]) {
    if (program.scrollHeight <= program.clientHeight) break;
    program.style.fontSize = size + 'pt';
  }
  // Provided totals are assumed verified by the backend. Preview fallback uses
  // the immutable curriculum-subject snapshot values, never rounded meetings.
  const subjectRows = d.subjects || [];
  const unitCount = d.totalUnits ?? subjectRows.reduce((s,v)=>s+Number(v.units ?? (Number(v.lecUnits)+Number(v.labUnits))),0);
  const hourCount = d.hoursPerWeek ?? subjectRows.reduce((s,v)=>s+Number(v.lecUnits)+Number(v.labUnits)*3,0);
  const preparationCount = d.preparations ?? subjectRows.length;
  setText('preparations', preparationCount); setText('total-units',unitCount);
  setText('hours',hourCount); setText('summary-total',unitCount+' Units');
  if(d.assets) {
    for(const [name,id] of [['ctu','ctu-logo'],['bagong','bagong-logo'],['footer','footer-logo']]) {
      if(d.assets[name]) $(id).src = d.assets[name];
    }
  }
  $('schedule-columns').replaceChildren();
  const col = (name) => {
    const c = node('div','schedule-column');
    c.append(node('div','column-title',name));
    const body = node('div','column-body');c.append(body);$('schedule-columns').append(c);
    return body;
  };
  const timeBody = col('TIME');
  for(let h=start;h<end;h+=60) {
    const b=node('div','time-slot',hourLabel(h) + '-' + hourLabel(Math.min(h+60,end)));
    setVertical(b,h,Math.min(h+60,end),start,end); timeBody.append(b);
  }
  for(const day of DAYS) {
    const body=col(day);
    const list=all.filter(m=>m.day===day).sort((a,b)=>a.a-b.a);
    let cursor=start;
    function empty(a,b) {
      if(b<=a)return;
      // Keep the lunch break perceptible when it lies between meetings.
      const cuts = [...new Set(breaks.filter(p=>list.some(x=>x.a>=p.end)&&list.some(x=>x.b<=p.start)).flatMap(p=>[p.start,p.end]))].filter(t=>t>a&&t<b).sort((x,y)=>x-y);
      const bounds=[a,...cuts,b];
      for(let i=0;i<bounds.length-1;i++){
        const z=node('div','empty-block'); setVertical(z,bounds[i],bounds[i+1],start,end); body.append(z);
      }
    }
    for(const m of list) {
      if(m.a<cursor) throw Error('Overlapping meetings in printed curriculum: '+day+' '+m.code);
      empty(cursor,m.a);
      const b=node('div','meeting-block'+(m.b-m.a<=60?' compact':''));
      const top=node('div','subject-code',m.code);top.append(node('div','component','('+m.component+')'));
      b.append(top,node('div','instructor',m.instructor),node('div','room',m.room));
      if(!m.room) issues.push('Missing room for '+m.code);
      setVertical(b,m.a,m.b,start,end); body.append(b); cursor=m.b;
    }
    empty(cursor,end);
  }
  const roleOrder=['Approved','Certified True & Correct','Prepared by'];
  $('signatories').replaceChildren();
  roleOrder.forEach((role,i)=>{
    const signatory = (d.signatories||{})[role]||{};
    const el=node('div','signatory-block');
    el.style.top=((i+0.5)/3*100)+'%';
    el.append(node('div','signatory-role',role+':'),node('div','signature-line'),
      node('div','signatory-name',signatory.name||''),
      node('div','signatory-position',signatory.position||''));
    if (signatory.signature) {
      const {src,scale,offset_x,offset_y}=signatory.signature;
      const image=node('img','signature-ink');
      image.alt=role+' signature';
      image.src=src;
      image.style.width=image.style.height=scale+'%';
      image.style.left=(100-scale)*(50+offset_x)/100+'%';
      image.style.top=(100-scale)*(50+offset_y)/100+'%';
      el.querySelector('.signature-line').append(image);
    }
    $('signatories').append(el);
  });
  $('subject-rows').replaceChildren();
  for(const s of subjectRows) {
    const tr=node('tr');
    tr.append(node('td',null,s.units ?? Number(s.lecUnits)+Number(s.labUnits)),
      node('td',null,s.code),node('td',null,s.title));
    $('subject-rows').append(tr);
  }
  const table=document.querySelector('.subject-table');
  table.classList.remove('tight');
  if(table.getBoundingClientRect().bottom>document.querySelector('.summary-total').getBoundingClientRect().top-4)
    table.classList.add('tight');
  if(table.getBoundingClientRect().bottom>document.querySelector('.summary-total').getBoundingClientRect().top-4)
    issues.push('Subject summary exceeds one-page capacity. Review before printing.');
  for(const el of document.querySelectorAll('.meeting-block,.detail,.signatory-name,.signatory-position'))
    if(el.scrollHeight>el.clientHeight+1 || el.scrollWidth>el.clientWidth+1)
      issues.push('Text does not fit: '+el.textContent);
  const warning = $('preview-warning');
  const printButton = $('print-button');
  if(warning) warning.textContent=issues.length?issues.join(' | '):'';
  if(printButton) printButton.disabled=issues.length>0;
  return issues;
}
window.renderProgram=renderProgram;
