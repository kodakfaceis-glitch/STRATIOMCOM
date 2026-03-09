(function () {
  const STORAGE_KEY = 'chat_widget_session_id';
  const defaultConfig = {
    baseUrl: null,
    apiUrl: null,
    title: 'Онлайн-консультант',
    subtitle: 'Ответим на ваш запрос',
    launcherText: '💬',
    cssUrl: null
  };

  function getConfig() {
    const globalCfg = window.ChatWidgetConfig || window.CHAT_WIDGET_CONFIG || {};
    return Object.assign({}, defaultConfig, globalCfg);
  }

  function getSessionId() {
    const existing = localStorage.getItem(STORAGE_KEY);
    if (existing) return existing;
    const id = 'sess_' + Math.random().toString(36).slice(2);
    localStorage.setItem(STORAGE_KEY, id);
    return id;
  }

  function createElement(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (typeof text === 'string') el.textContent = text;
    return el;
  }

  function ensureCss(config) {
    const href = config.cssUrl || ((config.baseUrl || window.location.origin).replace(/\/+$/, '') + '/widget.css');
    if ([...document.querySelectorAll('link[rel="stylesheet"]')].some(link => link.href === href)) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    document.head.appendChild(link);
  }

  function createWidget() {
    const config = getConfig();
    const baseUrl = (config.baseUrl || window.location.origin).replace(/\/+$/, '');
    const apiUrl = config.apiUrl || (baseUrl + '/api/chat/message');
    ensureCss(config);

    let sessionId = getSessionId();
    let state = 'ASK_INTENT';
    let lead = { intent: '', name: '', phone: '', comment: '' };
    let isSending = false;

    const launcher = createElement('div', 'chat-widget-launcher', config.launcherText);
    const win = createElement('div', 'chat-widget-window');
    const header = createElement('div', 'chat-widget-header');
    const headerTitle = createElement('div', 'chat-widget-header-title');
    const headerTitleText = createElement('div', null, config.title);
    const headerSubtitle = createElement('div', 'chat-widget-header-subtitle', config.subtitle);
    const headerClose = createElement('div', 'chat-widget-header-close', '×');
    const messages = createElement('div', 'chat-widget-messages');
    const inputWrap = createElement('div', 'chat-widget-input');
    const input = createElement('input', 'chat-widget-input-field');
    const sendBtn = createElement('button', 'chat-widget-input-button', 'Отправить');

    headerTitle.appendChild(headerTitleText);
    headerTitle.appendChild(headerSubtitle);
    header.appendChild(headerTitle);
    header.appendChild(headerClose);

    input.type = 'text';
    input.placeholder = 'Напишите сообщение...';
    inputWrap.appendChild(input);
    inputWrap.appendChild(sendBtn);

    win.appendChild(header);
    win.appendChild(messages);
    win.appendChild(inputWrap);
    document.body.appendChild(launcher);
    document.body.appendChild(win);
    win.style.display = 'none';

    function appendMessage(text, from) {
      const bubble = createElement('div', 'chat-widget-message');
      bubble.classList.add(from === 'bot' ? 'chat-widget-message-bot' : 'chat-widget-message-user');
      bubble.textContent = text;
      messages.appendChild(bubble);
      messages.scrollTop = messages.scrollHeight;
    }

    function setSending(flag) {
      isSending = flag;
      sendBtn.disabled = flag;
      input.disabled = flag;
    }

    async function sendMessage(text) {
      if (!text || isSending) return;
      appendMessage(text, 'user');
      setSending(true);

      try {
        const resp = await fetch(apiUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId, state, lead, message: text })
        });

        if (!resp.ok) {
          appendMessage('Ошибка сервера. Попробуйте позже.', 'bot');
          return;
        }

        const data = await resp.json();
        if (typeof data.reply === 'string' && typeof data.state === 'string' && typeof data.lead === 'object') {
          state = data.state;
          lead = data.lead;
          appendMessage(data.reply, 'bot');
        } else {
          appendMessage('Неожиданный ответ от сервера.', 'bot');
        }
      } catch (e) {
        console.error(e);
        appendMessage('Не удалось связаться с сервером.', 'bot');
      } finally {
        setSending(false);
      }
    }

    launcher.addEventListener('click', () => {
      const isOpen = win.style.display === 'block';
      win.style.display = isOpen ? 'none' : 'block';
      if (!isOpen && messages.children.length === 0) {
        appendMessage('Здравствуйте! Кратко опишите, чем можем помочь.', 'bot');
      }
    });

    headerClose.addEventListener('click', () => { win.style.display = 'none'; });
    sendBtn.addEventListener('click', () => {
      const text = input.value.trim();
      if (!text) return;
      input.value = '';
      sendMessage(text);
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendBtn.click();
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', createWidget);
  } else {
    createWidget();
  }
})();
