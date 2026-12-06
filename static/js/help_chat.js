/* ── Deep2Lead Help Chatbot ───────────────────────────────── */

(function () {
    const SUGGESTIONS = [
        "What is a SMILES string?",
        "How do I win a battle?",
        "What is QED?",
        "What are amino acids?",
        "Explain the composite score",
        "What is drug binding?",
        "How does Tamiflu work?",
        "What is drug resistance?",
    ];

    let panelOpen = false;
    let isWaiting = false;

    function init() {
        // Auth gate — Science Tutor is only for signed-in users.
        // The server context_processor sets window.USER_IS_REAL.
        if (!window.USER_IS_REAL) {
            window.openHelpChat = function () { /* no-op when signed-out */ };
            return;
        }
        _buildUI();
        _bindEvents();
    }

    function _buildUI() {
        // Floating button
        const btn = document.createElement('button');
        btn.id = 'helpChatBtn';
        btn.title = 'Ask the Science Tutor';
        btn.innerHTML = `🔬<span class="chat-badge">NEW</span>`;
        document.body.appendChild(btn);

        // Chat panel (hidden by default)
        const panel = document.createElement('div');
        panel.id = 'helpChatPanel';
        panel.style.display = 'none';
        panel.innerHTML = `
            <div class="chat-header">
                <span class="chat-header-icon">🧬</span>
                <div class="chat-header-text">
                    <div class="chat-header-title">SCIENCE TUTOR</div>
                    <div class="chat-header-sub">Ask about drug discovery, the game, or any enemy</div>
                </div>
                <button class="chat-close-btn" id="chatCloseBtn">✕</button>
            </div>
            <div class="chat-messages" id="chatMessages"></div>
            <div class="chat-suggestions" id="chatSuggestions"></div>
            <div class="chat-input-row">
                <textarea class="chat-input" id="chatInput"
                    placeholder="Ask anything about the game or drug science…"
                    rows="1" maxlength="500"></textarea>
                <button class="chat-send-btn" id="chatSendBtn" title="Send">↑</button>
            </div>
        `;
        document.body.appendChild(panel);

        _renderSuggestions();
        _addBotMessage("Hi! I'm your Science Tutor 🧬 Ask me anything about the game, your Target Enemy, SMILES strings, drug discovery — whatever you're curious about!");
    }

    function _bindEvents() {
        document.getElementById('helpChatBtn').addEventListener('click', () => {
            panelOpen ? _closePanel() : _openPanel();
        });

        document.getElementById('chatCloseBtn').addEventListener('click', _closePanel);

        const sendBtn  = document.getElementById('chatSendBtn');
        const inputEl  = document.getElementById('chatInput');

        sendBtn.addEventListener('click', _sendMessage);
        inputEl.addEventListener('keydown', e => {
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); _sendMessage(); }
        });
        inputEl.addEventListener('input', () => {
            inputEl.style.height = 'auto';
            inputEl.style.height = Math.min(inputEl.scrollHeight, 100) + 'px';
        });
    }

    function _openPanel() {
        panelOpen = true;
        document.getElementById('helpChatPanel').style.display = 'flex';
        document.getElementById('helpChatBtn').classList.remove('has-unread');
        setTimeout(() => document.getElementById('chatInput')?.focus(), 100);
    }

    function _closePanel() {
        panelOpen = false;
        document.getElementById('helpChatPanel').style.display = 'none';
    }

    function _renderSuggestions() {
        const container = document.getElementById('chatSuggestions');
        if (!container) return;
        const shuffled = [...SUGGESTIONS].sort(() => Math.random() - 0.5).slice(0, 4);
        container.innerHTML = shuffled.map(s =>
            `<button class="chat-suggestion-chip" data-q="${_esc(s)}">${_esc(s)}</button>`
        ).join('');
        container.querySelectorAll('.chat-suggestion-chip').forEach(chip => {
            chip.addEventListener('click', () => {
                const input = document.getElementById('chatInput');
                if (input) input.value = chip.dataset.q;
                _sendMessage();
            });
        });
    }

    async function _sendMessage() {
        if (isWaiting) return;
        const input = document.getElementById('chatInput');
        const msg   = (input?.value || '').trim();
        if (!msg) return;

        input.value = '';
        input.style.height = 'auto';

        _addUserMessage(msg);
        _showTyping();
        isWaiting = true;
        document.getElementById('chatSendBtn').disabled = true;

        // Build context from page
        const context = _getPageContext();

        try {
            const resp = await fetch('/api/v3/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ message: msg, context }),
            });
            const data = await resp.json();
            _removeTyping();
            if (!resp.ok || data.error) {
                _addBotMessage(data.error || "Sorry, the tutor is unavailable right now. Try again in a moment!");
            } else {
                _addBotMessage(data.reply);
                // Refresh suggestions after each exchange
                _renderSuggestions();
            }
        } catch {
            _removeTyping();
            _addBotMessage("Connection error — make sure the app is running and try again!");
        } finally {
            isWaiting = false;
            document.getElementById('chatSendBtn').disabled = false;
        }
    }

    function _addUserMessage(text) {
        const msgs = document.getElementById('chatMessages');
        const div  = document.createElement('div');
        div.className = 'chat-msg user';
        div.innerHTML = `
            <div class="chat-msg-bubble">${_esc(text)}</div>
            <div class="chat-msg-time">${_time()}</div>
        `;
        msgs.appendChild(div);
        _scrollBottom();
    }

    function _addBotMessage(text) {
        const msgs = document.getElementById('chatMessages');
        const div  = document.createElement('div');
        div.className = 'chat-msg bot';
        div.innerHTML = `
            <div class="chat-msg-bubble">${_formatBotText(text)}</div>
            <div class="chat-msg-time">${_time()}</div>
        `;
        msgs.appendChild(div);
        _scrollBottom();
        if (!panelOpen) {
            document.getElementById('helpChatBtn').classList.add('has-unread');
        }
    }

    function _showTyping() {
        const msgs = document.getElementById('chatMessages');
        const div  = document.createElement('div');
        div.id = 'chatTyping';
        div.className = 'chat-msg bot';
        div.innerHTML = `<div class="chat-typing"><span></span><span></span><span></span></div>`;
        msgs.appendChild(div);
        _scrollBottom();
    }

    function _removeTyping() {
        document.getElementById('chatTyping')?.remove();
    }

    function _scrollBottom() {
        const msgs = document.getElementById('chatMessages');
        if (msgs) msgs.scrollTop = msgs.scrollHeight;
    }

    function _getPageContext() {
        const path = window.location.pathname;
        if (window.GAME_BOSS_NAME) return `playing a battle against ${window.GAME_BOSS_NAME} (${window.GAME_BOSS_ID})`;
        if (path.includes('/game/pathohunt-3d') && !path.includes('/tutorial')) return "on the game enemy selection screen";
        if (path.includes('/tutorial')) return "reading the tutorial";
        if (path.includes('/leaderboard')) return "viewing the leaderboard";
        if (path.includes('/competitions')) return "viewing competitions";
        if (path.includes('/run-3d')) return "running a 3D chemistry experiment";
        return "exploring Deep2Lead";
    }

    function _formatBotText(text) {
        // Convert **bold** and line breaks
        return _esc(text)
            .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
            .replace(/\n/g, '<br>');
    }

    function _esc(s) {
        return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    }

    function _time() {
        return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }

    // Initialize after DOM ready
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    // Expose so quiz.js can trigger it
    window.openHelpChat = function(question) {
        _openPanel();
        if (question) {
            const input = document.getElementById('chatInput');
            if (input) {
                input.value = question;
                _sendMessage();
            }
        }
    };
})();
