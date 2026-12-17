(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const Sig = window.WSSignal;
  const WAIT_ICE_MS = 5000;

  // ---- shared helpers --------------------------------------------------------
  function setStatus(el, text, kind) { el.textContent = text; el.className = 'status' + (kind ? ' ' + kind : ''); }
  function steps(list, onIndex) { list.forEach((li, i) => li.classList.toggle('off', i > onIndex)); }
  async function copy(textarea, button) {
    textarea.focus(); textarea.select();
    let ok = false;
    try { await navigator.clipboard.writeText(textarea.value); ok = true; } catch { try { ok = document.execCommand('copy'); } catch { /* fall through */ } }
    const old = button.textContent;
    button.textContent = ok ? 'Copied' : 'Press Ctrl+C / \u2318C';
    setTimeout(() => { button.textContent = old; }, 1800);
  }
  // Keep the codecs every current browser can decode (VP8, VP9, H.264) and their repair
  // streams. Dropping AV1 and the forward-error-correction entries halves the code length.
  function useCommonCodecs(transceiver) {
    if (!transceiver.setCodecPreferences || !window.RTCRtpSender || !RTCRtpSender.getCapabilities) return;
    const caps = RTCRtpSender.getCapabilities('video');
    if (!caps) return;
    const keep = caps.codecs.filter(c => /^video\/(VP8|VP9|H264|rtx)$/i.test(c.mimeType));
    if (keep.length) { try { transceiver.setCodecPreferences(keep); } catch { /* keep the browser default */ } }
  }
  function iceServers() {
    const v = $('stun').value.trim();
    if (!v) return [];
    if (!/^stuns?:[A-Za-z0-9.\-\[\]:]+$/.test(v)) throw new Error('The STUN address should look like stun:host:3478.');
    return [{ urls: v }];
  }
  function gathered(pc) {
    return new Promise(resolve => {
      if (pc.iceGatheringState === 'complete') return resolve();
      const done = () => { clearTimeout(t); pc.removeEventListener('icegatheringstatechange', on); resolve(); };
      const on = () => { if (pc.iceGatheringState === 'complete') done(); };
      const t = setTimeout(done, WAIT_ICE_MS);
      pc.addEventListener('icegatheringstatechange', on);
    });
  }
  async function describePath(pc) {
    const stats = await pc.getStats();
    let pair = null; const cands = {};
    stats.forEach(r => {
      if (r.type === 'local-candidate' || r.type === 'remote-candidate') cands[r.id] = r;
      if (r.type === 'transport' && r.selectedCandidatePairId) pair = stats.get(r.selectedCandidatePairId);
    });
    if (!pair) stats.forEach(r => { if (r.type === 'candidate-pair' && (r.selected || (r.nominated && r.state === 'succeeded'))) pair = r; });
    if (!pair) return '';
    const l = cands[pair.localCandidateId], r = cands[pair.remoteCandidateId];
    const kinds = [l && l.candidateType, r && r.candidateType];
    if (kinds.includes('relay')) return 'relayed';
    return kinds.every(k => k === 'host') ? 'direct, same network' : 'direct';
  }

  // ---- role switch -----------------------------------------------------------
  function show(role) {
    $('tab-share').setAttribute('aria-pressed', role === 'share');
    $('tab-watch').setAttribute('aria-pressed', role === 'watch');
    $('panel-share').hidden = role !== 'share';
    $('panel-watch').hidden = role !== 'watch';
  }
  $('tab-share').onclick = () => show('share');
  $('tab-watch').onclick = () => show('watch');

  // ---- share -----------------------------------------------------------------
  const sh = { pc: null, stream: null };
  const shSteps = [$('sh-1'), $('sh-2'), $('sh-3')];
  const supportsCapture = !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);
  if (!supportsCapture) {
    $('sh-pick').disabled = true;
    setStatus($('sh-status'), 'This browser cannot share a window (no getDisplayMedia). Phones and tablets usually cannot. You can still watch.', 'bad');
  }

  function shReset(message, kind) {
    if (sh.pc) { sh.pc.close(); sh.pc = null; }
    if (sh.stream) { sh.stream.getTracks().forEach(t => { t.onended = null; t.stop(); }); sh.stream = null; }
    $('sh-preview').srcObject = null; $('sh-preview').hidden = true;
    $('sh-make').disabled = true; $('sh-apply').disabled = true; $('sh-stop').hidden = true;
    $('sh-offer').value = ''; $('sh-answer').value = '';
    steps(shSteps, 0);
    setStatus($('sh-status'), message || '', kind);
  }

  $('sh-pick').onclick = async () => {
    shReset('');
    try {
      sh.stream = await navigator.mediaDevices.getDisplayMedia({ video: { displaySurface: 'window', frameRate: { ideal: 30, max: 60 } }, audio: false });
    } catch (e) {
      const m = e && e.name === 'NotAllowedError' ? 'No window was chosen.' : 'Could not capture: ' + (e && e.message || e);
      return setStatus($('sh-status'), m, 'bad');
    }
    const track = sh.stream.getVideoTracks()[0];
    try { track.contentHint = 'detail'; } catch { /* optional */ }
    track.onended = () => shReset('The shared window was closed or sharing was stopped.');
    const s = track.getSettings ? track.getSettings() : {};
    const kind = s.displaySurface === 'monitor' ? 'a whole screen' : s.displaySurface === 'browser' ? 'a browser tab' : s.displaySurface === 'window' ? 'a window' : 'your selection';
    $('sh-preview').srcObject = sh.stream; $('sh-preview').hidden = false;
    $('sh-stop').hidden = false; $('sh-make').disabled = false;
    steps(shSteps, 1);
    setStatus($('sh-status'), 'Sharing ' + kind + (s.width ? ' (' + s.width + '\u00d7' + s.height + ')' : '') + '. Nobody sees it until you pair.', 'ok');
  };

  $('sh-make').onclick = async () => {
    try {
      const pc = new RTCPeerConnection({ iceServers: iceServers() });
      sh.pc = pc;
      const tr = pc.addTransceiver(sh.stream.getVideoTracks()[0], { direction: 'sendonly', streams: [sh.stream] });
      useCommonCodecs(tr);
      pc.onconnectionstatechange = () => shConn(pc);
      await pc.setLocalDescription(await pc.createOffer());
      setStatus($('sh-status'), 'Gathering network addresses\u2026');
      await gathered(pc);
      $('sh-offer').value = await Sig.encode('offer', Sig.slim(pc.localDescription.sdp));
      $('sh-apply').disabled = false;
      steps(shSteps, 2);
      setStatus($('sh-status'), 'Send the code to the watching side, then paste its reply below.');
    } catch (e) { setStatus($('sh-status'), e.message || String(e), 'bad'); }
  };

  $('sh-apply').onclick = async () => {
    try {
      const sdp = await Sig.decode($('sh-answer').value, 'answer');
      await sh.pc.setRemoteDescription({ type: 'answer', sdp });
      setStatus($('sh-status'), 'Connecting\u2026');
    } catch (e) { setStatus($('sh-status'), e.message || String(e), 'bad'); }
  };

  async function shConn(pc) {
    if (pc !== sh.pc) return;
    if (pc.connectionState === 'connected') {
      setStatus($('sh-status'), 'Connected: the other side is watching (' + (await describePath(pc)) + ').', 'ok');
    } else if (pc.connectionState === 'failed') {
      setStatus($('sh-status'), 'The connection failed. The two machines could not reach each other directly; see \u201cNetwork options\u201d.', 'bad');
    } else if (pc.connectionState === 'disconnected') {
      setStatus($('sh-status'), 'The connection dropped. It may recover; if not, stop and pair again.');
    }
  }
  $('sh-stop').onclick = () => shReset('Stopped. Nothing is being shared.');
  $('sh-copy').onclick = () => copy($('sh-offer'), $('sh-copy'));

  // ---- watch -----------------------------------------------------------------
  const wa = { pc: null, timer: null };
  const waSteps = [$('wa-1'), $('wa-2')];
  function waReset(message, kind) {
    clearInterval(wa.timer);
    if (wa.pc) { wa.pc.close(); wa.pc = null; }
    $('wa-video').srcObject = null; $('wa-stage').hidden = true;
    $('wa-reply').value = ''; $('wa-make').disabled = false;
    steps(waSteps, 0);
    setStatus($('wa-status'), message || '', kind);
  }

  $('wa-make').onclick = async () => {
    try {
      const sdp = await Sig.decode($('wa-offer').value, 'offer');
      waReset('');
      const pc = new RTCPeerConnection({ iceServers: iceServers() });
      wa.pc = pc;
      pc.ontrack = e => {
        $('wa-video').srcObject = e.streams[0] || new MediaStream([e.track]);
        $('wa-stage').hidden = false;
        $('wa-video').play().catch(() => {});
      };
      pc.onconnectionstatechange = () => waConn(pc);
      await pc.setRemoteDescription({ type: 'offer', sdp });
      await pc.setLocalDescription(await pc.createAnswer());
      setStatus($('wa-status'), 'Gathering network addresses\u2026');
      await gathered(pc);
      $('wa-reply').value = await Sig.encode('answer', Sig.slim(pc.localDescription.sdp));
      $('wa-make').disabled = true;
      steps(waSteps, 1);
      setStatus($('wa-status'), 'Send the reply code back to the sharing side.');
    } catch (e) { waReset(e.message || String(e), 'bad'); }
  };

  async function waConn(pc) {
    if (pc !== wa.pc) return;
    if (pc.connectionState === 'connected') {
      clearInterval(wa.timer);
      const path = await describePath(pc);
      const tick = async () => {
        let line = 'Connected (' + path + ')';
        const stats = await pc.getStats();
        stats.forEach(r => { if (r.type === 'inbound-rtp' && r.kind === 'video' && r.frameWidth) line += ' \u00b7 ' + r.frameWidth + '\u00d7' + r.frameHeight + (r.framesPerSecond ? ' @ ' + Math.round(r.framesPerSecond) + ' fps' : ''); });
        if (pc === wa.pc) setStatus($('wa-status'), line, 'ok');
      };
      tick(); wa.timer = setInterval(tick, 1000);
    } else if (pc.connectionState === 'failed') {
      setStatus($('wa-status'), 'The connection failed. The two machines could not reach each other directly; see \u201cNetwork options\u201d.', 'bad');
    } else if (pc.connectionState === 'disconnected' || pc.connectionState === 'closed') {
      clearInterval(wa.timer);
      setStatus($('wa-status'), 'The sharing side disconnected.');
    }
  }
  $('wa-copy').onclick = () => copy($('wa-reply'), $('wa-copy'));
  $('wa-stop').onclick = () => waReset('Stopped watching.');
  $('wa-full').onclick = () => { const v = $('wa-video'); (v.requestFullscreen || v.webkitRequestFullscreen || (() => {})).call(v); };

  if (!window.RTCPeerConnection) {
    $('sh-pick').disabled = true; $('wa-make').disabled = true;
    setStatus($('wa-status'), 'This browser has no WebRTC, so it can neither share nor watch.', 'bad');
  }
  steps(shSteps, 0); steps(waSteps, 0);
  document.documentElement.setAttribute('data-ready', '1');
})();
