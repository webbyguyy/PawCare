import { initAuth } from './src/js/auth/ui.js';

const pages=[...document.querySelectorAll('.page')];
const navlinks=[...document.querySelectorAll('.navlinks a')];
function showPage(id){
  const target=document.getElementById(id)||document.getElementById('home');
  if(['pets','profile-page'].includes(target.id)&&!window.pawcareAuth?.user){window.pawcareAuth?.open();return;}
  pages.forEach(page=>page.classList.toggle('active',page===target));
  navlinks.forEach(link=>link.classList.toggle('active',link.dataset.page===id));
  document.querySelector('.navlinks').classList.remove('open');
  window.scrollTo({top:0,behavior:'smooth'});
}
window.pawcareNavigate = showPage;
document.addEventListener('click',event=>{
  const route=event.target.closest('[data-page]');
  if(route){event.preventDefault();showPage(route.dataset.page);return;}
  if(event.target.closest('.brand')){event.preventDefault();showPage('home');return;}
  if(event.target.closest('#profile')){showPage('profile-page');return;}
  if(event.target.closest('#logout')){window.pawcareAuth?.signOut();return;}
  if(event.target.closest('.add-pet')){document.getElementById('pet-modal').classList.add('open');return;}
  const book=event.target.closest('.book');
  if(book){document.getElementById('booking-vet').textContent=book.dataset.vet;document.getElementById('booking-dept').textContent=book.dataset.dept;document.getElementById('appointment-modal').classList.add('open');return;}
  if(event.target.closest('.close')||event.target.classList.contains('modal-backdrop')){document.querySelectorAll('.modal-backdrop').forEach(modal=>modal.classList.remove('open'));return;}
  const filter=event.target.closest('.pill');
  if(filter){document.querySelectorAll('.pill').forEach(pill=>pill.classList.toggle('selected',pill===filter));return;}
});
document.getElementById('menu-toggle').addEventListener('click',()=>document.querySelector('.navlinks').classList.toggle('open'));
document.addEventListener('keydown',event=>{if(event.key==='Escape'){document.querySelectorAll('.modal-backdrop').forEach(modal=>modal.classList.remove('open'));window.pawcareAuth?.close();}});
document.querySelectorAll('form').forEach(form=>form.addEventListener('submit',event=>event.preventDefault()));

initAuth();
