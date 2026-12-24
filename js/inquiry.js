/*
 * ALGORITHM HAVEN RESORT - contact display and local enquiry workflow.
 *
 * Local drafts only. The submit handler is the integration point for a future service.
 */
(function () {
  'use strict';

  const R = (window.Resort = window.Resort || {});
  const $ = (id) => document.getElementById(id);
  const esc = (text) => String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function today() {
    const d = new Date();
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
  }

  function renderContact() {
    const c = R.config.contact;
    $('contact-address').textContent = c.address;
    $('contact-phone').textContent = c.telephone;
    $('contact-email').textContent = c.email;
    $('contact-hours').textContent = c.hours;
    $('contact-note').textContent = c.note;
    $('contact-social').innerHTML = c.social.map((s) =>
      `<li><span>${esc(s.label)}</span>${
        /^https:\/\//i.test(s.url) ? `<a href="${esc(s.url)}" rel="noopener noreferrer">${esc(s.value)}</a>` : `<span class="placeholder">${esc(s.value)}</span>`
      }</li>`).join('');
  }

  function renderForm() {
    const cfg = R.config.inquiry;
    $('inquiry-note').textContent = cfg.note;
    $('inq-type').innerHTML = '<option value="">Choose an enquiry type</option>' +
      cfg.types.map((t) => `<option value="${esc(t.value)}">${esc(t.label)}</option>`).join('');
    $('inq-guests').max = String(cfg.maxGuests);
    $('inq-date').min = today();
  }

  function typeLabel(value) {
    const t = R.config.inquiry.types.find((item) => item.value === value);
    return t ? t.label : value;
  }

  function clearError(field) {
    field.removeAttribute('aria-invalid');
    field.removeAttribute('aria-describedby');
    $(field.id + '-error')?.remove();
  }

  function feedback(state, html) {
    const el = $('inquiry-feedback');
    el.dataset.state = state;
    el.innerHTML = html;
    el.hidden = false;
  }

  function clearFeedback() {
    $('inquiry-form').querySelectorAll('[aria-invalid]').forEach(clearError);
    $('inquiry-feedback').hidden = true;
    $('inquiry-feedback').dataset.state = '';
    $('inquiry-feedback').innerHTML = '';
  }

  function summary(values) {
    return `<dl class="enquiry-summary">
      <dt>Enquiry type</dt><dd>${esc(typeLabel(values.type))}</dd>
      <dt>Guest name</dt><dd>${esc(values.name)}</dd>
      <dt>Email</dt><dd>${esc(values.email)}</dd>
      ${values.phone ? `<dt>Telephone</dt><dd>${esc(values.phone)}</dd>` : ''}
      <dt>Preferred date</dt><dd>${esc(values.date)}</dd>
      <dt>Guests</dt><dd>${esc(values.guests)}</dd>
      ${values.requests ? `<dt>Additional requests</dt><dd>${esc(values.requests)}</dd>` : ''}
    </dl>`;
  }

  function plainText(values) {
    return [
      'Algorithm Haven Resort — Guest enquiry (not a reservation)',
      `Type: ${typeLabel(values.type)}`,
      `Name: ${values.name}`,
      `Email: ${values.email}`,
      values.phone ? `Telephone: ${values.phone}` : '',
      `Preferred date: ${values.date}`,
      `Guests: ${values.guests}`,
      values.requests ? `Additional requests: ${values.requests}` : '',
    ].filter(Boolean).join('\n');
  }

  function validate() {
    const values = {
      type: $('inq-type').value,
      name: $('inq-name').value.trim(),
      email: $('inq-email').value.trim(),
      phone: $('inq-phone').value.trim(),
      date: $('inq-date').value,
      guests: $('inq-guests').value.trim(),
      requests: $('inq-requests').value.trim(),
    };
    const errors = new Map();
    const allowed = R.config.inquiry.types.map((t) => t.value);
    if (!allowed.includes(values.type)) errors.set('inq-type', 'Choose an enquiry type.');
    if (!values.name) errors.set('inq-name', 'Enter your name.');
    if (!$('inq-email').validity.valid || !/\.[^@.]+$/.test(values.email)) errors.set('inq-email', 'Enter a valid email address.');
    $('inq-date').min = today();
    if (!$('inq-date').validity.valid) errors.set('inq-date', 'Choose today or a future date.');
    const guests = Number(values.guests);
    if (!values.guests || !Number.isInteger(guests) || guests < 1 || guests > R.config.inquiry.maxGuests) {
      errors.set('inq-guests', `Enter a whole number from 1 to ${R.config.inquiry.maxGuests}.`);
    }
    return { values: { ...values, guests }, errors };
  }

  function init() {
    renderContact();
    renderForm();
    const form = $('inquiry-form');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      clearFeedback();
      const result = validate();
      if (result.errors.size) {
        for (const [id,message] of result.errors) {
          const error = document.createElement('small');
          error.id = id + '-error';
          error.textContent = message;
          $(id).after(error);
          $(id).setAttribute('aria-invalid','true');
          $(id).setAttribute('aria-describedby',error.id);
        }
        feedback('error', 'Check the highlighted fields before preparing your enquiry.');
        form.querySelector('[aria-invalid]').focus();
        return;
      }
      feedback('success', `<strong>Enquiry prepared — no reservation has been made.</strong>
        <p>Review the details below. Nothing has been sent or stored.</p>
        ${summary(result.values)}
        <div class="feedback-actions">
          <button type="button" class="text-link" id="copy-enquiry">Copy enquiry details <svg><use href="#arrow"/></svg></button>
          <button type="button" class="text-link" id="new-enquiry">Start another enquiry <svg><use href="#arrow"/></svg></button>
        </div>`);
      $('inquiry-feedback').focus({preventScroll:true});
      $('inquiry-feedback').scrollIntoView({block:'nearest'});
      const copy = $('copy-enquiry');
      copy.onclick = async () => {
        const text = plainText(result.values);
        try {
          await navigator.clipboard.writeText(text);
          copy.textContent = 'Copied to clipboard';
        } catch {
          copy.textContent = 'Copy unavailable — select the details above';
        }
      };
      $('new-enquiry').onclick = () => {
        form.reset();
        $('inq-date').min = today();
        clearFeedback();
        $('inq-type').focus();
      };
    });

    form.querySelector('[type="submit"]').disabled = false;
    form.addEventListener('input', (e) => {
      if (e.target.hasAttribute('aria-invalid')) clearError(e.target);
      if (!form.querySelector('[aria-invalid]')) clearFeedback();
    });

    document.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-inquiry]');
      if (!btn) return;
      const value = btn.dataset.inquiry;
      if (R.config.inquiry.types.some((t) => t.value === value)) {
        $('inq-type').value = value;
      }
      clearFeedback();
      $('inq-name').focus({preventScroll:true});
      form.scrollIntoView({block:'start'});
    });
  }

  R.inquiry = { init };
})();
