(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const tr = (th,en) => currentLang === 'th' ? th : en;
  const escape = value => String(value).replace(/[&<>"']/g,c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
  const collections = [
    {id:'stage', category:'live', title:['แสงสีบนเวที','On Stage'], description:['บันทึกจังหวะการแสดงผ่านแสง สี และอารมณ์','Live performances framed by light, color and movement.'], cover:'stage',
      photos:['img/pannawat_tay-5942 (1).jpg','img/_DSC8494.JPG','img/pannawat_tay-5979.jpg','img/pannawat_tay-5969.jpg','img/DSCF7378.jpg']},
    {id:'club', category:'activity', title:['เรื่องราวของชมรม','Club Stories'], description:['ผู้คน กิจกรรม และช่วงเวลาที่สร้างขึ้นด้วยกัน','People, activities and moments made together.'], cover:'club',
      photos:['img/PRM00585.jpg','img/PRM00002.jpg','img/PRM00844.jpg','img/pannawat_tay-5397.jpg','img/BAS05297.jpg']},
    {id:'portrait', category:'portrait', title:['Photobooth Portraits','Photobooth Portraits'], description:['ภาพบุคคลและรอยยิ้มในสตูดิโอของชมรม','Portraits and smiles from the club photobooth.'], cover:'portrait',
      photos:['img/20260607_155146081.jpg','img/20260607_140233100.jpg','img/20260607_141925241.jpg','img/20260607_153702375.jpg','img/20260607_161013995.jpg']},
    {id:'sport', category:'activity', title:['จังหวะแห่งการแข่งขัน','In Motion'], description:['ภาพกิจกรรมที่เต็มไปด้วยพลังและการเคลื่อนไหว','The energy and movement of campus activities.'], cover:'sport',
      photos:['img/IMG_8250.jpg','img/IMG_9994.jpg','img/KMU_2928.jpg']},
    {id:'ceremony', category:'activity', title:['บรรยากาศงานพิธี','Ceremonial Moments'], description:['เก็บรายละเอียดและบรรยากาศของงานสำคัญ','Details and atmosphere from important occasions.'], cover:'ceremony',
      photos:['img/pannawat_tay-0368.jpg','img/pannawat_tay-0370.jpg','img/DSC04945.jpg']},
    {id:'creative', category:'creative', title:['มุมมองสร้างสรรค์','Creative Perspectives'], description:['ทดลองเล่าเรื่องผ่านองค์ประกอบและเทคนิคภาพถ่าย','Visual stories shaped by composition and photographic technique.'], cover:'creative',
      photos:['img/PRM05809-Enhanced-NR.jpg','img/DSCF7378.jpg','img/pannawat_tay-5979.jpg']}
  ];
  const categories=[['all','ทั้งหมด','All'],['live','การแสดง','Live'],['activity','กิจกรรม','Activities'],['portrait','ภาพบุคคล','Portraits'],['creative','สร้างสรรค์','Creative']];
  const slides=[
    {image:'hero-stage', collection:'stage', label:['แสงสีบนเวที','On Stage'], tag:'LIVE PERFORMANCE'},
    {image:'hero-club', collection:'club', label:['เรื่องราวของชมรม','Club Stories'], tag:'CLUB ACTIVITIES'},
    {image:'hero-portrait', collection:'portrait', label:['Photobooth Portraits','Photobooth Portraits'], tag:'PORTRAIT STUDIO'}
  ];
  let slide=0, filter='all', selected=null, photo=0;
  const label = pair => tr(pair[0],pair[1]);
  const categoryLabel = id => { const c=categories.find(x=>x[0]===id); return c ? tr(c[1],c[2]) : ''; };
  function renderHero() {
    const s=slides[slide];
    $('works-hero-image').src='works/thumbs/'+s.image+'.jpg';
    $('works-hero-caption').textContent=label(s.label);
    $('works-hero-tag').textContent='FEATURED / '+s.tag;
    $('works-slides').innerHTML=slides.map((x,i)=>`<button type="button" class="works-slide" data-slide="${i}" aria-label="${escape(label(x.label))}" aria-current="${i===slide}"></button>`).join('');
  }
  function renderFilters() {
    $('works-filters').innerHTML=categories.map(([id,th,en])=>`<button type="button" class="works-filter" data-filter="${id}" aria-pressed="${filter===id}">${escape(tr(th,en))}</button>`).join('');
  }
  function renderCards() {
    const list=collections.filter(c=>filter==='all' || c.category===filter);
    $('works-count').textContent=String(list.length).padStart(2,'0')+' '+tr('ชุดผลงาน','COLLECTIONS');
    $('works-grid').dataset.filtered=String(filter!=='all');
    $('works-grid').innerHTML=list.map(c=>{
      const number=String(collections.indexOf(c)+1).padStart(2,'0');
      return `<button type="button" class="works-card" data-collection="${c.id}">
        <img class="works-card-image" src="works/thumbs/${c.cover}.jpg" alt="" loading="lazy" decoding="async">
        <span class="works-card-number">NO. ${number}</span>
        <span class="works-card-copy">
          <span class="works-card-category">${escape(categoryLabel(c.category))}</span>
          <h3>${escape(label(c.title))}</h3>
          <p>${escape(label(c.description))}</p>
        </span><span class="works-card-arrow" aria-hidden="true">↗</span>
      </button>`;
    }).join('');
  }
  function renderPhoto() {
    if(!selected) return;
    $('works-dialog-image').src=selected.photos[photo];
    $('works-dialog-image').alt=label(selected.title)+' '+(photo+1);
    $('works-dialog-title').textContent=label(selected.title);
    $('works-dialog-count').textContent=String(photo+1).padStart(2,'0')+' / '+String(selected.photos.length).padStart(2,'0');
    $('works-dialog-prev').disabled=selected.photos.length<2;
    $('works-dialog-next').disabled=selected.photos.length<2;
  }
  function openCollection(id) {
    selected=collections.find(c=>c.id===id); if(!selected) return;
    photo=0; renderPhoto(); $('works-dialog').showModal();
  }
  function movePhoto(step) {
    if(!selected) return;
    photo=(photo+step+selected.photos.length)%selected.photos.length; renderPhoto();
  }
  $('works-slides').addEventListener('click',e=>{
    const b=e.target.closest('[data-slide]'); if(!b) return;
    slide=Number(b.dataset.slide); renderHero();
  });
  $('works-filters').addEventListener('click',e=>{
    const b=e.target.closest('[data-filter]'); if(!b) return;
    filter=b.dataset.filter; renderFilters(); renderCards();
  });
  $('works-grid').addEventListener('click',e=>{
    const b=e.target.closest('[data-collection]'); if(b) openCollection(b.dataset.collection);
  });
  $('works-hero-open').addEventListener('click',()=>openCollection(slides[slide].collection));
  $('works-explore').addEventListener('click',()=>$('works-selected').scrollIntoView({behavior:'smooth',block:'start'}));
  $('works-dialog-close').addEventListener('click',()=>$('works-dialog').close());
  $('works-dialog-prev').addEventListener('click',()=>movePhoto(-1));
  $('works-dialog-next').addEventListener('click',()=>movePhoto(1));
  $('works-dialog').addEventListener('click',e=>{ if(e.target===$('works-dialog')) $('works-dialog').close(); });
  $('works-dialog').addEventListener('keydown',e=>{
    if(e.key==='ArrowLeft') movePhoto(-1);
    if(e.key==='ArrowRight') movePhoto(1);
  });
  window.stopWorksShowcase=()=>{ if($('works-dialog').open) $('works-dialog').close(); };
  window.refreshWorksLanguage=()=>{ renderHero(); renderFilters(); renderCards(); if(selected) renderPhoto(); };
  window.refreshWorksLanguage();
})();
