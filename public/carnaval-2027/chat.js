import { chatUrl } from './config.js';

const thread = document.querySelector('#thread');
const choices = document.querySelector('#choices');
const notice = document.querySelector('#status');
const restart = document.querySelector('#restart');
const form = document.querySelector('footer form');
const input = form.querySelector('textarea');
const messages = [];
let conversationId;
let busy = false;

const pinDialog = document.querySelector('#pin');
const pinForm = document.querySelector('#pin-form');
const pinInput = document.querySelector('#pin-input');
const pinBoxes = [...document.querySelectorAll('.pin-boxes span')];
const pinError = document.querySelector('#pin-error');
const pinSubmit = document.querySelector('#pin-submit');
const pinKey = 'carnaval-2027-pincode';
// Eerdere versie bewaarde de pincode blijvend; ruim die op.
try { localStorage.removeItem(pinKey); } catch {}
let pincode = loadPin();
let afterPin = null; // Verzoek dat wacht op een (juiste) pincode.

// Opslag kan geblokkeerd zijn; de pincode geldt dan tot de pagina ververst.
function loadPin() {
  try { return sessionStorage.getItem(pinKey) ?? ''; } catch { return ''; }
}
function savePin(value) {
  try {
    if (value) sessionStorage.setItem(pinKey, value);
    else sessionStorage.removeItem(pinKey);
  } catch {}
}

function drawPin() {
  pinBoxes.forEach((box, index) => {
    box.textContent = pinInput.value[index] ?? '';
    box.className = index === pinInput.value.length ? 'current' : '';
  });
}

function showPinError(message, invalid = true) {
  pinError.textContent = message;
  if (message && invalid) pinInput.setAttribute('aria-invalid', 'true');
  else pinInput.removeAttribute('aria-invalid');
}

function askPin(next, message = '', invalid = true) {
  afterPin = next;
  if (!pinDialog.open) {
    pinInput.value = message ? pincode : '';
    pinDialog.showModal();
  }
  showPinError(message, invalid);
  drawPin();
  pinInput.focus();
}

function closePin() {
  afterPin = null;
  if (pinDialog.open) pinDialog.close();
}

document.querySelector('#demo').hidden = Boolean(chatUrl);

function demo(action) {
  if (action === 'start') {
    return {
      message: 'Alaaf! Ik ben Kneut. 🎉\nZal ik je laten zien hoe aanmelden straks werkt?',
      status: 'active',
      actions: [{ type: 'reply', label: 'Ja, laat maar zien!', value: 'Ja, laat maar zien!' }]
    };
  }
  return {
    message: 'Je vertelt me voor wie je je wilt aanmelden en waar je bij wilt zijn. Ik zet alles op een rij. Je kunt je keuzes aanpassen voordat je bevestigt.\n\nDit was de demo. Er is niets opgeslagen.',
    status: 'completed'
  };
}

function bubble(role, text) {
  const row = document.createElement('article');
  if (role === 'assistant') {
    const avatar = new Image(38, 38);
    avatar.src = './kneut.webp';
    avatar.alt = 'Kneut';
    row.append(avatar);
  } else {
    row.className = 'me';
    row.setAttribute('aria-label', 'Jij');
  }
  const content = document.createElement('p');
  content.textContent = text;
  row.append(content);
  thread.append(row);
  thread.scrollTop = thread.scrollHeight;
}

function button(label, handler) {
  const element = document.createElement('button');
  element.textContent = label;
  element.onclick = handler;
  choices.append(element);
}

async function request(payload) {
  if (!chatUrl) return demo(payload.action);
  const headers = { 'Content-Type': 'application/json' };
  if (pincode) headers['X-Pincode'] = pincode;
  const response = await fetch(chatUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(90000)
  });
  if (!response.ok) {
    const problem = await response.json().catch(() => null);
    const error = new Error(typeof problem?.message === 'string' ? problem.message.trim() : '');
    error.status = response.status;
    error.code = problem?.code;
    throw error;
  }
  const data = await response.json();
  if (typeof data?.message !== 'string' || !data.message.trim() ||
      !['active', 'review', 'completed'].includes(data.status) ||
      !Array.isArray(data.actions ?? [])) throw new Error();
  return data;
}

async function send(action, text = '', requestId = crypto.randomUUID(), retry = false) {
  if (busy) return;
  busy = true;
  restart.disabled = true;
  choices.replaceChildren();
  form.hidden = true;
  if (text && !retry) bubble('user', text);
  notice.textContent = 'Kneut denkt na…';
  const context = text ? [...messages, { role: 'user', content: text }] : messages;
  try {
    const data = await request({
      application: 'carnaval-aanmelding', action, requestId, conversationId, messages: context
    });
    savePin(pincode);
    closePin();
    conversationId = data.conversationId ?? conversationId;
    if (text) {
      messages.push(context.at(-1));
    }
    messages.push({ role: 'assistant', content: data.message });
    bubble('assistant', data.message);
    notice.textContent = '';
    input.value = '';
    input.style.height = '';
    if (data.status !== 'completed') {
      for (const item of data.actions ?? []) {
        if (typeof item?.label !== 'string' || !item.label.trim()) continue;
        if (item.type === 'reply' && typeof item.value === 'string' && item.value.trim()) {
          button(item.label, () => send('message', item.value));
        } else if (item.type === 'confirm' && data.status === 'review') {
          button('Aanmelding bevestigen', () => send('confirm'));
        }
      }
      form.hidden = !chatUrl;
    } else {
      notice.textContent = 'Gesprek afgerond';
    }
    thread.scrollTop = thread.scrollHeight;
    if (!form.hidden && matchMedia('(pointer: fine)').matches) input.focus();
    else if (action !== 'start') choices.firstElementChild?.focus();
  } catch (error) {
    const again = () => send(action, text, requestId, true);
    if (['INVALID_PINCODE', 'PINCODE_REQUIRED'].includes(error.code)) {
      // Er is niets verwerkt: hetzelfde verzoek gaat door met de nieuwe pincode.
      savePin('');
      notice.textContent = '';
      askPin(again, error.message || 'Deze pincode klopt niet. Kijk nog eens naar de hint en probeer het opnieuw.');
      return;
    }
    const limited = error.status === 429
      ? error.message || 'Je hebt het te vaak geprobeerd. Probeer het later nog eens.'
      : '';
    if (limited && pinDialog.open) {
      notice.textContent = '';
      askPin(again, limited, false);
      return;
    }
    closePin();
    notice.textContent = limited || (action === 'confirm'
      ? 'Geen bevestiging ontvangen. Het is onzeker of je aanmelding is opgeslagen.'
      : 'Kneut kon geen antwoord ophalen. Probeer het nog eens.');
    button('Opnieuw proberen', again);
    choices.firstElementChild.focus();
  } finally {
    busy = false;
    restart.disabled = false;
    pinSubmit.disabled = false;
    pinSubmit.textContent = 'Verder';
  }
}

restart.onclick = () => {
  if (chatUrl && messages.length && !confirm('Het gesprek wissen en opnieuw beginnen?')) return;
  messages.length = 0;
  conversationId = undefined;
  thread.replaceChildren();
  input.value = '';
  send('start');
};
input.oninput = () => {
  input.style.height = 'auto';
  input.style.height = input.scrollHeight + 2 + 'px';
};
input.onkeydown = event => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    form.requestSubmit();
  }
};
form.onsubmit = event => {
  event.preventDefault();
  if (input.value.trim()) send('message', input.value.trim());
};

pinInput.oninput = () => {
  let digits = pinInput.value.replace(/\D/g, '');
  // Na een foute pincode begint het volgende cijfer een nieuwe poging.
  if (digits.length > 4 && pinInput.hasAttribute('aria-invalid')) digits = digits.slice(4);
  pinInput.value = digits.slice(0, 4);
  showPinError('');
  drawPin();
};
pinInput.onfocus = pinInput.onclick = () => pinInput.setSelectionRange(4, 4);
pinForm.onsubmit = event => {
  event.preventDefault();
  if (busy) return;
  if (pinInput.value.length < 4) {
    showPinError('Vul alle 4 de cijfers in.', false);
    pinInput.focus();
    return;
  }
  pincode = pinInput.value;
  pinSubmit.disabled = true;
  pinSubmit.textContent = 'Even controleren…';
  showPinError('');
  afterPin();
};
// Escape of de terugknop mag het pincodescherm niet wegklikken.
pinDialog.oncancel = event => event.preventDefault();
pinDialog.onclose = () => { if (afterPin) askPin(afterPin, pinError.textContent, pinInput.hasAttribute('aria-invalid')); };

if (chatUrl && !pincode) askPin(() => send('start'));
else send('start');
