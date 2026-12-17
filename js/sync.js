/*
 * Verbindung Tafel (TV) <-> Pult (Moderator) über WebRTC mit PeerJS.
 *
 * - Die Tafel meldet sich beim kostenlosen PeerJS-Vermittlungsserver unter einer
 *   ID an, die aus einem kurzen Raumcode abgeleitet ist (z. B. "K7QF").
 * - Das Pult verbindet sich mit dieser ID. Danach laufen die Daten direkt
 *   zwischen den Geräten; den Server braucht es nur für den Verbindungsaufbau.
 * - Das Pult ist die Quelle der Wahrheit und schickt immer den vollständigen
 *   Zustand, nach jeder (Neu-)Verbindung erneut.
 * - Das Pult pingt regelmäßig. Bleibt die Antwort aus, gilt die Verbindung als
 *   tot und wird neu aufgebaut. Beide Seiten melden sich bei Bedarf neu beim
 *   Server an.
 *
 * PeerJS wird per <script> eingebunden und stellt die globale Klasse `Peer` bereit.
 */

const ID_PREFIX = 'weihnachtsduell26-';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // ohne 0/O und 1/I
export const CODE_LENGTH = 4;

const PING_EVERY = 2000;    // Pult pingt alle 2 s
const DEAD_AFTER = 7000;    // so lange ohne Lebenszeichen = Verbindung tot
const RETRY_DELAY = 2000;   // Wartezeit vor einem neuen Versuch
const OPEN_TIMEOUT = 10000; // maximale Wartezeit beim Verbindungsaufbau

function peerClass() {
  const P = window.Peer || (window.peerjs && window.peerjs.Peer);
  if (!P) throw new Error('PeerJS wurde nicht geladen. Besteht eine Internetverbindung?');
  return P;
}

export function randomCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  return Array.from(bytes, (b) => CODE_CHARS[b % CODE_CHARS.length]).join('');
}

export function normalizeCode(text) {
  return String(text || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH);
}

export function isValidCode(code) {
  return typeof code === 'string' && code.length === CODE_LENGTH &&
    [...code].every((ch) => CODE_CHARS.includes(ch));
}

function safeSend(conn, msg) {
  if (!conn || !conn.open) return false;
  try {
    conn.send(msg);
    return true;
  } catch (e) {
    return false;
  }
}

function safeClose(conn) {
  try { conn && conn.close(); } catch (e) { /* egal */ }
}

/**
 * Tafel-Seite: wartet unter dem Raumcode auf das Pult.
 * Status: starting | waiting | connected | offline | code-taken
 */
export function createBoardLink({ code, onStatus, onMessage, log = () => {} }) {
  const Peer = peerClass();
  let peer = null;
  let conn = null;
  let lastSeen = 0;
  let stopped = false;
  let retryTimer = null;
  let status = '';

  const setStatus = (s, info) => {
    status = s;
    onStatus && onStatus(s, info);
  };
  const connected = () => !!(conn && conn.open);

  function startPeer() {
    clearTimeout(retryTimer);
    if (peer) { try { peer.destroy(); } catch (e) { /* egal */ } }
    setStatus('starting');
    const p = new Peer(ID_PREFIX + code, { debug: 1 });
    peer = p;

    p.on('open', () => {
      if (p !== peer || stopped) return;
      log('Beim Vermittlungsserver angemeldet');
      if (!connected()) setStatus('waiting');
    });

    p.on('connection', (c) => accept(c));

    p.on('disconnected', () => {
      if (p !== peer || stopped) return;
      log('Verbindung zum Vermittlungsserver verloren');
      if (!connected()) setStatus('offline');
      scheduleRetry(RETRY_DELAY);
    });

    p.on('error', (err) => {
      if (p !== peer || stopped) return;
      log('Fehler: ' + err.type);
      if (err.type === 'unavailable-id') {
        // Passiert, wenn die Seite gerade neu geladen wurde und der Server die
        // alte Anmeldung noch nicht freigegeben hat. Einfach weiter versuchen.
        if (!connected()) setStatus('code-taken');
        scheduleRetry(3000);
        return;
      }
      if (!connected()) setStatus('offline', err.type);
      scheduleRetry(RETRY_DELAY);
    });
  }

  function accept(c) {
    log('Pult meldet sich …');
    c.on('open', () => {
      if (stopped) { safeClose(c); return; }
      if (conn && conn !== c) safeClose(conn); // nur ein Pult gleichzeitig
      conn = c;
      lastSeen = Date.now();
      log('Pult verbunden');
      setStatus('connected');
      safeSend(c, { type: 'hello' });
    });
    c.on('data', (data) => {
      if (c !== conn || !data || typeof data !== 'object') return;
      lastSeen = Date.now();
      if (data.type === 'ping') {
        safeSend(c, { type: 'pong', t: data.t });
        return;
      }
      onMessage && onMessage(data);
    });
    const gone = () => {
      if (c !== conn) return;
      conn = null;
      log('Pult getrennt');
      setStatus(peer && peer.open ? 'waiting' : 'offline');
    };
    c.on('close', gone);
    c.on('error', gone);
  }

  function scheduleRetry(delay) {
    clearTimeout(retryTimer);
    retryTimer = setTimeout(recover, delay);
  }

  function recover() {
    if (stopped) return;
    if (!peer || peer.destroyed) {
      startPeer();
    } else if (peer.disconnected) {
      log('Neue Anmeldung beim Server …');
      try { peer.reconnect(); } catch (e) { startPeer(); }
    }
  }

  // Wachhund: Kommt vom Pult nichts mehr an, Verbindung aufgeben.
  const watchdog = setInterval(() => {
    if (connected() && Date.now() - lastSeen > DEAD_AFTER) {
      log('Pult antwortet nicht mehr');
      const c = conn;
      conn = null;
      safeClose(c);
      setStatus(peer && peer.open ? 'waiting' : 'offline');
    }
  }, 1000);

  const onWake = () => {
    if (document.visibilityState === 'visible') recover();
  };
  document.addEventListener('visibilitychange', onWake);
  window.addEventListener('online', recover);

  startPeer();

  return {
    get status() { return status; },
    get connected() { return connected(); },
    send: (msg) => safeSend(conn, msg),
    stop() {
      stopped = true;
      clearTimeout(retryTimer);
      clearInterval(watchdog);
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('online', recover);
      safeClose(conn);
      conn = null;
      if (peer) { try { peer.destroy(); } catch (e) { /* egal */ } }
    },
  };
}

/**
 * Pult-Seite: verbindet sich mit der Tafel unter dem Raumcode.
 * Status: starting | connecting | connected | reconnecting | no-board | offline
 * onOpen wird nach jeder (Neu-)Verbindung aufgerufen: dann den vollen Zustand senden.
 */
export function createPultLink({ code, onStatus, onOpen, onMessage, onLatency, log = () => {} }) {
  const Peer = peerClass();
  const boardId = ID_PREFIX + code;
  let peer = null;
  let conn = null;
  let lastSeen = 0;
  let stopped = false;
  let retryTimer = null;
  let openTimer = null;
  let status = '';

  const setStatus = (s, info) => {
    status = s;
    onStatus && onStatus(s, info);
  };
  const connected = () => !!(conn && conn.open);

  function startPeer() {
    clearTimeout(retryTimer);
    if (peer) { try { peer.destroy(); } catch (e) { /* egal */ } }
    conn = null;
    setStatus('starting');
    const p = new Peer({ debug: 1 });
    peer = p;

    p.on('open', () => {
      if (p !== peer || stopped) return;
      log('Beim Vermittlungsserver angemeldet');
      if (!connected()) connect();
    });

    p.on('disconnected', () => {
      if (p !== peer || stopped) return;
      log('Verbindung zum Vermittlungsserver verloren');
      scheduleRetry(RETRY_DELAY);
    });

    p.on('error', (err) => {
      if (p !== peer || stopped) return;
      if (err.type === 'peer-unavailable') {
        log('Tafel nicht gefunden. Läuft sie, und stimmt der Code?');
        if (conn && !conn.open) { safeClose(conn); conn = null; }
        setStatus('no-board');
        scheduleRetry(3000);
        return;
      }
      log('Fehler: ' + err.type);
      if (!connected()) setStatus('offline', err.type);
      scheduleRetry(RETRY_DELAY);
    });
  }

  function connect() {
    clearTimeout(retryTimer);
    clearTimeout(openTimer);
    if (stopped) return;
    if (!peer || peer.destroyed || peer.disconnected || !peer.open) {
      scheduleRetry(RETRY_DELAY);
      return;
    }
    if (conn) { const old = conn; conn = null; safeClose(old); }
    if (status !== 'no-board') setStatus(status === 'connected' ? 'reconnecting' : 'connecting');

    const c = peer.connect(boardId, { reliable: true, serialization: 'json' });
    conn = c;
    openTimer = setTimeout(() => {
      if (conn === c && !c.open) {
        log('Zeitüberschreitung beim Verbinden');
        drop(c);
      }
    }, OPEN_TIMEOUT);

    c.on('open', () => {
      if (conn !== c || stopped) return;
      clearTimeout(openTimer);
      lastSeen = Date.now();
      log('Mit der Tafel verbunden');
      setStatus('connected');
      onOpen && onOpen();
    });
    c.on('data', (data) => {
      if (conn !== c || !data || typeof data !== 'object') return;
      lastSeen = Date.now();
      if (data.type === 'pong') {
        onLatency && onLatency(Date.now() - data.t);
        return;
      }
      if (data.type === 'hello') {
        // Tafel hat (neu) begrüßt: vollen Zustand schicken
        onOpen && onOpen();
        return;
      }
      onMessage && onMessage(data);
    });
    c.on('close', () => drop(c));
    c.on('error', () => drop(c));
  }

  function drop(c) {
    if (conn !== c) return;
    conn = null;
    safeClose(c);
    if (stopped) return;
    log('Verbindung zur Tafel verloren');
    setStatus('reconnecting');
    scheduleRetry(RETRY_DELAY);
  }

  function scheduleRetry(delay) {
    clearTimeout(retryTimer);
    retryTimer = setTimeout(recover, delay);
  }

  function recover() {
    if (stopped) return;
    if (!peer || peer.destroyed) {
      startPeer();
    } else if (peer.disconnected) {
      log('Neue Anmeldung beim Server …');
      try { peer.reconnect(); } catch (e) { startPeer(); }
    } else if (peer.open && !connected()) {
      connect();
    }
  }

  const pinger = setInterval(() => {
    if (!connected()) return;
    if (Date.now() - lastSeen > DEAD_AFTER) {
      log('Tafel antwortet nicht mehr');
      drop(conn);
      return;
    }
    safeSend(conn, { type: 'ping', t: Date.now() });
  }, PING_EVERY);

  const onWake = () => {
    if (document.visibilityState !== 'visible') return;
    if (connected()) safeSend(conn, { type: 'ping', t: Date.now() });
    else recover();
  };
  document.addEventListener('visibilitychange', onWake);
  window.addEventListener('online', recover);

  startPeer();

  return {
    get status() { return status; },
    get connected() { return connected(); },
    send: (msg) => safeSend(conn, msg),
    /** Verbindung komplett neu aufbauen (zum Testen oder wenn etwas hängt). */
    restart() {
      if (stopped) return;
      log('Verbindung wird neu aufgebaut …');
      startPeer();
    },
    stop() {
      stopped = true;
      clearTimeout(retryTimer);
      clearTimeout(openTimer);
      clearInterval(pinger);
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('online', recover);
      safeClose(conn);
      conn = null;
      if (peer) { try { peer.destroy(); } catch (e) { /* egal */ } }
    },
  };
}
