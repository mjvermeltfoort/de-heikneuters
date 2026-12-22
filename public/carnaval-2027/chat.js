import { chatUrl } from './config.js';

const thread = document.querySelector('#thread');
const choices = document.querySelector('#choices');
const notice = document.querySelector('#status');
const restart = document.querySelector('#restart');
const form = document.querySelector('form');
const input = form.querySelector('textarea');
const messages = [];
let conversationId;
let busy = false;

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
  const response = await fetch(chatUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(90000)
  });
  if (!response.ok) throw new Error();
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
  } catch {
    notice.textContent = action === 'confirm'
      ? 'Geen bevestiging ontvangen. Het is onzeker of je aanmelding is opgeslagen.'
      : 'Kneut kon geen antwoord ophalen. Probeer het nog eens.';
    button('Opnieuw proberen', () => send(action, text, requestId, true));
    choices.firstElementChild.focus();
  } finally {
    busy = false;
    restart.disabled = false;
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
send('start');
