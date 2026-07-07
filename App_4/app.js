// ============================================================
//  MAPA DE OPORTUNIDADES CON IA — app.js  (v2 elegante)
//  Conectado a Supabase · Bugs corregidos · Animaciones
// ============================================================

const SUPABASE_URL  = 'https://wkclufpxlvbjbomjsbjj.supabase.co';
const SUPABASE_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6IndrY2x1ZnB4bHZiamJvbWpzYmpqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODMwODE4MjMsImV4cCI6MjA5ODY1NzgyM30.egztobSSu231iWziuoEMGsUyJMBmqbntBOIA8DIIKhQ';

const { createClient } = supabase;
const db = createClient(SUPABASE_URL, SUPABASE_ANON);

// ── DOM refs ──────────────────────────────────────────────────
const grid           = document.getElementById('opportunities-grid');
const loadingState   = document.getElementById('loading-state');
const emptyState     = document.getElementById('empty-state');
const modalOverlay   = document.getElementById('modal-overlay');
const form           = document.getElementById('opportunity-form');
const formError      = document.getElementById('form-error');
const btnSubmit      = document.getElementById('btn-submit');
const btnSubmitTxt   = document.getElementById('btn-submit-text');
const btnSubmitLoad  = document.getElementById('btn-submit-loading');
const toastEl        = document.getElementById('toast');

const filterCity     = document.getElementById('filter-city');
const filterCountry  = document.getElementById('filter-country');
const filterCat      = document.getElementById('filter-category');

const countTotal     = document.getElementById('count-total');
const countCountries = document.getElementById('count-countries');
const countCities    = document.getElementById('count-cities');
const likesBubbleCount = document.getElementById('likes-bubble-count');
const likesBubbleInner = document.querySelector('.likes-bubble-inner');

// ── State ─────────────────────────────────────────────────────
let allOpportunities = [];
let likedIds = JSON.parse(localStorage.getItem('opp_liked_ids') || '[]');

// ── Canvas animated background ────────────────────────────────
(function initCanvas() {
  const canvas = document.getElementById('bg-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');

  const particles = [];
  const COUNT = 55;

  function resize() {
    canvas.width  = window.innerWidth;
    canvas.height = window.innerHeight;
  }
  resize();
  window.addEventListener('resize', resize);

  function randomHsl() {
    const hues = [260, 210, 190, 280];
    return hues[Math.floor(Math.random() * hues.length)];
  }

  for (let i = 0; i < COUNT; i++) {
    particles.push({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      r: Math.random() * 1.8 + 0.4,
      vx: (Math.random() - 0.5) * 0.22,
      vy: (Math.random() - 0.5) * 0.22,
      hue: randomHsl(),
      alpha: Math.random() * 0.5 + 0.15,
    });
  }

  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Draw connecting lines
    for (let i = 0; i < particles.length; i++) {
      for (let j = i + 1; j < particles.length; j++) {
        const dx = particles[i].x - particles[j].x;
        const dy = particles[i].y - particles[j].y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < 140) {
          ctx.beginPath();
          ctx.moveTo(particles[i].x, particles[i].y);
          ctx.lineTo(particles[j].x, particles[j].y);
          const alpha = (1 - dist / 140) * 0.06;
          ctx.strokeStyle = `hsla(250, 70%, 70%, ${alpha})`;
          ctx.lineWidth = 0.7;
          ctx.stroke();
        }
      }
    }

    // Draw particles
    particles.forEach(p => {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = `hsla(${p.hue}, 80%, 70%, ${p.alpha})`;
      ctx.fill();

      p.x += p.vx;
      p.y += p.vy;
      if (p.x < 0) p.x = canvas.width;
      if (p.x > canvas.width) p.x = 0;
      if (p.y < 0) p.y = canvas.height;
      if (p.y > canvas.height) p.y = 0;
    });

    requestAnimationFrame(draw);
  }
  draw();
})();

// ── Animated counter ──────────────────────────────────────────
function animateCount(el, target) {
  const start = parseInt(el.textContent) || 0;
  if (start === target) return;
  const duration = 600;
  const startTime = performance.now();

  function step(now) {
    const progress = Math.min((now - startTime) / duration, 1);
    const ease = 1 - Math.pow(1 - progress, 3);
    el.textContent = Math.round(start + (target - start) * ease);
    if (progress < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

function updateLikesBubble(data, bump = false) {
  const total = data.reduce((sum, o) => sum + (o.likes || 0), 0);
  animateCount(likesBubbleCount, total);
  if (bump && likesBubbleInner) {
    likesBubbleInner.classList.remove('bump');
    // Force reflow to restart animation
    void likesBubbleInner.offsetWidth;
    likesBubbleInner.classList.add('bump');
    likesBubbleInner.addEventListener('animationend', () => {
      likesBubbleInner.classList.remove('bump');
    }, { once: true });
  }
}

function updateStats(data) {
  animateCount(countTotal,     data.length);
  animateCount(countCountries, new Set(data.map(o => o.country.trim().toLowerCase())).size);
  animateCount(countCities,    new Set(data.map(o => o.city.trim().toLowerCase())).size);
  updateLikesBubble(data);
}

// ── Supabase ──────────────────────────────────────────────────
async function fetchOpportunities() {
  const { data, error } = await db
    .from('opportunities')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

async function insertOpportunity(payload) {
  const { data, error } = await db
    .from('opportunities')
    .insert([payload])
    .select()
    .single();
  if (error) throw error;
  return data;
}

async function incrementLike(id, currentLikes) {
  const { data, error } = await db
    .from('opportunities')
    .update({ likes: currentLikes + 1 })
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

// ── Helpers ───────────────────────────────────────────────────
function escHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDate(iso) {
  const d = new Date(iso);
  return d.toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' });
}

function potentialBadgeClass(potential) {
  if (potential.includes('Alto'))      return 'badge-alto';
  if (potential.includes('Medio'))     return 'badge-medio';
  if (potential.includes('Emergente')) return 'badge-emergente';
  return 'badge-medio';
}

// ── Card rendering ────────────────────────────────────────────
function createCard(op, delay = 0) {
  const isLiked = likedIds.includes(op.id);
  const card = document.createElement('article');
  card.className = 'card';
  card.dataset.id = op.id;
  card.style.animationDelay = `${delay}ms`;

  card.innerHTML = `
    <div class="card-accent"></div>
    <div class="card-body">
      <div class="card-header">
        <h3 class="card-title">${escHtml(op.name)}</h3>
        <span class="badge badge-category">${escHtml(op.category)}</span>
      </div>

      <div class="card-meta">
        <p class="card-location">📍 ${escHtml(op.city)}, ${escHtml(op.country)}</p>
        <span class="badge ${potentialBadgeClass(op.potential)}">${escHtml(op.potential)}</span>
      </div>

      <div class="card-section">
        <p class="card-label">⚠ Problema detectado</p>
        <p class="card-text">${escHtml(op.problem)}</p>
      </div>

      <div class="card-ai-box">
        <p class="card-label">🤖 Solución con IA</p>
        <p class="card-text">${escHtml(op.ai_solution)}</p>
      </div>
    </div>

    <div class="card-footer">
      <span class="card-date">${formatDate(op.created_at)}</span>
      <button
        class="btn-like ${isLiked ? 'liked' : ''}"
        id="like-btn-${op.id}"
        aria-label="Dar like a esta oportunidad"
        data-likes="${op.likes || 0}"
      >
        <span class="heart">${isLiked ? '❤️' : '🤍'}</span>
        <span id="like-count-${op.id}">${op.likes || 0}</span>
      </button>
    </div>
  `;

  card.querySelector('.btn-like').addEventListener('click', () => handleLike(op));
  return card;
}

function renderGrid(data) {
  grid.innerHTML = '';
  loadingState.classList.add('hidden');

  if (!data.length) {
    emptyState.classList.remove('hidden');
    return;
  }
  emptyState.classList.add('hidden');

  // Staggered entrance
  data.forEach((op, i) => {
    const card = createCard(op, Math.min(i * 60, 400));
    grid.appendChild(card);
  });
}

// ── Filtering ─────────────────────────────────────────────────
function applyFilters() {
  const city    = filterCity.value.trim().toLowerCase();
  const country = filterCountry.value.trim().toLowerCase();
  const cat     = filterCat.value;

  const filtered = allOpportunities.filter(op => {
    const matchCity    = !city    || op.city.toLowerCase().includes(city);
    const matchCountry = !country || op.country.toLowerCase().includes(country);
    const matchCat     = !cat     || op.category === cat;
    return matchCity && matchCountry && matchCat;
  });

  renderGrid(filtered);
}

filterCity.addEventListener('input',    applyFilters);
filterCountry.addEventListener('input', applyFilters);
filterCat.addEventListener('change',    applyFilters);
document.getElementById('btn-clear-filters').addEventListener('click', () => {
  filterCity.value = '';
  filterCountry.value = '';
  filterCat.value = '';
  applyFilters();
});

// ── Like handler ──────────────────────────────────────────────
async function handleLike(op) {
  const btn = document.getElementById(`like-btn-${op.id}`);
  if (!btn || btn.disabled) return;

  if (likedIds.includes(op.id)) {
    showToast('¡Ya votaste por esta oportunidad! 😊', 'error');
    return;
  }

  btn.disabled = true;

  try {
    const updated = await incrementLike(op.id, op.likes || 0);
    op.likes = updated.likes;

    const countEl = document.getElementById(`like-count-${op.id}`);
    if (countEl) countEl.textContent = updated.likes;

    btn.classList.add('liked');
    const heart = btn.querySelector('.heart');
    if (heart) heart.textContent = '❤️';

    // Heart pop animation
    btn.style.transform = 'scale(1.25)';
    setTimeout(() => { btn.style.transform = ''; btn.style.transition = 'transform 0.3s'; }, 150);

    likedIds.push(op.id);
    localStorage.setItem('opp_liked_ids', JSON.stringify(likedIds));
    updateLikesBubble(allOpportunities, true);
    showToast('¡Like guardado en Supabase! ❤️', 'success');
  } catch (err) {
    console.error('Like error:', err);
    showToast('Error al guardar el like. Intenta de nuevo.', 'error');
    btn.disabled = false;
  }
}

// ── Modal ─────────────────────────────────────────────────────
document.getElementById('btn-open-modal').addEventListener('click', openModal);
document.getElementById('btn-close-modal').addEventListener('click', closeModal);
modalOverlay.addEventListener('pointerdown', e => { if (e.target === modalOverlay) closeModal(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !modalOverlay.classList.contains('hidden')) closeModal(); });

function openModal() {
  modalOverlay.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  setTimeout(() => form.querySelector('#f-name')?.focus(), 100);
}

function closeModal() {
  modalOverlay.classList.add('hidden');
  document.body.style.overflow = '';
  clearFormErrors();
}

// ── Form submit ───────────────────────────────────────────────
form.addEventListener('submit', async e => {
  e.preventDefault();
  clearFormErrors();

  const name        = document.getElementById('f-name').value.trim();
  const city        = document.getElementById('f-city').value.trim();
  const country     = document.getElementById('f-country').value.trim();
  const problem     = document.getElementById('f-problem').value.trim();
  const ai_solution = document.getElementById('f-ai-solution').value.trim();
  const category    = document.getElementById('f-category').value;
  const potential   = document.getElementById('f-potential').value;

  const errors = [];
  if (!name)        { markError('f-name');        errors.push('Nombre'); }
  if (!city)        { markError('f-city');        errors.push('Ciudad'); }
  if (!country)     { markError('f-country');     errors.push('País'); }
  if (!problem)     { markError('f-problem');     errors.push('Problema'); }
  if (!ai_solution) { markError('f-ai-solution'); errors.push('Solución con IA'); }
  if (!category)    { markError('f-category');    errors.push('Categoría'); }
  if (!potential)   { markError('f-potential');   errors.push('Potencial'); }

  if (errors.length) {
    showFormError(`Completa los campos obligatorios: ${errors.join(', ')}.`);
    return;
  }

  setSubmitLoading(true);

  try {
    await insertOpportunity({ name, city, country, problem, ai_solution, category, potential, likes: 0 });
    closeModal();
    form.reset();
    showToast('✅ ¡Oportunidad publicada para todos!', 'success');
    await loadAll();
  } catch (err) {
    console.error('Insert error:', err);
    showFormError('Error al guardar en Supabase. Comprueba tu conexión e intenta de nuevo.');
  } finally {
    setSubmitLoading(false);
  }
});

// ── Form helpers ──────────────────────────────────────────────
function setSubmitLoading(on) {
  btnSubmitTxt.classList.toggle('hidden', on);
  btnSubmitLoad.classList.toggle('hidden', !on);
  btnSubmit.disabled = on;
}

function markError(id) {
  const el = document.getElementById(id);
  if (el) el.classList.add('error');
}

function clearFormErrors() {
  form.querySelectorAll('.error').forEach(el => el.classList.remove('error'));
  formError.classList.add('hidden');
  formError.textContent = '';
}

function showFormError(msg) {
  formError.textContent = msg;
  formError.classList.remove('hidden');
}

// ── Toast (bug fix: remove hidden before setting class) ───────
let toastTimer;
function showToast(msg, type = '') {
  clearTimeout(toastTimer);
  toastEl.classList.remove('hidden', 'success', 'error');
  toastEl.textContent = msg;
  if (type) toastEl.classList.add(type);
  toastTimer = setTimeout(() => toastEl.classList.add('hidden'), 3500);
}

// ── Bootstrap ─────────────────────────────────────────────────
async function loadAll() {
  loadingState.classList.remove('hidden');
  emptyState.classList.add('hidden');
  grid.innerHTML = '';

  try {
    allOpportunities = await fetchOpportunities();
    updateStats(allOpportunities);
    applyFilters();
  } catch (err) {
    console.error('Fetch error:', err);
    loadingState.classList.add('hidden');
    showToast('Error al conectar con Supabase. Revisa tu conexión.', 'error');
  }
}

loadAll();
